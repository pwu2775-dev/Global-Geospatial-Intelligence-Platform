import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Download, ExternalLink, Images, Maximize2, Minus, Plus, RefreshCw } from "lucide-react";
import FloatingPanel, { makePanelGeom } from "./FloatingPanel";
import { downloadPhoto, fetchPhotoGallery, fetchPhotoInfo, photoUrl, type OnlinePhoto, type PhotoGalleryData, type PhotoInfo } from "../../api/photos";
import { usePhotoWindowStore } from "../../store/photoWindowStore";
import "./online-photos.css";

function useGallery(lat: number, lon: number, radius: number, group: string, enabled: boolean, initialData?: PhotoGalleryData) {
  const [data, setData] = useState<PhotoGalleryData | null>(initialData ?? null);
  const [loading, setLoading] = useState(false), [error, setError] = useState(false), [version, setVersion] = useState(0);
  const skipInitial = useRef(!!initialData);
  useEffect(() => {
    if (!enabled) return;
    if (skipInitial.current) { skipInitial.current = false; return; }
    const controller = new AbortController();
    setLoading(true); setError(false);
    fetchPhotoGallery(lat, lon, radius, group, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(() => { if (!controller.signal.aborted) setError(true); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [lat, lon, radius, group, enabled, version]);
  return { data, loading, error, refresh: () => setVersion(v => v+1) };
}

function GalleryControls({ radius, group, query, changeRadius, changeGroup }: {
  radius: number; group: string; query: ReturnType<typeof useGallery>; changeRadius: (r: number) => void; changeGroup: (g: string) => void;
}) {
  return <div className="online-photo-controls">
    <label>范围<select aria-label="照片搜索范围" value={radius} disabled={query.loading} onChange={e => changeRadius(Number(e.target.value))}><option value={2}>2 km</option><option value={5}>5 km</option><option value={20}>20 km</option></select></label>
    <select aria-label="照片关联地点" value={group} disabled={query.loading} onChange={e => changeGroup(e.target.value)}>
      <option value="nearby">附近地理照片</option>{query.data?.places.map(p => <option key={p.id} value={p.id}>{p.name} · {p.distance_km} km</option>)}
    </select>
    <button type="button" title="刷新照片列表" aria-label="刷新在线照片" disabled={query.loading} onClick={query.refresh}><RefreshCw size={12} /></button>
  </div>;
}
function QueryStatus({ query }: { query: ReturnType<typeof useGallery> }) {
  if (query.loading) return <p className="online-photo-status">正在加载在线照片…</p>;
  if (query.error) return <div className="online-photo-status is-error">在线照片暂不可用，请重试 <button onClick={query.refresh} aria-label="重试在线照片">重试</button></div>;
  if (query.data?.group === "nearby" && !query.data.photos.length && query.data.warnings.includes("附近照片暂不可用")) return <div className="online-photo-status is-error">附近照片暂不可用，可重试或选择关联地点。<button onClick={query.refresh} aria-label="重试在线照片">重试</button></div>;
  if (query.data && !query.data.photos.length) return <p className="online-photo-status">当前范围没有可用照片。可扩大范围，或选择上方的关联地点。</p>;
  return null;
}
function PhotoTile({ photo, onClick, selected = false }: { photo: OnlinePhoto; onClick: () => void; selected?: boolean }) {
  const [broken, setBroken] = useState(false);
  return <button className={`online-photo-tile${selected ? " is-selected" : ""}`} onClick={onClick} aria-label={`查看照片：${photo.label}`}>
    {!broken ? <img src={photoUrl(photo.title)} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} /> : <span className="online-photo-unavailable">预览不可用</span>}
    <span title={photo.label}>{photo.label}</span>
  </button>;
}
export function LocationPhotos({ lat, lon }: { lat: number; lon: number }) {
  const [expanded, setExpanded] = useState(false), [radius, setRadius] = useState(5), [group, setGroup] = useState("nearby");
  const query = useGallery(lat, lon, radius, group, expanded);
  const openWindow = (title?: string) => usePhotoWindowStore.getState().open({ lat, lon, radius, group, selectedTitle: title, initialData: query.data ?? undefined });
  return <section className="location-online-photos">
    <button className="online-photo-entry" aria-label="在线照片" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}><Images size={15} /><span>在线照片</span><ChevronDown size={13} className={expanded ? "is-expanded" : ""} /></button>
    {expanded && <div className="online-photo-inline">
      <GalleryControls radius={radius} group={group} query={query} changeRadius={r => { setRadius(r); setGroup("nearby"); }} changeGroup={setGroup} />
      <QueryStatus query={query} />
      {!query.loading && !query.error && query.data && <>
        <div className="online-photo-grid">{query.data.photos.slice(0, 6).map(photo => <PhotoTile key={photo.title} photo={photo} onClick={() => openWindow(photo.title)} />)}</div>
        {query.data.photos.length > 0 && <button className="online-photo-open" aria-label="独立窗口浏览" onClick={() => openWindow()}><Maximize2 size={12} />浏览全部 · 独立窗口（{query.data.photos.length}）</button>}
        {query.data.warnings.map(w => <p className="online-photo-warning" key={w}>{w}</p>)}
      </>}
      <p className="online-photo-source">Wikimedia Commons · OsmAnd 照片索引<br />可能含历史照片或示意图，不代表此刻现场。</p>
    </div>}
  </section>;
}

function PhotoDetail({ photo }: { photo: OnlinePhoto }) {
  const [info, setInfo] = useState<PhotoInfo | null>(null), [infoError, setInfoError] = useState(false), [downloading, setDownloading] = useState(false), [downloadError, setDownloadError] = useState(false), [broken, setBroken] = useState(false);
  const download = useRef<AbortController | null>(null);
  const [zoom, setZoom] = useState(1), [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    if (!photo.author || !photo.license || !photo.description) fetchPhotoInfo(photo.title, controller.signal).then(value => { if (!controller.signal.aborted) setInfo(value); }).catch(() => { if (!controller.signal.aborted) setInfoError(true); });
    return () => { controller.abort(); download.current?.abort(); };
  }, [photo]);
  const current = { ...photo, ...info };
  const save = async () => {
    const controller = new AbortController(); download.current = controller; setDownloading(true); setDownloadError(false);
    try { await downloadPhoto(photo.title, controller.signal); }
    catch { if (!controller.signal.aborted) setDownloadError(true); }
    finally { if (!controller.signal.aborted) setDownloading(false); }
  };
  return <>
    <div className="online-photo-zoom"><button aria-label="缩小图片" disabled={zoom <= 1} onClick={() => { setZoom(v => Math.max(1, v-.5)); setPan({ x: 0, y: 0 }); }}><Minus size={12} /></button><span>{Math.round(zoom*100)}%</span><button aria-label="放大图片" disabled={zoom >= 4} onClick={() => setZoom(v => Math.min(4, v+.5))}><Plus size={12} /></button><button aria-label="图片适应窗口" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>适应窗口</button></div>
    <div className="online-photo-image" style={{ cursor: zoom > 1 ? "grab" : "default", touchAction: "none" }}
      onPointerDown={e => { if (zoom <= 1 || e.button !== 0) return; e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, ox: pan.x, oy: pan.y }; }}
      onPointerMove={e => { if (drag.current) setPan({ x: drag.current.ox+e.clientX-drag.current.x, y: drag.current.oy+e.clientY-drag.current.y }); }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      {!broken ? <img alt={photo.label} src={photoUrl(photo.title, "display")} decoding="async" draggable={false} style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }} onError={() => setBroken(true)} /> : <p>图片暂不可用，请打开来源页面查看。</p>}
    </div>
    <div className="online-photo-caption">
      <strong>{photo.label}</strong>
      {current.description && <p>{current.description}</p>}
      <dl><div><dt>作者</dt><dd>{current.author || "暂无作者信息"}</dd></div><div><dt>图片日期</dt><dd>{current.date?.replace(/^\+/, "").split("T")[0] || "暂无日期"}</dd></div>
      <div><dt>许可</dt><dd>{current.license_url ? <a href={current.license_url} target="_blank" rel="noreferrer">{current.license || "查看许可"}</a> : current.license || "详见来源页面"}</dd></div>
      {photo.distance_km != null && <div><dt>距选点</dt><dd>{photo.distance_km} km</dd></div>}</dl>
      {infoError && <p className="online-photo-warning">部分图片信息暂不可用，详情可查看来源页面。</p>}
      <div className="online-photo-actions"><button aria-label="下载原图" disabled={downloading} onClick={() => void save()}><Download size={13} />{downloading ? "正在获取原图…" : "下载原图"}</button><a href={photo.source_url} target="_blank" rel="noreferrer"><ExternalLink size={12} />来源页面</a></div>
      {downloadError && <p className="online-photo-warning">下载失败，请重试或从来源页面下载。</p>}
    </div>
  </>;
}

const photoGeom = makePanelGeom(860, 680);
function GalleryWindowContent({ location, contentHeight }: { location: NonNullable<ReturnType<typeof usePhotoWindowStore.getState>["location"]>; contentHeight?: number }) {
  const [radius, setRadius] = useState(location.radius), [group, setGroup] = useState(location.group), [title, setTitle] = useState(location.selectedTitle);
  const query = useGallery(location.lat, location.lon, radius, group, true, location.initialData);
  const root = useRef<HTMLDivElement>(null);
  const filmstrip = useRef<HTMLDivElement>(null);
  useEffect(() => root.current?.focus(), []);
  const list = query.data?.photos ?? [], index = Math.max(0, list.findIndex(p => p.title === title)), photo = list[index];
  useEffect(() => {
    const container = filmstrip.current, item = container?.querySelector<HTMLElement>(".is-selected");
    if (!container || !item) return;
    const top = item.offsetTop - container.offsetTop;
    if (top < container.scrollTop) container.scrollTop = top;
    else if (top + item.offsetHeight > container.scrollTop + container.clientHeight) container.scrollTop = top + item.offsetHeight - container.clientHeight;
  }, [photo]);
  const move = (delta: number) => { if (list.length) setTitle(list[(index+delta+list.length)%list.length].title); };
  return <div ref={root} tabIndex={-1} className="online-photo-gallery" style={{ "--online-photo-image-height": `${Math.max(180, (contentHeight ?? 530)-280)}px` } as CSSProperties} onKeyDown={e => { if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return; if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); move(e.key === "ArrowLeft" ? -1 : 1); } }}>
    <GalleryControls radius={radius} group={group} query={query} changeRadius={r => { setRadius(r); setGroup("nearby"); }} changeGroup={setGroup} />
    <QueryStatus query={query} />
    {!query.loading && !query.error && photo && <>
      <div className="online-photo-navigation"><button aria-label="上一张照片" onClick={() => move(-1)} disabled={list.length < 2}><ChevronLeft size={14} /></button><span>{index+1} / {list.length}</span><button aria-label="下一张照片" onClick={() => move(1)} disabled={list.length < 2}><ChevronRight size={14} /></button></div>
      <div className="online-photo-browse"><div ref={filmstrip} className="online-photo-filmstrip">{list.map(p => <PhotoTile key={p.title} photo={p} selected={p.title === photo.title} onClick={() => setTitle(p.title)} />)}</div><div className="online-photo-view"><PhotoDetail key={photo.title} photo={photo} /></div></div>
    </>}
    {query.data?.warnings.map(w => <p className="online-photo-warning" key={w}>{w}</p>)}
    <p className="online-photo-source">Wikimedia Commons · OsmAnd 照片索引。附近照片按拍摄坐标查询；关联地点的照片按条目关联，不一定拍摄于选点。最多显示 60 张。</p>
  </div>;
}
export function OnlinePhotoWindow() {
  const location = usePhotoWindowStore(s => s.location), close = usePhotoWindowStore(s => s.close);
  if (!location) return null;
  return <FloatingPanel title="在线照片" ariaLabel="在线照片独立窗口" geom={photoGeom} minW={540} minH={400} onClose={close}
    meta={<>选点：{location.lat.toFixed(5)}°，{location.lon.toFixed(5)}° · 窗口固定在此位置，可独立拖动与缩放</>}>
    {size => <GalleryWindowContent key={`${location.lat}:${location.lon}:${location.selectedTitle ?? ""}`} location={location} contentHeight={size?.h} />}
  </FloatingPanel>;
}
