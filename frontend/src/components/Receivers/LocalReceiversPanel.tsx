/**
 * 本地接收机面板：配置局域网 / Windows 解码器（ADS-B、AIS）的 HTTP JSON 源，
 * 展示接收机状态与当前可定位目标，并把目标交给地图与详情面板。
 *
 * 多语言：全部可见文案 / 字段标签 / 按钮 / aria-label / 空态 / 加载与错误提示
 * 走 LOCAL_RECEIVERS_TEXT 三语目录，渲染期 useCatalog 取词（模块顶层零翻译调用，
 * 切语言即时生效）；目标数、秒数、速度、RSSI、检查时刻走 Intl
 * （formatNumber / formatDecimal / formatTime）随语言格式化。
 * 接收机名称、URL、后端 error 原文是数据，原样展示，不做翻译。
 */

import { useEffect, useRef, useState } from "react";
import { localReceiversApi, type LocalReceiver, type LocalReceiverInput, type ReceiverStatus } from "../../api/localReceivers";
import { useLocalReceiversStore } from "../../store/localReceiversStore";
import { useMapStore } from "../../store/mapStore";
import { useDataStore } from "../../store/dataStore";
import { usePolling } from "../../hooks/usePolling";
import { useReplayStore } from "../../store/replayStore";
import type { AircraftPosition, ShipPosition } from "../../types";
import { useCatalog } from "../../i18n/catalog";
import { formatDecimal, formatNumber, formatTime, useI18n } from "../../i18n";
import { LOCAL_RECEIVERS_TEXT } from "../../i18n/catalogs/localReceiversUi";
import "./LocalReceiversPanel.css";

type Kind = LocalReceiverInput["kind"];
type Form = Omit<LocalReceiverInput, "latitude" | "longitude" | "poll_seconds"> & { latitude: string; longitude: string; poll_seconds: string };
type LocalShip = ShipPosition & { receiver_id?: string; receiver_name?: string; position_age?: number; rssi?: number | null; local_demo?: boolean };
/** URL 输入框的示例占位（通用文档示例地址；不作为默认值写入表单，避免暗示固定网段）。 */
const endpoint = (kind: Kind) => `http://192.168.1.50:${kind === "adsb" ? 8080 : 8081}/data/${kind === "adsb" ? "aircraft" : "ships"}.json`;
/** 协议名，不进翻译目录。 */
const KIND_LABEL: Record<Kind, string> = { adsb: "ADS-B", ais: "AIS" };
/** ReceiverStatus.state → 目录键（只存键名，不存译文）。 */
const STATE_LABEL_ID: Record<ReceiverStatus["state"], string> = { connected: "stateConnected", disabled: "stateDisabled", error: "stateError", stale: "stateStale" };
const freshForm = (kind: Kind, name: string): Form => ({ kind, name, url: "", enabled: false, poll_seconds: "2", latitude: "", longitude: "" });

/** 校验结果：失败只带目录键，由渲染期翻译成当前语言。 */
type Draft = { input: LocalReceiverInput } | { errorId: string };

function readForm(form: Form): Draft {
  let parsed: URL;
  try { parsed = new URL(form.url.trim()); } catch { return { errorId: "errUrl" }; }
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return { errorId: "errUrlAuth" };
  if (!form.name.trim()) return { errorId: "errName" };
  const seconds = Number(form.poll_seconds);
  if (!Number.isInteger(seconds) || seconds < 2 || seconds > 60) return { errorId: "errPoll" };
  const hasLat = form.latitude.trim() !== "", hasLon = form.longitude.trim() !== "";
  if (hasLat !== hasLon) return { errorId: "errLatLonPair" };
  const lat = hasLat ? Number(form.latitude) : null, lon = hasLon ? Number(form.longitude) : null;
  if ((lat !== null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) || (lon !== null && (!Number.isFinite(lon) || Math.abs(lon) > 180))) return { errorId: "errCoords" };
  return { input: { kind: form.kind, name: form.name.trim(), url: form.url.trim(), enabled: form.enabled, poll_seconds: seconds, latitude: lat, longitude: lon } };
}

function StatusSummary({ status }: { status: ReceiverStatus }) {
  const t = useCatalog(LOCAL_RECEIVERS_TEXT, "localReceivers");
  const { language } = useI18n();
  return <div className={`lr-status lr-status-${status.state}`}>
    <strong>{t(STATE_LABEL_ID[status.state])}</strong>
    {status.demo && <span className="lr-demo">{t("demoBadge")}</span>}
    {status.state === "connected" && <span>{t("statusConnected", { n: formatNumber(status.total_seen ?? status.plotted ?? 0, language), m: formatNumber(status.plotted ?? 0, language) })}</span>}
    {(status.without_position ?? 0) > 0 && <span>{t("statusNoPosition", { n: formatNumber(status.without_position ?? 0, language) })}</span>}
    {(status.expired ?? 0) > 0 && <span>{t("statusExpired", { n: formatNumber(status.expired ?? 0, language) })}</span>}
    {status.state === "error" && <span>{t("statusReadFailed")}</span>}
    {status.state === "error" && status.error && <span>{status.error.slice(0, 200)}</span>}
    {status.state === "stale" && <span>{t("statusStale")}</span>}
    {status.checked_at != null && <span>{t("statusCheckedAt", { time: formatTime(status.checked_at * 1000, language) })}</span>}
    {status.messages != null && <span>{t("statusMessages", { n: formatNumber(status.messages, language) })}</span>}
  </div>;
}

export default function LocalReceiversPanel({ kind = "adsb" }: { kind?: Kind }) {
  const t = useCatalog(LOCAL_RECEIVERS_TEXT, "localReceivers");
  const { language } = useI18n();
  const kindName = KIND_LABEL[kind];
  const defaultName = (target: Kind) => t(target === "adsb" ? "nameAdsb" : "nameAis");
  const [receivers, setReceivers] = useState<LocalReceiver[]>([]);
  const [form, setForm] = useState<Form>(() => freshForm(kind, defaultName(kind)));
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [errorId, setErrorId] = useState<string | null>(null);
  const [noticeId, setNoticeId] = useState<string | null>(null);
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
    void reload().catch(() => { if (mounted.current) setErrorId("loadFailed"); });
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    // 切换类型时按当前语言取默认名称；改语言不重置用户已填内容，故只依赖 kind
    setForm(freshForm(kind, defaultName(kind)));
    setEditing(undefined); setProbe(null); setNoticeId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
  usePolling(refresh, 2000, { enabled: !layerActive });
  const change = <K extends keyof Form>(key: K, value: Form[K]) => { setForm(previous => ({ ...previous, [key]: value })); setProbe(null); setNoticeId(null); };
  const run = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setErrorId(null); setNoticeId(null);
    try { await action(); } catch { if (mounted.current) setErrorId("actionFailed"); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  };
  const submit = (test: boolean) => {
    const draft = readForm(form);
    if ("errorId" in draft) { setErrorId(draft.errorId); return; }
    const input = draft.input;
    void run(async () => {
      if (test) { const result = await localReceiversApi.probe(input); if (mounted.current) setProbe(result); }
      else {
        const saved = await localReceiversApi.save(input, editing);
        if (mounted.current) { setEditing(saved.id); setNoticeId("savedNotice"); setProbe(null); }
        await reload(); await refresh();
      }
    });
  };
  const edit = (receiver: LocalReceiver) => {
    setForm({ ...receiver, poll_seconds: String(receiver.poll_seconds), latitude: receiver.latitude == null ? "" : String(receiver.latitude), longitude: receiver.longitude == null ? "" : String(receiver.longitude) });
    setEditing(receiver.id); setProbe(null); setErrorId(null); setNoticeId(null);
  };
  const reset = () => { setForm(freshForm(kind, defaultName(kind))); setEditing(undefined); setProbe(null); setErrorId(null); setNoticeId(null); };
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
  return <section className="local-receivers-panel" aria-label={t("sectionAria", { kind: kindName })}>
    <p className="lr-help">{t("help")}</p>
    <button className="lr-layer" type="button" aria-pressed={layerActive} onClick={() => useMapStore.getState().toggleLayer(layerId)}>{t("layerToggle", { action: layerActive ? t("layerHide") : t("layerShow"), kind: kindName })}</button>
    {replay && <p className="lr-muted">{t("replayNote")}</p>}
    {snapshot?.demo && <p className="lr-demo">{t("demoBadge")}</p>}
    {(errorId || snapshotError) && <p className="lr-error" role="alert">{errorId ? t(errorId) : t("refreshFailed")}</p>}
    {noticeId && <p role="status">{t(noticeId)}</p>}
    <form className="lr-form" onSubmit={event => { event.preventDefault(); submit(false); }}>
      <h4>{editing ? t("formEdit") : t("formAdd")}</h4>
      <fieldset disabled={busy}>
        <label>{t("labelKind")}<select value={kind} disabled><option value="adsb">{t("optionAdsb")}</option><option value="ais">{t("optionAis")}</option></select></label>
        <label>{t("labelName")}<input value={form.name} onChange={event => change("name", event.target.value)} /></label>
        <label>{t("labelUrl")}<input type="text" inputMode="url" value={form.url} placeholder={endpoint(kind)} onChange={event => change("url", event.target.value)} spellCheck={false} /></label>
        <label>{t("labelPoll")}<input type="number" min={2} max={60} value={form.poll_seconds} onChange={event => change("poll_seconds", event.target.value)} /></label>
        <div className="lr-coordinates"><label>{t("labelLat")}<input type="number" step="any" min={-90} max={90} placeholder={t("optional")} value={form.latitude} onChange={event => change("latitude", event.target.value)} /></label><label>{t("labelLon")}<input type="number" step="any" min={-180} max={180} placeholder={t("optional")} value={form.longitude} onChange={event => change("longitude", event.target.value)} /></label></div>
        <label className="lr-checkbox"><input type="checkbox" checked={form.enabled} onChange={event => change("enabled", event.target.checked)} />{t("labelEnabled")}</label>
        <div className="lr-actions"><button type="button" onClick={() => submit(true)}>{t("btnTest")}</button><button type="submit">{t("btnSave")}</button><button type="button" onClick={reset}>{t("btnReset")}</button></div>
      </fieldset>
    </form>
    {busy && <p role="status">{t("busy")}</p>}
    {probe && <div className="lr-probe"><span className="lr-muted">{t("probeUnsaved")}</span><StatusSummary status={probe} /></div>}
    <h4>{t("savedHeading", { n: formatNumber(visibleReceivers.length, language) })}</h4>
    {visibleReceivers.length === 0 && <p className="lr-muted">{t("emptyReceivers")}</p>}
    {visibleReceivers.map(receiver => <article className="lr-receiver" key={receiver.id}>
      <strong>{receiver.name}</strong><p className="lr-url">{receiver.url}</p>
      {statuses.get(receiver.id) ? <StatusSummary status={statuses.get(receiver.id)!} /> : <p className="lr-muted">{receiver.enabled ? t("waitingStatus") : t("stateDisabled")}</p>}
      <div className="lr-actions"><button disabled={busy} onClick={() => edit(receiver)}>{t("btnEdit")}</button><button disabled={busy} onClick={() => toggleReceiver(receiver)}>{receiver.enabled ? t("btnDisable") : t("btnEnable")}</button><button disabled={busy} onClick={() => void run(async () => { await localReceiversApi.remove(receiver.id); if (editing === receiver.id) reset(); await reload(); await refresh(); })}>{t("btnDelete")}</button>
        {receiver.latitude != null && receiver.longitude != null && <button onClick={() => useMapStore.getState().flyTo(receiver.latitude!, receiver.longitude!, 10)}>{t("btnFlyTo")}</button>}
      </div>
    </article>)}
    <h4>{t("targetsHeading", { n: formatNumber(currentTargets.length, language) })}</h4>
    {currentTargets.length === 0 && <p className="lr-muted">{t("emptyTargets")}</p>}
    <div className="lr-targets">{currentTargets.map(target => {
      const aircraft = "icao24" in target;
      const id = aircraft ? target.icao24 : String(target.mmsi);
      const age = target.position_age ?? Math.max(0, Date.now() / 1000 - (aircraft ? target.time_position ?? 0 : target.ts));
      return <button className="lr-target" key={`${target.receiver_id ?? "local"}-${id}`} onClick={() => select(target)}>
        <strong>{aircraft ? target.callsign || id : target.name || id}</strong><span>{aircraft ? "ICAO" : "MMSI"} {id} · {t("targetAge", { n: formatNumber(Math.round(age), language) })}</span><span>{t("targetSource", { name: target.receiver_name ?? t("defaultReceiverName") })}{target.local_demo ? t("demoTargetSuffix") : ""}</span>
        <span>{aircraft ? target.velocity == null ? t("speedUnknown") : `${formatNumber(Math.round(target.velocity), language)} m/s` : target.sog == null ? t("speedUnknown") : `${formatDecimal(target.sog, language, 1)} kn`}{target.rssi != null ? ` · RSSI ${formatDecimal(target.rssi, language, 1)} dBFS` : ""}</span>
      </button>;
    })}</div>
  </section>;
}
