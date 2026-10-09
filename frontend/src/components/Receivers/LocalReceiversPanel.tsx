import { useEffect, useRef, useState } from "react";
import { localReceiversApi, type LocalReceiver, type LocalReceiverInput, type ReceiverStatus } from "../../api/localReceivers";
import { useLocalReceiversStore } from "../../store/localReceiversStore";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";
import { usePolling } from "../../hooks/usePolling";
import { useReplayStore } from "../../store/replayStore";
import type { AircraftPosition, ShipPosition } from "../../types";
import "./LocalReceiversPanel.css";

type Kind = LocalReceiverInput["kind"];
type Form = Omit<LocalReceiverInput, "latitude" | "longitude" | "poll_seconds"> & { latitude: string; longitude: string; poll_seconds: string };
type LocalShip = ShipPosition & { receiver_id?: string; receiver_name?: string; position_age?: number; rssi?: number | null; local_demo?: boolean };
const endpoint = (kind: Kind) => `http://192.168.100.170:${kind === "adsb" ? 8080 : 8081}/data/${kind === "adsb" ? "aircraft" : "ships"}.json`;
const freshForm = (kind: Kind): Form => ({ kind, name: kind === "adsb" ? "本地 ADS-B" : "本地 AIS", url: endpoint(kind), enabled: false, poll_seconds: "2", latitude: "", longitude: "" });
const stateLabels = { connected: "在线", disabled: "已停用", error: "连接失败", stale: "数据过期" };
function inputFrom(form: Form): LocalReceiverInput {
  let parsed: URL;
  try { parsed = new URL(form.url.trim()); } catch { throw new Error("地址必须是有效的 HTTP / HTTPS JSON 地址"); }
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error("地址必须是有效的 HTTP / HTTPS JSON 地址，不能包含账号密码");
  if (!form.name.trim()) throw new Error("请填写接收机名称");
  const seconds = Number(form.poll_seconds);
  if (!Number.isInteger(seconds) || seconds < 2 || seconds > 60) throw new Error("刷新间隔需为 2–60 秒的整数");
  const hasLat = form.latitude.trim() !== "", hasLon = form.longitude.trim() !== "";
  if (hasLat !== hasLon) throw new Error("纬度和经度需要成对填写，或同时留空");
  const lat = hasLat ? Number(form.latitude) : null, lon = hasLon ? Number(form.longitude) : null;
  if ((lat !== null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) || (lon !== null && (!Number.isFinite(lon) || Math.abs(lon) > 180))) throw new Error("请填写有效的接收机坐标");
  return { kind: form.kind, name: form.name.trim(), url: form.url.trim(), enabled: form.enabled, poll_seconds: seconds, latitude: lat, longitude: lon };
}
function StatusSummary({ status }: { status: ReceiverStatus }) {
  return <div className={`lr-status lr-status-${status.state}`}>
    <strong>{stateLabels[status.state]}</strong>
    {status.demo && <span className="lr-demo">DEMO · 非真实接收数据</span>}
    {status.state === "connected" && <span>连接成功，当前 {status.total_seen ?? status.plotted ?? 0} 个目标 · 可定位 {status.plotted ?? 0}</span>}
    {(status.without_position ?? 0) > 0 && <span>无位置 {status.without_position}（不绘制）</span>}
    {(status.expired ?? 0) > 0 && <span>过期 {status.expired}（已移除）</span>}
    {status.state === "error" && <span>无法读取解码器 JSON，请检查地址和解码服务</span>}
    {status.state === "error" && status.error && <span>{status.error.slice(0, 200)}</span>}
    {status.state === "stale" && <span>源数据已过期，旧目标不显示在地图上</span>}
    {status.checked_at != null && <span>检查 {new Date(status.checked_at * 1000).toLocaleTimeString()}</span>}
    {status.messages != null && <span>消息 {status.messages}</span>}
  </div>;
}

export default function LocalReceiversPanel({ kind = "adsb" }: { kind?: Kind }) {
  const [receivers, setReceivers] = useState<LocalReceiver[]>([]);
  const [form, setForm] = useState<Form>(() => freshForm(kind));
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [probe, setProbe] = useState<ReceiverStatus | null>(null);
  const lock = useRef(false);
  const mounted = useRef(true);
  const { snapshot, error: snapshotError, refresh } = useLocalReceiversStore();
  const layerId = kind === "adsb" ? "aircraft-local" : "ships-local";
  const layerActive = useMapStore(s => s.activeLayerIds.has(layerId));
  const replay = useReplayStore(s => s.active);
  const reload = async () => { const rows = await localReceiversApi.list(); if (mounted.current) setReceivers(rows); };
  useEffect(() => {
    mounted.current = true;
    void reload().catch(() => { if (mounted.current) setError("无法加载接收机列表，请检查后端服务"); });
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => { setForm(freshForm(kind)); setEditing(undefined); setProbe(null); setNotice(null); }, [kind]);
  usePolling(refresh, 2000, { enabled: !layerActive });
  const change = <K extends keyof Form>(key: K, value: Form[K]) => { setForm(previous => ({ ...previous, [key]: value })); setProbe(null); setNotice(null); };
  const run = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null); setNotice(null);
    try { await action(); } catch { if (mounted.current) setError("操作失败，请检查后端服务或解码器连接后重试"); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  const submit = (test: boolean) => {
    let input: LocalReceiverInput;
    try { input = inputFrom(form); } catch (validation) { setError((validation as Error).message); return; }
    void run(async () => {
      if (test) { const result = await localReceiversApi.probe(input); if (mounted.current) setProbe(result); }
      else {
        const saved = await localReceiversApi.save(input, editing);
        if (mounted.current) { setEditing(saved.id); setNotice("配置已保存；地图显示由图层按钮控制"); setProbe(null); }
        await reload(); await refresh();
      }
    });
  };
  const edit = (receiver: LocalReceiver) => {
    setForm({ ...receiver, poll_seconds: String(receiver.poll_seconds), latitude: receiver.latitude == null ? "" : String(receiver.latitude), longitude: receiver.longitude == null ? "" : String(receiver.longitude) });
    setEditing(receiver.id); setProbe(null); setError(null); setNotice(null);
  };
  const reset = () => { setForm(freshForm(kind)); setEditing(undefined); setProbe(null); setError(null); setNotice(null); };
  const toggleReceiver = (receiver: LocalReceiver) => void run(async () => {
    const { id, kind: receiverKind, name, url, enabled, poll_seconds, latitude, longitude } = receiver;
    const input: LocalReceiverInput = { kind: receiverKind, name, url, enabled, poll_seconds, latitude, longitude };
    await localReceiversApi.save({ ...input, enabled: !receiver.enabled }, id);
    if (mounted.current && editing === id) setForm(previous => ({ ...previous, enabled: !receiver.enabled }));
    await reload(); await refresh();
  });
  const statuses = new Map(snapshot?.receivers.map(receiver => [receiver.id, receiver]) ?? []);
  const visibleReceivers = receivers.filter(receiver => receiver.kind === kind);
  const targets: Array<AircraftPosition | LocalShip> = kind === "adsb" ? snapshot?.aircraft ?? [] : snapshot?.ships ?? [];
  const currentTargets = targets.filter(target => {
    const status = target.receiver_id ? statuses.get(target.receiver_id) : undefined;
    if (status && status.state !== "connected") return false;
    const time = "icao24" in target ? target.time_position : target.ts;
    const limit = kind === "adsb" ? 60 : 300;
    return time != null && Date.now() / 1000 - time <= limit && time <= Date.now() / 1000 + 10;
  });
  const select = (target: AircraftPosition | LocalShip) => {
    useMapStore.getState().flyTo(target.latitude, target.longitude, 10);
    if ("icao24" in target) useDataStore.getState().setSelected({ kind: "aircraft", props: { ...target, _lat: target.latitude, _lon: target.longitude } });
    else useDataStore.getState().setSelected({ kind: "ship", mmsi: target.mmsi, local: true });
  };
  return <section className="local-receivers-panel" aria-label={`本地 ${kind === "adsb" ? "ADS-B" : "AIS"} 接收机`}>
    <p className="lr-help">接入 Windows / 局域网解码器的 HTTP JSON 输出。USB SDR 由解码器主机读取，无需浏览器 USB 或 SSH 凭据。</p>
    <button className="lr-layer" type="button" aria-pressed={layerActive} onClick={() => useMapStore.getState().toggleLayer(layerId)}>{layerActive ? "隐藏" : "显示"}本地 {kind === "adsb" ? "ADS-B" : "AIS"} 图层</button>
    {replay && <p className="lr-muted">历史回放期间暂停本地实时目标绘制，退出回放后恢复。</p>}
    {snapshot?.demo && <p className="lr-demo">DEMO · 非真实接收数据</p>}
    {(error || snapshotError) && <p className="lr-error" role="alert">{error || "无法刷新本地目标，请检查后端服务"}</p>}
    {notice && <p role="status">{notice}</p>}
    <form className="lr-form" onSubmit={event => { event.preventDefault(); submit(false); }}>
      <h4>{editing ? "编辑接收机" : "添加接收机"}</h4>
      <fieldset disabled={busy}>
        <label>类型<select value={kind} disabled><option value="adsb">ADS-B 航空器</option><option value="ais">AIS 船舶</option></select></label>
        <label>接收机名称<input value={form.name} onChange={event => change("name", event.target.value)} /></label>
        <label>HTTP JSON 地址<input type="text" inputMode="url" value={form.url} onChange={event => change("url", event.target.value)} spellCheck={false} /></label>
        <label>刷新间隔（秒）<input type="number" min={2} max={60} value={form.poll_seconds} onChange={event => change("poll_seconds", event.target.value)} /></label>
        <div className="lr-coordinates"><label>接收机纬度<input type="number" step="any" min={-90} max={90} placeholder="可选" value={form.latitude} onChange={event => change("latitude", event.target.value)} /></label><label>接收机经度<input type="number" step="any" min={-180} max={180} placeholder="可选" value={form.longitude} onChange={event => change("longitude", event.target.value)} /></label></div>
        <label className="lr-checkbox"><input type="checkbox" checked={form.enabled} onChange={event => change("enabled", event.target.checked)} />启用采集</label>
        <div className="lr-actions"><button type="button" onClick={() => submit(true)}>测试连接</button><button type="submit">保存接收机</button><button type="button" onClick={reset}>新建 / 清空</button></div>
      </fieldset>
    </form>
    {busy && <p role="status">正在处理…</p>}
    {probe && <div className="lr-probe"><span className="lr-muted">未保存的连接测试</span><StatusSummary status={probe} /></div>}
    <h4>已保存接收机 · {visibleReceivers.length}</h4>
    {visibleReceivers.length === 0 && <p className="lr-muted">尚未添加接收机；没有硬件时可先保存停用配置。</p>}
    {visibleReceivers.map(receiver => <article className="lr-receiver" key={receiver.id}>
      <strong>{receiver.name}</strong><p className="lr-url">{receiver.url}</p>
      {statuses.get(receiver.id) ? <StatusSummary status={statuses.get(receiver.id)!} /> : <p className="lr-muted">{receiver.enabled ? "等待状态检查" : "已停用"}</p>}
      <div className="lr-actions"><button disabled={busy} onClick={() => edit(receiver)}>编辑</button><button disabled={busy} onClick={() => toggleReceiver(receiver)}>{receiver.enabled ? "停用" : "启用"}</button><button disabled={busy} onClick={() => void run(async () => { await localReceiversApi.remove(receiver.id); if (editing === receiver.id) reset(); await reload(); await refresh(); })}>删除</button>
        {receiver.latitude != null && receiver.longitude != null && <button onClick={() => useMapStore.getState().flyTo(receiver.latitude!, receiver.longitude!, 10)}>定位接收机</button>}
      </div>
    </article>)}
    <h4>当前可定位目标 · {currentTargets.length}</h4>
    {currentTargets.length === 0 && <p className="lr-muted">暂无新鲜位置目标；在线但零目标与连接失败会在接收机状态中分别显示。</p>}
    <div className="lr-targets">{currentTargets.map(target => {
      const aircraft = "icao24" in target;
      const id = aircraft ? target.icao24 : String(target.mmsi);
      const age = target.position_age ?? Math.max(0, Date.now() / 1000 - (aircraft ? target.time_position ?? 0 : target.ts));
      return <button className="lr-target" key={`${target.receiver_id ?? "local"}-${id}`} onClick={() => select(target)}>
        <strong>{aircraft ? target.callsign || id : target.name || id}</strong><span>{aircraft ? "ICAO" : "MMSI"} {id} · {Math.round(age)} 秒前</span><span>来源 {target.receiver_name ?? "本地接收机"}{target.local_demo ? " · DEMO 非真实" : ""}</span>
        <span>{aircraft ? target.velocity == null ? "速度未知" : `${Math.round(target.velocity)} m/s` : target.sog == null ? "速度未知" : `${target.sog.toFixed(1)} kn`}{target.rssi != null ? ` · RSSI ${target.rssi.toFixed(1)} dBFS` : ""}</span>
      </button>;
    })}</div>
  </section>;
}
