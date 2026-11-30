/**
 * 警铃弹窗底部的「要闻」栏：通讯社与主流媒体（tier ≤ 2）近 12 小时的新闻，
 * 同一事件只出一条（按 cluster_id），多家同时报道的排前面，取前 HEADLINE_COUNT 条。
 *
 * 和上面的高优先级警报分开：要闻不计入未读、不响铃，只是让警铃里随时能看到最新的重要新闻。
 * 弹窗打开时才请求，结果在模块级缓存 HEADLINE_TTL_MS，反复悬停不会重复请求。
 * 信源组开关沿用新闻面板（newsStore）的设置；全关时整栏不显示。
 */
import { useEffect, useMemo, useState } from "react";
import apiClient from "../../api/client";
import { useCatalog } from "../../i18n/catalog";
import { ALERTS } from "../../i18n/catalogs/alerts";
import { useNewsStore } from "../../store/newsStore";
import { useUIStore } from "../../store/uiStore";
import { safeUrl } from "../../utils/html";

export const HEADLINE_COUNT = 5;
export const HEADLINE_TTL_MS = 5 * 60_000;

export interface HeadlineItem {
  id: string; title: string; url?: string | null; source_name?: string; tier?: number;
  time_ts?: number | null; cluster_size?: number; cluster_id?: string | null;
}

/** 同一事件取一条（可信等级高者优先，其次最新），按「多家报道」再按时间排序。 */
export function pickHeadlines(items: HeadlineItem[], n = HEADLINE_COUNT): HeadlineItem[] {
  const byStory = new Map<string, HeadlineItem>();
  for (const it of items) {
    const key = it.cluster_id || it.id;
    const prev = byStory.get(key);
    if (!prev || (it.tier ?? 3) < (prev.tier ?? 3) || ((it.tier ?? 3) === (prev.tier ?? 3) && (it.time_ts ?? 0) > (prev.time_ts ?? 0))) {
      byStory.set(key, it);
    }
  }
  return [...byStory.values()]
    .sort((a, b) => ((b.cluster_size ?? 1) > 1 ? 1 : 0) - ((a.cluster_size ?? 1) > 1 ? 1 : 0)
      || (b.cluster_size ?? 1) - (a.cluster_size ?? 1)
      || (b.time_ts ?? 0) - (a.time_ts ?? 0))
    .slice(0, n);
}

let cache: { key: string; at: number; items: HeadlineItem[] } | null = null;
export function resetHeadlineCache() { cache = null; }

export default function AlertHeadlines({ ago }: { ago: (ts?: number | null) => string }) {
  const t = useCatalog(ALERTS, "alerts");
  const groupsPref = useNewsStore((s) => s.groups);
  const groups = useMemo(() => {
    if (!groupsPref) return undefined;
    return Object.entries(groupsPref).filter(([, v]) => v).map(([k]) => k).join(",");
  }, [groupsPref]);
  const key = groups ?? "*";
  const [items, setItems] = useState<HeadlineItem[] | null>(() => (cache && cache.key === key ? cache.items : null));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (groups === "") return;
    if (cache && cache.key === key && Date.now() - cache.at < HEADLINE_TTL_MS) { setItems(cache.items); return; }
    let alive = true;
    (async () => {
      try {
        const params: Record<string, string | number> = { tier_max: 2, hours: 12, limit: 120 };
        if (groups) params.groups = groups;
        const r = await apiClient.get<{ items?: HeadlineItem[] }>("/news", { params, timeout: 45_000 });
        const picked = pickHeadlines(r?.data?.items ?? []);
        cache = { key, at: Date.now(), items: picked };
        if (alive) { setItems(picked); setFailed(false); }
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => { alive = false; };
  }, [groups, key]);

  if (groups === "") return null;
  return (
    <section aria-label={t("headlines")} style={{ borderTop: "1px solid var(--border-strong, var(--border))" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px 2px" }}>
        <b style={{ color: "var(--text-1)", fontSize: 12 }}>{t("headlines")}</b>
        <button type="button" onClick={() => useUIStore.setState({ sidebarTab: "news" })}
          style={{ fontSize: 10.5, padding: "1px 6px", cursor: "pointer", background: "transparent", color: "var(--text-2)", border: "1px solid var(--border-2)" }}>
          {t("allNews")}
        </button>
      </div>
      <div style={{ padding: "2px 12px 6px", fontSize: 10, lineHeight: 1.5, color: "var(--text-3)" }}>{t("headlinesHint")}</div>
      {items === null && !failed && <div style={{ padding: "6px 12px" }}>{t("loading")}</div>}
      {failed && items === null && <div style={{ padding: "6px 12px", color: "var(--text-3)" }}>{t("headlinesFailed")}</div>}
      {items && items.length === 0 && <div style={{ padding: "6px 12px" }}>{t("headlinesEmpty")}</div>}
      {(items ?? []).map((it) => {
        const href = safeUrl(it.url);
        return (
          <div key={it.id} className="ggip-headline-row" style={{ padding: "6px 12px", borderTop: "1px solid var(--border-2)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 9.5, color: "var(--text-3)" }}>
              <span>{it.source_name}</span>
              {(it.cluster_size ?? 1) > 1 && (
                <span style={{ color: "var(--accent-hi)", border: "1px solid var(--accent-dim, var(--border-2))", padding: "0 4px", lineHeight: "13px" }}>
                  {t("outlets", { n: it.cluster_size ?? 1 })}
                </span>
              )}
              <span style={{ marginLeft: "auto", fontFamily: "var(--font-mono)" }}>{ago(it.time_ts)}</span>
            </div>
            {href
              ? <a href={href} target="_blank" rel="noopener noreferrer" style={{ display: "block", marginTop: 2, color: "var(--text-1)", textDecoration: "none" }}>{it.title}</a>
              : <div style={{ marginTop: 2, color: "var(--text-1)" }}>{it.title}</div>}
          </div>
        );
      })}
    </section>
  );
}
