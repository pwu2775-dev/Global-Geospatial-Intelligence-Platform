#!/usr/bin/env python3
"""Local SDR decoder bridge (Python 3.11+, Windows/Linux, HTTP is stdlib only).

Demo, no hardware/dependencies: python tools/local_receiver_bridge.py --demo
ADS-B: python tools/local_receiver_bridge.py --kind adsb --sbs-host 127.0.0.1 --sbs-port 30003
AIS: python -m pip install "pyais>=2.6,<3"
     python tools/local_receiver_bridge.py --kind ais --ais-port 10110

Configure GGIP to fetch http://127.0.0.1:18080/data/aircraft.json or /data/ships.json.
The bridge consumes decoder output, not raw SDR samples. Use dump1090/readsb SBS TCP
for aircraft and AIS-catcher AIVDM/AIVDO UDP for ships. Two running instances with
different HTTP ports allow concurrent real ADS-B and AIS. Loopback is the safe default;
an explicitly chosen LAN bind exposes an unauthenticated HTTP feed. Ctrl+C stops it.
"""
import argparse
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from importlib.metadata import version, PackageNotFoundError
import json
import math
import re
import socket
import threading
import time
from urllib.parse import urlsplit


def number(value, minimum=None, maximum=None):
    try:
        result = float(value)
    except (ValueError, TypeError, OverflowError):
        return None
    if not math.isfinite(result):
        return None
    if minimum is not None and result < minimum:
        return None
    if maximum is not None and result > maximum:
        return None
    return result


def position(data, lat, lon):
    latitude = number(lat, -90, 90)
    longitude = number(lon, -180, 180)
    if latitude is not None and longitude is not None:
        data.update(lat=latitude, lon=longitude)


def parse_sbs(line):
    """SBS/BaseStation values already use feet, knots, degrees and feet/minute."""
    if not isinstance(line, str) or len(line) > 4096:
        return None
    fields = line.strip().split(",")
    if len(fields) < 22 or fields[0] != "MSG" or fields[1] not in tuple("12345678"):
        return None
    icao = fields[4].strip().lower()
    if not re.fullmatch(r"~?[0-9a-f]{6}", icao):
        return None
    data = {"hex": icao}
    if fields[10].strip():
        data["flight"] = fields[10].strip()[:16]
    for index, name, low, high in [(11, "alt_baro", -2000, 100000),
                                  (12, "gs", 0, 2000), (13, "track", 0, 360),
                                  (16, "baro_rate", -20000, 20000)]:
        value = number(fields[index], low, high)
        if value is not None:
            data[name] = value
    if fields[21].strip() in ("-1", "1"):
        data["alt_baro"] = "ground"
    position(data, fields[14], fields[15])
    return data


def normalize_ship(message):
    raw = str(message.get("mmsi", ""))
    if not raw.isdigit() or not 1 <= len(raw) <= 9 or int(raw) == 0:
        return None
    data = {"mmsi": raw.zfill(9)}
    position(data, message.get("lat"), message.get("lon"))
    for source, target, low, high in [("speed", "sog", 0, 102.2),
                                    ("course", "cog", 0, 359.9),
                                    ("heading", "heading", 0, 359),
                                    ("ship_type", "ship_type", 0, 99),
                                    ("imo", "imo", 1, 9999999),
                                    ("draught", "draught", 0, 25.5)]:
        value = number(message.get(source), low, high)
        if value is not None:
            data[target] = value
    for source, target, limit in [("shipname", "name", 64),
                                  ("callsign", "callsign", 16),
                                  ("destination", "destination", 64)]:
        value = message.get(source)
        if isinstance(value, str) and value.strip(" @"):
            data[target] = value.strip(" @")[:limit]
    return data


class TrackStore:
    def __init__(self, kind, ttl=None, max_targets=4096, clock=time.time):
        self.key = "hex" if kind == "aircraft" else "mmsi"
        self.ttl = ttl if ttl is not None else (60 if kind == "aircraft" else 300)
        self.max_targets = max_targets
        self.clock = clock
        self.records = OrderedDict()
        self.lock = threading.Lock()
        self.messages = 0

    def _expire(self, now):
        for key in list(self.records):
            track = self.records[key]
            # Static AIS metadata must never keep an old position on the map forever.
            anchor = track.get("_position", track["_message"])
            if now - anchor > self.ttl or now - track["_message"] > self.ttl:
                del self.records[key]

    def update(self, data, now=None):
        if not data or self.key not in data:
            return
        now = self.clock() if now is None else now
        with self.lock:
            self._expire(now)
            key = data[self.key]
            track = self.records.pop(key, {})
            updates = dict(data)
            lat, lon = updates.pop("lat", None), updates.pop("lon", None)
            track.update(updates)
            coords = {}
            position(coords, lat, lon)
            if coords:
                track.update(coords)
                track["_position"] = now
            track["_message"] = now
            track["messages"] = track.get("messages", 0) + 1
            self.records[key] = track
            self.messages += 1
            while len(self.records) > self.max_targets:
                self.records.popitem(last=False)

    def snapshot(self, now=None):
        now = self.clock() if now is None else now
        with self.lock:
            self._expire(now)
            result = []
            for track in self.records.values():
                item = {key: value for key, value in track.items() if not key.startswith("_")}
                item["seen"] = max(0, now - track["_message"])
                if "_position" in track:
                    item["seen_pos"] = max(0, now - track["_position"])
                result.append(item)
            return result


class NMEAAssembler:
    """Strict ordered fragments; identity includes UDP sender, channel and sequence.

    Empty sequence IDs are only safe for one ordered message per sender/channel.
    Starting a new fragment 1 replaces any incomplete message for that identity.
    """
    def __init__(self, timeout=5, max_groups=128):
        self.timeout = timeout
        self.max_groups = max_groups
        self.groups = OrderedDict()

    def feed(self, sentence, now=None, source=None):
        now = time.monotonic() if now is None else now
        for key in list(self.groups):
            if now - self.groups[key][0] > self.timeout:
                del self.groups[key]
        if not isinstance(sentence, str):
            return None
        sentence = sentence.strip()
        if len(sentence) > 128 or not re.fullmatch(r"![ -~]+\*[0-9a-fA-F]{2}", sentence):
            return None
        body, checksum = sentence[1:].rsplit("*", 1)
        actual = 0
        for char in body:
            actual ^= ord(char)
        if actual != int(checksum, 16):
            return None
        fields = body.split(",")
        if len(fields) != 7 or fields[0] not in ("AIVDM", "AIVDO"):
            return None
        try:
            total, index, fill = int(fields[1]), int(fields[2]), int(fields[6])
        except ValueError:
            return None
        if not (1 <= index <= total <= 9 and 0 <= fill <= 5):
            return None
        if not re.fullmatch(r"[0-9]?", fields[3]) or fields[4] not in ("", "A", "B", "1", "2"):
            return None
        if not fields[5] or len(fields[5]) > 82 or not re.fullmatch(r"[0-W`-w]+", fields[5]):
            return None
        if index < total and fill != 0:
            return None
        if total == 1:
            return [sentence]
        key = (source, fields[0], fields[4], fields[3])
        if index == 1:
            self.groups.pop(key, None)
            self.groups[key] = (now, total, [sentence])
            while len(self.groups) > self.max_groups:
                self.groups.popitem(last=False)
            return None
        group = self.groups.get(key)
        if group is None:
            return None
        started, expected_total, parts = group
        if total != expected_total or index != len(parts) + 1:
            del self.groups[key]
            return None
        parts.append(sentence)
        if index == total:
            del self.groups[key]
            return parts
        return None


def load_ais_decoder():
    try:
        installed = tuple(int(part) for part in version("pyais").split(".")[:2])
        if not (installed >= (2, 6) and installed < (3, 0)):
            raise RuntimeError("AIS input requires pyais>=2.6,<3")
        from pyais import decode
        return decode
    except (ImportError, PackageNotFoundError) as exc:
        raise RuntimeError('AIS input requires: python -m pip install "pyais>=2.6,<3"') from exc


class BridgeState:
    def __init__(self, kind="adsb", demo=False, decoder=None, max_targets=4096):
        self.kind, self.demo, self.decoder = kind, demo, decoder
        self.aircraft = TrackStore("aircraft", max_targets=max_targets)
        self.ships = TrackStore("ships", max_targets=max_targets)
        self.assembler = NMEAAssembler()
        self.receiver_online = False
        self.last_input = None
        self.last_error = None
        self.decode_errors = 0
        self.started = time.time()
        self.lock = threading.Lock()

    def ingest_ais(self, sentence, source=None):
        with self.lock:
            parts = self.assembler.feed(sentence, source=source)
            if parts is None:
                return
            try:
                data = normalize_ship(self.decoder(*parts).asdict())
                if data is not None:
                    self.ships.update(data)
                    self.last_input = time.time()
            except Exception as exc:
                self.decode_errors += 1
                self.last_error = type(exc).__name__

    def payload(self, kind):
        now = time.time()
        if self.demo:
            phase = (now - self.started) / 180
            if kind == "aircraft":
                tracks = [{"hex": "~f00001", "flight": "DEMO001", "lat": 22.3 + .08 * math.sin(phase),
                           "lon": 114.1 + .08 * math.cos(phase), "alt_baro": 6000,
                           "gs": 160, "track": 90, "baro_rate": 0,
                           "seen": 0, "seen_pos": 0, "messages": 1}]
            else:
                tracks = [{"mmsi": "999000001", "name": "DEMO VESSEL", "lat": 22.3 + .02 * math.sin(phase),
                           "lon": 114.1 + .02 * math.cos(phase), "sog": 8, "cog": 90,
                           "heading": 90, "ship_type": 70, "callsign": "DEMO",
                           "destination": "DEMO ONLY", "seen": 0, "seen_pos": 0, "messages": 1}]
            messages = 1
        else:
            store = self.aircraft if kind == "aircraft" else self.ships
            tracks = store.snapshot(now)
            messages = store.messages
        matching_input = (kind == "aircraft" and self.kind == "adsb") or (kind == "ships" and self.kind == "ais")
        return {"now": now, "messages": messages, kind: tracks,
                "_ggip_receiver_online": self.receiver_online and matching_input and not self.demo,
                "_ggip_demo": self.demo}

    def health(self):
        now = time.time()
        return {"now": now, "mode": "demo" if self.demo else self.kind,
                "receiver_online": self.receiver_online and not self.demo,
                "link_semantics": "SBS TCP connected" if self.kind == "adsb" else "UDP listener bound; no peer handshake",
                "input_age_seconds": None if self.last_input is None else max(0, now - self.last_input),
                "decode_errors": self.decode_errors, "last_error": self.last_error,
                "_ggip_demo": self.demo}


def create_server(bind, port, state):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            path = urlsplit(self.path).path
            if path == "/data/aircraft.json":
                data = state.payload("aircraft")
            elif path == "/data/ships.json":
                data = state.payload("ships")
            elif path == "/health":
                data = state.health()
            else:
                self.send_error(404)
                return
            encoded = json.dumps(data, allow_nan=False, separators=(",", ":")).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(encoded)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            try:
                self.wfile.write(encoded)
            except (ConnectionError, OSError):
                pass

        def log_message(self, format, *args):
            pass

        def setup(self):
            self.request.settimeout(5)
            super().setup()

    server = ThreadingHTTPServer((bind, port), Handler)
    server.daemon_threads = True
    return server


def run_sbs(state, stop, host, port):
    while not stop.is_set():
        try:
            with socket.create_connection((host, port), timeout=2) as sock:
                sock.settimeout(1)
                state.receiver_online = True
                state.last_error = None
                buffer = b""
                discarding = False
                while not stop.is_set():
                    try:
                        chunk = sock.recv(4096)
                    except socket.timeout:
                        continue
                    if not chunk:
                        break
                    buffer += chunk
                    while b"\n" in buffer:
                        line, buffer = buffer.split(b"\n", 1)
                        if not discarding:
                            data = parse_sbs(line.decode("ascii", errors="replace"))
                            if data:
                                state.aircraft.update(data)
                                state.last_input = time.time()
                        discarding = False
                    if len(buffer) > 4096:
                        buffer = b""
                        discarding = True
        except OSError as exc:
            state.last_error = type(exc).__name__
        finally:
            state.receiver_online = False
        stop.wait(2)


def run_ais(state, stop, sock):
    state.receiver_online = True
    try:
        while not stop.is_set():
            try:
                packet, source = sock.recvfrom(8192)
            except socket.timeout:
                continue
            for sentence in packet.decode("ascii", errors="replace").splitlines():
                state.ingest_ais(sentence, source=source)
    except OSError as exc:
        state.last_error = type(exc).__name__
    finally:
        state.receiver_online = False
        sock.close()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--demo", action="store_true", help="Synthetic aircraft AND ships; no receiver inputs")
    parser.add_argument("--kind", choices=("adsb", "ais"), default="adsb")
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=18080)
    parser.add_argument("--sbs-host", default="127.0.0.1")
    parser.add_argument("--sbs-port", type=int, default=30003)
    parser.add_argument("--ais-bind", default="127.0.0.1")
    parser.add_argument("--ais-port", type=int, default=10110)
    parser.add_argument("--max-targets", type=int, default=4096)
    args = parser.parse_args(argv)
    if not 1 <= args.max_targets <= 100000:
        parser.error("--max-targets must be 1..100000")
    for port in (args.port, args.sbs_port, args.ais_port):
        if not 1 <= port <= 65535:
            parser.error("ports must be 1..65535")
    try:
        decoder = load_ais_decoder() if args.kind == "ais" and not args.demo else None
    except RuntimeError as exc:
        parser.error(str(exc))
    state = BridgeState(args.kind, args.demo, decoder, args.max_targets)
    stop = threading.Event()
    udp = None
    worker = None
    server = None
    try:
        server = create_server(args.bind, args.port, state)
        if not args.demo:
            if args.kind == "adsb":
                worker = threading.Thread(target=run_sbs, args=(state, stop, args.sbs_host, args.sbs_port), daemon=True)
            else:
                udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                udp.bind((args.ais_bind, args.ais_port))
                udp.settimeout(1)
                worker = threading.Thread(target=run_ais, args=(state, stop, udp), daemon=True)
            worker.start()
        print(f"{'DEMO synthetic data' if args.demo else args.kind.upper()} bridge at http://{args.bind}:{args.port}", flush=True)
        server.serve_forever(poll_interval=.25)
    except KeyboardInterrupt:
        pass
    except OSError as exc:
        parser.exit(1, f"Receiver bridge could not bind/start: {exc}\n")
    finally:
        stop.set()
        if worker is not None:
            worker.join(timeout=5)
        if udp is not None:
            udp.close()
        if server is not None:
            server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
