import { useEffect, useState, type ReactNode } from "react";
import { useDataStore } from "../../store/dataStore";
import { useMapStore } from "../../store/mapStore";
import PresetSwitcher from "./PresetSwitcher";
import AlertBell from "./AlertBell";
import { ageText, freshness, FRESHNESS_COLOR } from "../../utils/entityFormat";
import { useI18n } from "../../i18n";
import { isDemo } from "../../demo";
import { DemoBadge } from "../../demo/DemoUi";

function formatAge(iso: string | null, now: number, t: ReturnType<typeof useI18n>["t"]): string {
  return iso ? t("header.updatedAt", { rel: ageText(iso, now) }) : t("header.noData");
}

function CursorReadout() {
  const cursor = useMapStore((s) => s.cursor);
  const { t } = useI18n();
  return (
    <div className="header-cursor" style={{ fontSize: 9, letterSpacing: "0.06em", fontFamily: "var(--font-mono)", color: cursor ? "var(--accent-hi)" : "var(--text-faint)", flexShrink: 0, whiteSpace: "nowrap" }}>
      <span style={{ color: "var(--text-faint)" }}>{t("header.cursor")} </span>
      {/* 固定宽度：光标移出地图时读数变成「— —」，不能让这一段变窄把右边的城市时钟列表挤得跳位 */}
      <span style={{ display: "inline-block", width: "23ch", fontVariantNumeric: "tabular-nums" }}>{cursor
        ? <>{cursor[1] >= 0 ? "N" : "S"}&nbsp;{Math.abs(cursor[1]).toFixed(4)}&deg;&nbsp;{cursor[0] >= 0 ? "E" : "W"}&nbsp;{Math.abs(cursor[0]).toFixed(4)}&deg;</>
        : "— —"}</span>
    </div>
  );
}

function DataChannelStatus() {
  const wsConnected = useDataStore((s) => s.wsConnected);
  const lastAircraftUpdate = useDataStore((s) => s.lastAircraftUpdate);
  const { t } = useI18n();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);
  // 通道连接状态与数据新鲜度是两个独立维度：通道连着不代表数据就新鲜
  // （可能连上了但上游一直没推送新数据），因此分开配色，不共用一个颜色。
  const fresh = freshness(lastAircraftUpdate, now);
  return (
    <div title={wsConnected ? t("header.freshConnected") : t("header.freshDisconnected")}
      style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 10 }}>
      <span style={{ display: "inline-block", width: 5, height: 5, background: wsConnected ? "var(--green)" : "var(--red)" }}/>
      <span style={{ color: wsConnected ? "var(--green)" : "var(--text-3)", letterSpacing: "0.04em" }}>
        {wsConnected ? t("header.channelConnected") : t("header.channelDisconnected")}
      </span>
      <span style={{ color: "var(--text-faint)" }}>·</span>
      <span style={{ color: FRESHNESS_COLOR[fresh], letterSpacing: "0.04em" }}>
        {formatAge(lastAircraftUpdate, now, t)}
      </span>
    </div>
  );
}

export default function Header({ children }: { children?: ReactNode }) {
  const aircraftStats = useDataStore((s) => s.aircraftStats);
  const shipStats = useDataStore((s) => s.shipStats);
  const longitude = useMapStore((s) => s.longitude);
  const latitude = useMapStore((s) => s.latitude);
  const { t } = useI18n();

  return (
    <header className={`ggip-header${children ? " ggip-header--cities" : ""}`} style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 40, height: "var(--header-h)", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 14px", background: "var(--bg-1)", borderBottom: "1px solid var(--border)", backdropFilter: "blur(20px)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" style={{ flexShrink: 0 }} aria-hidden>
          <circle cx="9" cy="9" r="7.5" stroke="var(--accent)" strokeWidth="1"/>
          <path d="M9 1.5 L9 16.5 M1.5 9 L16.5 9" stroke="var(--accent)" strokeWidth="0.8" opacity="0.5"/>
          <ellipse cx="9" cy="9" rx="3.5" ry="7.5" stroke="var(--accent)" strokeWidth="0.8" opacity="0.5"/>
          <circle cx="9" cy="9" r="1.5" fill="var(--accent)"/>
        </svg>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--accent-hi)", letterSpacing: "0.08em", lineHeight: 1 }}>GGIP</div>
          <div className="header-product" style={{ fontSize: 9, color: "var(--text-3)", letterSpacing: "0.12em", marginTop: 1 }}>{t("common.appSubtitle")}</div>
        </div>
        <div style={{ width: 1, height: 24, background: "var(--border)", margin: "0 6px" }} />
        <div className="header-center" style={{ fontSize: 9, color: "var(--text-3)", letterSpacing: "0.06em", fontFamily: "var(--font-mono)" }}>
          <span style={{ color: "var(--text-faint)" }}>{t("header.center")} </span>
          {latitude >= 0 ? "N" : "S"}&nbsp;{Math.abs(latitude).toFixed(3)}&deg;&nbsp;
          {longitude >= 0 ? "E" : "W"}&nbsp;{Math.abs(longitude).toFixed(3)}&deg;
        </div>
        <CursorReadout />
      </div>

      {children && <div className="header-city-slot">{children}</div>}

      <div className="header-tools" style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 11, minWidth: 0 }}>
        <PresetSwitcher />
        {isDemo && <DemoBadge />}
        <AlertBell />
        <div style={{ width: 1, height: 20, background: "var(--border)" }} />
        {aircraftStats && <div style={{ color: "var(--text-2)" }}><b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)", fontSize: 12 }}>{aircraftStats.total_online.toLocaleString()}</b> <span style={{ fontSize: 10, color: "var(--text-3)" }}>{t("header.aircraftCount")}</span></div>}
        {shipStats && shipStats.total > 0 && <div style={{ color: "var(--text-2)" }}><b style={{ color: "var(--text-1)", fontFamily: "var(--font-mono)", fontSize: 12 }}>{shipStats.total.toLocaleString()}</b> <span style={{ fontSize: 10, color: "var(--text-3)" }}>{t("header.shipCount")}</span></div>}
        <div style={{ width: 1, height: 20, background: "var(--border)" }} />
        <DataChannelStatus />
      </div>
    </header>
  );
}
