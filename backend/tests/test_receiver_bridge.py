"""Independent stdlib tests: python -m unittest discover -s backend/tests -p test_receiver_bridge.py."""
import importlib.util
import json
from pathlib import Path
import socket
import threading
import time
import unittest
from urllib.request import urlopen

SPEC = importlib.util.spec_from_file_location(
    "receiver_bridge", Path(__file__).resolve().parents[2] / "tools/local_receiver_bridge.py"
)
bridge = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(bridge)


def sbs(**values):
    fields = [""] * 22
    fields[0:2] = ["MSG", "3"]
    fields[4] = "ABC123"
    for key, index in {"flight": 10, "alt": 11, "gs": 12, "track": 13,
                       "lat": 14, "lon": 15, "rate": 16, "ground": 21}.items():
        fields[index] = str(values.get(key, ""))
    return ",".join(fields)


def nmea(body):
    checksum = 0
    for char in body:
        checksum ^= ord(char)
    return f"!{body}*{checksum:02X}"


class BridgeTests(unittest.TestCase):
    def test_aircraft_units_ages_partial_position_and_expiry(self):
        store = bridge.TrackStore("aircraft", ttl=60, clock=lambda: 100)
        store.update(bridge.parse_sbs(sbs(flight=" DEMO ", lat=22.3, lon=114.1,
                     alt=10000, gs=200, track=80, rate=-500)), now=100)
        store.update(bridge.parse_sbs(sbs(lat=25, alt=11000)), now=110)
        record = store.snapshot(now=120)[0]
        self.assertEqual((record["lat"], record["lon"]), (22.3, 114.1))
        self.assertEqual((record["seen"], record["seen_pos"]), (10, 20))
        self.assertEqual((record["alt_baro"], record["gs"], record["baro_rate"]),
                         (11000, 200, -500))
        self.assertEqual(record["messages"], 2)
        self.assertEqual(store.snapshot(now=171), [])
        self.assertEqual(bridge.parse_sbs(sbs(ground=-1))["alt_baro"], "ground")
        self.assertIsNone(bridge.parse_sbs("MSG,3,bad"))
        self.assertIsNone(bridge.parse_sbs(sbs().replace("MSG,3", "MSG,12")))
        self.assertNotIn("lat", bridge.parse_sbs(sbs(lat="nan", lon=114)))

    def test_ship_static_does_not_rejuvenate_position(self):
        store = bridge.TrackStore("ships", ttl=300)
        store.update(bridge.normalize_ship({"mmsi": 123456789, "lat": 22, "lon": 114,
                                           "speed": 10, "course": 200}), now=100)
        store.update(bridge.normalize_ship({"mmsi": 123456789, "shipname": "TEST",
                                           "heading": 511, "lat": 91, "lon": 181}), now=150)
        record = store.snapshot(now=160)[0]
        self.assertEqual((record["seen"], record["seen_pos"]), (10, 60))
        self.assertEqual(record["name"], "TEST")
        self.assertNotIn("heading", record)
        self.assertEqual(record["sog"], 10)
        self.assertIsNone(bridge.normalize_ship({"mmsi": "invalid"}))

    def test_bounded_targets(self):
        store = bridge.TrackStore("ships", max_targets=2)
        for number in range(3):
            store.update({"mmsi": str(123456780 + number)}, now=number)
        self.assertEqual(len(store.snapshot(now=3)), 2)
        self.assertNotIn("123456780", [s["mmsi"] for s in store.snapshot(now=3)])

    def test_static_ship_messages_cannot_preserve_expired_position(self):
        store = bridge.TrackStore("ships", ttl=300)
        store.update({"mmsi": "123456789", "lat": 22, "lon": 114}, now=0)
        store.update({"mmsi": "123456789", "name": "STATIC"}, now=290)
        self.assertEqual(store.snapshot(now=301), [])

    def test_nmea_checksum_multipart_and_timeout(self):
        assembler = bridge.NMEAAssembler(timeout=5, max_groups=2)
        first = nmea("AIVDM,2,1,4,A,AAAA,0")
        second = nmea("AIVDM,2,2,4,A,BBBB,2")
        self.assertIsNone(assembler.feed(first[:-2] + "00", now=0))
        self.assertIsNone(assembler.feed(second, now=0))
        self.assertIsNone(assembler.feed(first, now=0))
        self.assertEqual(assembler.feed(second, now=1), [first, second])
        assembler.feed(first, now=2)
        self.assertIsNone(assembler.feed(second, now=8))
        self.assertIsNone(assembler.feed("!" + "A" * 300, now=9))
        for number in range(5):
            assembler.feed(nmea(f"AIVDM,2,1,{number},A,AAAA,0"), now=10)
        self.assertLessEqual(len(assembler.groups), 2)

    def test_fragment_sources_and_channels_are_isolated(self):
        assembler = bridge.NMEAAssembler()
        a = nmea("AIVDM,2,1,,A,AAAA,0")
        b = nmea("AIVDM,2,2,,A,BBBB,2")
        assembler.feed(a, source=("127.0.0.1", 1000))
        self.assertIsNone(assembler.feed(b, source=("127.0.0.1", 1001)))
        self.assertEqual(assembler.feed(b, source=("127.0.0.1", 1000)), [a, b])
        assembler.feed(a)
        self.assertIsNone(assembler.feed(nmea("AIVDM,2,2,,B,BBBB,2")))
        self.assertEqual(assembler.feed(b), [a, b])

    def test_tcp_fixture_reports_connected_and_disconnected(self):
        listener = socket.socket()
        listener.bind(("127.0.0.1", 0))
        listener.listen(1)
        listener.settimeout(4)
        state = bridge.BridgeState()
        stop = threading.Event()
        worker = threading.Thread(target=bridge.run_sbs,
            args=(state, stop, "127.0.0.1", listener.getsockname()[1]), daemon=True)
        worker.start()
        try:
            peer, _ = listener.accept()
            with peer:
                peer.sendall(b"X" * 5000 + b"\n")
                peer.sendall((sbs(lat=22.3, lon=114.1, alt=5000) + "\r\n").encode())
                deadline = time.monotonic() + 2
                while not state.aircraft.snapshot() and time.monotonic() < deadline:
                    time.sleep(.01)
                payload = state.payload("aircraft")
                self.assertTrue(payload["_ggip_receiver_online"])
                self.assertEqual(payload["aircraft"][0]["lat"], 22.3)
                self.assertFalse(state.payload("ships")["_ggip_receiver_online"])
                # An incomplete frame must not leak into the next TCP connection.
                peer.sendall(b"MSG,3,PARTIAL")
            deadline = time.monotonic() + 1
            while state.receiver_online and time.monotonic() < deadline:
                time.sleep(.01)
            self.assertFalse(state.health()["receiver_online"])
            reconnected, _ = listener.accept()
            with reconnected:
                reconnected.sendall((sbs(lat=22.4, lon=114.2) + "\n").encode())
                deadline = time.monotonic() + 2
                while state.aircraft.messages < 2 and time.monotonic() < deadline:
                    time.sleep(.01)
                self.assertEqual(state.aircraft.messages, 2)
                self.assertEqual(state.aircraft.snapshot()[0]["lat"], 22.4)
                self.assertTrue(state.receiver_online)
        finally:
            stop.set()
            listener.close()
            worker.join(timeout=3)
        self.assertFalse(worker.is_alive())

    def test_udp_fixture_decodes_packet_and_shuts_down(self):
        class Decoded:
            def asdict(self):
                return {"mmsi": 123456789, "lat": 22.3, "lon": 114.1}
        state = bridge.BridgeState(kind="ais", decoder=lambda *parts: Decoded())
        receiver = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        receiver.bind(("127.0.0.1", 0))
        receiver.settimeout(.05)
        address = receiver.getsockname()
        stop = threading.Event()
        worker = threading.Thread(target=bridge.run_ais, args=(state, stop, receiver), daemon=True)
        worker.start()
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sender:
                sender.sendto(nmea("AIVDM,1,1,,A,AAAA,0").encode(), address)
            deadline = time.monotonic() + 2
            while not state.ships.snapshot() and time.monotonic() < deadline:
                time.sleep(.01)
            self.assertEqual(state.ships.snapshot()[0]["mmsi"], "123456789")
            self.assertIsNotNone(state.health()["input_age_seconds"])
            self.assertFalse(state.payload("aircraft")["_ggip_receiver_online"])
        finally:
            stop.set()
            worker.join(timeout=2)
        self.assertFalse(worker.is_alive())

    def test_decode_passes_ordered_parts_and_counts_errors(self):
        calls = []
        class Decoded:
            def asdict(self):
                return {"mmsi": 123456789, "lat": 22.3, "lon": 114.1}
        def decoder(*parts):
            calls.append(parts)
            return Decoded()
        state = bridge.BridgeState(kind="ais", decoder=decoder)
        invalid = nmea("AIVDM,1,1,,A,AAAA,0")
        state.ingest_ais(invalid[:-2] + ("00" if invalid[-2:] != "00" else "01"))
        self.assertEqual(calls, [])
        first = nmea("AIVDM,2,1,4,A,AAAA,0")
        second = nmea("AIVDM,2,2,4,A,BBBB,2")
        state.ingest_ais(first)
        state.ingest_ais(second)
        self.assertEqual(calls, [(first, second)])
        self.assertEqual(state.payload("ships")["ships"][0]["mmsi"], "123456789")
        def broken(*parts):
            raise ValueError("invalid")
        state.decoder = broken
        state.ingest_ais(nmea("AIVDM,1,1,,A,AAAA,0"))
        self.assertEqual(state.health()["decode_errors"], 1)

    def test_optional_real_pyais_single_and_multipart_fixture(self):
        try:
            decoder = bridge.load_ais_decoder()
        except RuntimeError:
            self.skipTest("Optional pyais>=2.6,<3 not installed")
        state = bridge.BridgeState(kind="ais", decoder=decoder)
        state.ingest_ais("!AIVDM,1,1,,B,15NG6V0P01G?cFhE`R2IU?wn28R>,0*05")
        state.ingest_ais("!AIVDM,2,1,4,A,55O0W7`00001L@gCWGA2uItLth@DqtL5@F22220j1h742t0Ht0000000,0*08")
        state.ingest_ais("!AIVDM,2,2,4,A,000000000000000,2*20")
        self.assertEqual(state.decode_errors, 0)
        self.assertEqual(state.ships.messages, 2)
        self.assertTrue(any("lat" in ship for ship in state.ships.snapshot()))

    def test_demo_http_both_endpoints_and_health(self):
        state = bridge.BridgeState(demo=True)
        server = bridge.create_server("127.0.0.1", 0, state)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            base = f"http://127.0.0.1:{server.server_port}"
            def get(path):
                with urlopen(base + path, timeout=2) as response:
                    return json.load(response)
            aircraft = get("/data/aircraft.json")
            ships = get("/data/ships.json")
            self.assertTrue(aircraft["_ggip_demo"])
            self.assertTrue(ships["_ggip_demo"])
            self.assertFalse(aircraft["_ggip_receiver_online"])
            self.assertIn("DEMO", aircraft["aircraft"][0]["flight"])
            self.assertIn("DEMO", ships["ships"][0]["name"])
            self.assertEqual(get("/health")["mode"], "demo")
            self.assertIsInstance(aircraft["now"], (float, int))
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)


if __name__ == "__main__":
    unittest.main()
