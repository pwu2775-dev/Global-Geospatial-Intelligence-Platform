import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Download, ExternalLink, Images, Maximize2, Minus, Plus, RefreshCw } from "lucide-react";
import FloatingPanel, { makePanelGeom } from "./FloatingPanel";
import { downloadPhoto, fetchPhotoGallery, fetchPhotoInfo, photoUrl, type OnlinePhoto, type PhotoGalleryData, type PhotoInfo } from "../../api/photos";
import { usePhotoWindowStore } from "../../store/photoWindowStore";
import { useI18n } from "../../i18n/createI18n";
import { useCatalog } from "../../i18n/catalog";
import { ONLINE_PHOTOS_UI, PHOTO_WARNING_KEY } from "../../i18n/catalogs/onlinePhotosUi";
import "./online-photos.css";

/** 语言 → BCP47 tag（数字/日期 Intl 格式化用）。 */
function localeTag(language: string): string {
  return language === "en" ? "en" : language === "ja" ? "ja-JP" : "zh-CN";
}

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
  const t = useCatalog(ONLINE_PHOTOS_UI, "onlinePhotos");
  const { language } = useI18n();
  const nf = new Intl.NumberFormat(localeTag(language));
  return <div className="online-photo-controls">
    <label>{t("scope")}<select aria-label={t("photoScope")} value={radius} disabled={query.loading} onChange={e => changeRadius(Number(e.target.value))}><option value={2}>2 km</option><option value={5}>5 km</option><option value={20}>20 km</option></select></label>
    <select aria-label={t("linkedPlace")} value={group} disabled={query.loading} onChange={e => changeGroup(e.target.value)}>
      <option value="nearby">{t("nearby")}</option>{query.data?.places.map(p => <option key={p.id} value={p.id}>{t("placeWithDistance", { name: p.name, km: nf.format(p.distance_km) })}</option>)}
    </select>
    <button type="button" title={t("refreshPhotos")} aria-label={t("refreshOnlinePhotos")} disabled={query.loading} onClick={query.refresh}><RefreshCw size={12} /></button>
  </div>;
}
function QueryStatus({ query }: { query: ReturnType<typeof useGallery> }) {
  const t = useCatalog(ONLINE_PHOTOS_UI, "onlinePhotos");
  if (query.loading) return <p className="online-photo-status">{t("loadingOnlinePhotos")}</p>;
  if (query.error) return <div className="online-photo-status is-error">{t("onlinePhotosUnavailable")} <button onClick={query.refresh} aria-label={t("retryOnlinePhotos")}>{t("retry")}</button></div>;
  if (query.data?.group === "nearby" && !query.data.photos.length && query.data.warnings.some(w => w in PHOTO_WARNING_KEY || w === "附近照片暂不可用")) return <div className="online-photo-status is-error">{t("nearbyUnavailable")}<button onClick={query.refresh} aria-label={t("retryOnlinePhotos")}>{t("retry")}</button></div>;
  if (query.data && !query.data.photos.length) return <p className="online-photo-status">{t("noPhotosInScope")}</p>;
  return null;
}
function PhotoTile({ photo, onClick, selected = false }: { photo: OnlinePhoto; onClick: () => void; selected?: boolean }) {
  const t = useCatalog(ONLINE_PHOTOS_UI, "onlinePhotos");
  const [broken, setBroken] = useState(false);
  return <button className={`online-photo-tile${selected ? " is-selected" : ""}`} onClick={onClick} aria-label={t("viewPhoto", { label: photo.label })}>
    {!broken ? <img src={photoUrl(photo.title)} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} /> : <span className="online-photo-unavailable">{t("previewUnavailable")}</span>}
    <span title={photo.label}>{photo.label}</span>
  </button>;
}
export function LocationPhotos({ lat, lon }: { lat: number; lon: number }) {
  const t = useCatalog(ONLINE_PHOTOS_UI, "onlinePhotos");
  const [expanded, setExpanded] = useState(false), [radius, setRadius] = useState(5), [group, setGroup] = useState("nearby");
  const query = useGallery(lat, lon, radius, group, expanded);
  const openWindow = (title?: string) => usePhotoWindowStore.getState().open({ lat, lon, radius, group, selectedTitle: title, initialData: query.data ?? undefined });
  return <section className="location-online-photos">
    <button className="online-photo-entry" aria-label={t("onlinePhotos")} aria-expanded={expanded} onClick={() => setExpanded(v => !v)}><Images size={15} /><span>{t("onlinePhotos")}</span><ChevronDown size={13} className={expanded ? "is-expanded" : ""} /></button>
    {expanded && <div className="online-photo-inline">
      <GalleryControls radius={radius} group={group} query={query} changeRadius={r => { setRadius(r); setGroup("nearby"); }} changeGroup={setGroup} />
      <QueryStatus query={query} />
      {!query.loading && !query.error && query.data && <>
        <div className="online-photo-grid">{query.data.photos.slice(0, 6).map(photo => <PhotoTile key={photo.title} photo={photo} onClick={() => openWindow(photo.title)} />)}</div>
        {query.data.photos.length > 0 && <button className="online-photo-open" aria-label={t("browseAllWindowAria")} onClick={() => openWindow()}><Maximize2 size={12} />{t("browseAllWindow", { n: query.data.photos.length })}</button>}
        {query.data.warnings.map(w => <p className="online-photo-warning" key={w}>{w}</p>)}
      </>}
      <p className="online-photo-source">{t("inlineSource").split("\n").map((line, i, arr) => <span key={i}>{line}{i < arr.length - 1 && <br />}</span>)}</p>
    </div>}
  </section>;
}

function PhotoDetail({ photo }: { photo: OnlinePhoto }) {
  const t = useCatalog(ONLINE_PHOTOS_UI, "onlinePhotos");
  const { language } = useI18n();
  const nf = new Intl.NumberFormat(localeTag(language), { style: "percent" });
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
  const photoDate = current.date?.replace(/^\+/, "").split("T")[0];
  return <>
    <div className="online-photo-zoom"><button aria-label={t("zoomOut")} disabled={zoom <= 1} onClick={() => { setZoom(v => Math.max(1, v-.5)); setPan({ x: 0, y: 0 }); }}><Minus size={12} /></button><span>{nf.format(zoom)}</span><button aria-label={t("zoomIn")} disabled={zoom >= 4} onClick={() => setZoom(v => Math.min(4, v+.5))}><Plus size={12} /></button><button aria-label={t("fitWindow")} onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>{t("fitWindowShort")}</button></div>
    <div className="online-photo-image" style={{ cursor: zoom > 1 ? "grab" : "default", touchAction: "none" }}
      onPointerDown={e => { if (zoom <= 1 || e.button !== 0) return; e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, ox: pan.x, oy: pan.y }; }}
      onPointerMove={e => { if (drag.current) setPan({ x: drag.current.ox+e.clientX-drag.current.x, y: drag.current.oy+e.clientY-drag.current.y }); }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      {!broken ? <img alt={photo.label} src={photoUrl(photo.title, "display")} decoding="async" draggable={false} style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }} onError={() => setBroken(true)} /> : <p>{t("imageUnavailable")}</p>}
    </div>
    <div className="online-photo-caption">
      <strong>{photo.label}</strong>
      {current.description && <p>{current.description}</p>}
      <dl><div><dt>{t("author")}</dt><dd>{current.author || t("noAuthor")}</dd></div><div><dt>{t("photoDate")}</dt><dd>{photoDate || t("noDate")}</dd></div>
      <div><dt>{t("license")}</dt><dd>{current.license_url ? <a href={current.license_url} target="_blank" rel="noreferrer">{current.license || t("viewLicense")}</a> : current.license || t("seeSourcePage")}</dd></div>
      {photo.distance_km != null && <div><dt>{t("distanceToPoint")}</dt><dd>{new Intl.NumberFormat(localeTag(language)).format(photo.distance_km)} km</dd></div>}</dl>
      {infoError && <p className="online-photo-warning">{t("infoPartiallyUnavailable")}</p>}
      <div className="online-photo-actions"><button aria-label={t("downloadOriginal")} disabled={downloading} onClick={() => void save()}><Download size={13} />{downloading ? t("downloadingOriginal") : t("downloadOriginal")}</button><a href={photo.source_url} target="_blank" rel="noreferrer"><ExternalLink size={12} />{t("sourcePage")}</a></div>
      {downloadError && <p className="online-photo-warning">{t("downloadFailed")}</p>}
    </div>
  </>;
}

const photoGeom = makePanelGeom(860, 680);
function GalleryWindowContent({ location, contentHeight }: { location: NonNullable<ReturnType<typeof usePhotoWindowStore.getState>["location"]>; contentHeight?: number }) {
  const t = useCatalog(ONLINE_PHOTOS_UI, "onlinePhotos");
  const { language } = useI18n();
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
      <div className="online-photo-navigation"><button aria-label={t("prevPhoto")} onClick={() => move(-1)} disabled={list.length < 2}><ChevronLeft size={14} /></button><span>{new Intl.NumberFormat(localeTag(language)).format(index+1)} / {new Intl.NumberFormat(localeTag(language)).format(list.length)}</span><button aria-label={t("nextPhoto")} onClick={() => move(1)} disabled={list.length < 2}><ChevronRight size={14} /></button></div>
      <div className="online-photo-browse"><div ref={filmstrip} className="online-photo-filmstrip">{list.map(p => <PhotoTile key={p.title} photo={p} selected={p.title === photo.title} onClick={() => setTitle(p.title)} />)}</div><div className="online-photo-view"><PhotoDetail key={photo.title} photo={photo} /></div></div>
    </>}
    {query.data?.warnings.map(w => <p className="online-photo-warning" key={w}>{w}</p>)}
    <p className="online-photo-source">{t("windowSource")}</p>
  </div>;
}
export function OnlinePhotoWindow() {
  const t = useCatalog(ONLINE_PHOTOS_UI, "onlinePhotos");
  const { language } = useI18n();
  const nf = new Intl.NumberFormat(localeTag(language), { minimumFractionDigits: 5, maximumFractionDigits: 5 });
  const location = usePhotoWindowStore(s => s.location), close = usePhotoWindowStore(s => s.close);
  if (!location) return null;
  return <FloatingPanel title={t("onlinePhotos")} ariaLabel={t("onlinePhotosWindow")} geom={photoGeom} minW={540} minH={400} onClose={close}
    meta={<>{t("selectedPoint", { lat: nf.format(location.lat), lon: nf.format(location.lon) })}</>}>
    {size => <GalleryWindowContent key={`${location.lat}:${location.lon}:${location.selectedTitle ?? ""}`} location={location} contentHeight={size?.h} />}
  </FloatingPanel>;
}
