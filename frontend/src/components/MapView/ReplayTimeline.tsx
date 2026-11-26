/**
 * 底部历史轨迹回放时间轴——收起时是一颗小按钮（无可回放数据时置灰），
 * 点击展开为拖拽游标+播放/暂停+倍速+起止时刻的完整控制条。
 *
 * 回放范围/播放状态在 replayStore；实际"某时刻画面长什么样"的取数+写入
 * dataStore 逻辑在 hooks/useAircraftReplay.ts（已挂在 MapWorkspace 的
 * DataDrivers 里，本组件只管 UI 与用户交互，不发任何网络请求）。
 */

import { useReplayStore, type ReplaySpeed } from "../../store/replayStore";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { formatTime } from "../../i18n/format";
import { REPLAY } from "../../i18n/catalogs/replay";

const SPEEDS: ReplaySpeed[] = [1, 2, 8];

const barStyle: React.CSSProperties = {
  position: "absolute",
  bottom: "var(--status-h)",
  left: "var(--sidebar-w)",
  right: 0,
  zIndex: 15,
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 10,
  padding: "4px 12px",
  minHeight: 34,
  minWidth: 0,
  background: "var(--status-bg)",
  borderTop: "1px solid var(--border)",
  backdropFilter: "blur(12px)",
  fontFamily: '"JetBrains Mono", "Cascadia Code", "Consolas", monospace',
  fontSize: 10.5,
  color: "var(--text-2)",
};

const btnStyle: React.CSSProperties = {
  padding: "3px 8px", fontSize: 10, cursor: "pointer",
  border: "1px solid var(--border-strong)", background: "var(--bg-2)", color: "var(--text-2)",
  minWidth: 0, whiteSpace: "normal", overflowWrap: "break-word",
};

export default function ReplayTimeline() {
  const active = useReplayStore((s) => s.active);
  const available = useReplayStore((s) => s.available);
  const startTs = useReplayStore((s) => s.startTs);
  const endTs = useReplayStore((s) => s.endTs);
  const currentTs = useReplayStore((s) => s.currentTs);
  const playing = useReplayStore((s) => s.playing);
  const speed = useReplayStore((s) => s.speed);
  const enter = useReplayStore((s) => s.enter);
  const exit = useReplayStore((s) => s.exit);
  const play = useReplayStore((s) => s.play);
  const pause = useReplayStore((s) => s.pause);
  const seek = useReplayStore((s) => s.seek);
  const setSpeed = useReplayStore((s) => s.setSpeed);
  const { language } = useI18n();
  const t = useCatalog(REPLAY, "replay");
  const clock = (ts: number) => formatTime(ts * 1000, language);

  if (!active) {
    return (
      <button
        onClick={enter}
        disabled={!available}
        title={available ? t("openTitle") : t("unavailable")}
        style={{
          // 叠在比例尺之上并与它右缘对齐（同样让开右侧面板）。比例尺高约 57–60px，战术终端 / HUD 下还会
          // 多出 --ui-gap 的抬升，这里同步加上并留足余量；之前固定 status-h+106 在 HUD 下和比例尺顶部重叠。
          position: "absolute", bottom: "calc(var(--status-h) + var(--ui-gap, 0px) + 114px)",
          right: "calc(var(--right-panel-w, 0px) + 14px)", zIndex: 15, transition: "right 0.18s ease",
          padding: "5px 10px", fontSize: 10.5, cursor: available ? "pointer" : "default",
          border: "1px solid var(--border-strong)",
          background: "var(--bg-2)",
          color: available ? "var(--text-1)" : "var(--text-3)",
          opacity: available ? 1 : 0.55,
          maxWidth: 220, minWidth: 0, whiteSpace: "normal", overflowWrap: "break-word",
        }}
      >
        {t("open")}
      </button>
    );
  }

  if (!available || startTs == null || endTs == null || currentTs == null) {
    // 回放中途数据源被清空（后端重启/长期静默）——提示并允许退出
    return (
      <div style={barStyle}>
        <span style={{ color: "var(--text-3)", minWidth: 0, overflowWrap: "break-word" }}>{t("stale")}</span>
        <button onClick={exit} style={{ ...btnStyle, marginLeft: "auto" }}>{t("exit")}</button>
      </div>
    );
  }

  return (
    <div style={barStyle}>
      <button onClick={exit} style={btnStyle} title={t("exitTitle")}>{t("exit")}</button>
      <button onClick={playing ? pause : play} style={{ ...btnStyle, minWidth: 32 }}>
        {playing ? "❚❚" : "▶"}
      </button>
      <div style={{ display: "flex", gap: 3, flexWrap: "wrap", minWidth: 0 }}>
        {SPEEDS.map((s) => (
          <button
            key={s}
            onClick={() => setSpeed(s)}
            style={{
              ...btnStyle,
              border: `1px solid ${speed === s ? "var(--accent)" : "var(--border-strong)"}`,
              background: speed === s ? "var(--accent-dim)" : "var(--bg-2)",
              color: speed === s ? "var(--accent-hi)" : "var(--text-2)",
            }}
          >
            {s}×
          </button>
        ))}
      </div>
      <span style={{ color: "var(--text-3)", flexShrink: 0 }}>{clock(startTs)}</span>
      <input
        type="range"
        min={startTs}
        max={endTs}
        step={1}
        value={currentTs}
        onChange={(e) => seek(Number(e.target.value))}
        style={{ flex: "1 1 120px", minWidth: 0 }}
      />
      <span style={{ color: "var(--text-3)", flexShrink: 0 }}>{clock(endTs)}</span>
      <span style={{ color: "var(--accent-hi)", fontWeight: 700, flexShrink: 0, minWidth: 62, textAlign: "right" }}>
        {clock(currentTs)}
      </span>
    </div>
  );
}
