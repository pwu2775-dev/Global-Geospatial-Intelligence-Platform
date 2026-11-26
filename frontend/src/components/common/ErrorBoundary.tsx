/**
 * React 错误边界。
 *
 * 此前全项目没有任何边界：29 个图层组件都在 map 的 styledata 回调里跑，
 * 任意一个抛出未捕获异常，整棵 React 树卸载 → 整页白屏，且用户看不到原因。
 *
 * 两种用法：
 *   variant="app"    根级兜底，整页故障卡片 + 重载
 *   variant="layers" 包住地图图层子树。图层崩溃时地图、侧栏、状态栏仍然可用，
 *                    只在角落提示"图层渲染中断"，可就地重挂载，不必刷新整页。
 */

import { Component, type ErrorInfo, type ReactNode } from "react";
import { fill, textOf } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_COMMON } from "../../i18n/catalogs/p6aCommon";

interface Props {
  children: ReactNode;
  variant?: "app" | "layers";
  /** 故障标签，用于区分是哪一块崩了 */
  label?: string;
}

interface State {
  error: Error | null;
  /** 重挂载计数：变化时通过 key 强制重建子树 */
  attempt: number;
}

const MONO = 'var(--font-mono, "Cascadia Code", Consolas, monospace)';

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, attempt: 0 };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // 保留完整堆栈供开发排查；边界本身不该再抛
    console.error(
      `[ErrorBoundary${this.props.label ? ":" + this.props.label : ""}]`,
      error,
      info.componentStack,
    );
  }

  private retry = () => {
    this.setState((s) => ({ error: null, attempt: s.attempt + 1 }));
  };

  render() {
    const { error, attempt } = this.state;
    const { children, variant = "app", label } = this.props;
    const tx = (id: string, v?: Record<string, string | number>) => {
      const s = textOf(currentLanguage(), P6A_COMMON[id], "p6aCommon", id);
      return v ? fill(s, v) : s;
    };

    if (!error) {
      // key 随重试递增 → 子树整体重建，而非复用可能已损坏的实例
      return <div key={attempt} style={{ display: "contents" }}>{children}</div>;
    }

    if (variant === "layers") {
      return (
        <div
          style={{
            position: "absolute", left: "50%", bottom: "calc(var(--status-h) + 16px)",
            transform: "translateX(-50%)", zIndex: 40,
            display: "flex", alignItems: "center", gap: 10,
            padding: "8px 12px", maxWidth: 560,
            background: "var(--bg-1)", backdropFilter: "blur(20px)",
            border: "1px solid var(--critical)", boxShadow: "var(--shadow)",
          }}
        >
          <span style={{ width: 6, height: 6, background: "var(--critical)", flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, color: "var(--text)", letterSpacing: "0.04em" }}>
              {tx("errorLayerTitle", { label: label ? ` · ${label}` : "" })}
            </div>
            <div
              style={{
                fontSize: 9, color: "var(--text-dim)", fontFamily: MONO, marginTop: 2,
                whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
              }}
            >
              {error.message}
            </div>
            <div style={{ fontSize: 9, color: "var(--text-muted)", marginTop: 3 }}>
              {tx("errorLayerNote")}
            </div>
            {/*
             * 此前只把堆栈打到 console，浏览器一关就丢失了排查线索（真实事故：
             * "n is not defined" 只有一行 message，无从判断是哪个组件）。就地可展开。
             */}
            {error.stack && (
              <details style={{ marginTop: 4 }}>
                <summary style={{ fontSize: 9, color: "var(--text-muted)", cursor: "pointer" }}>{tx("errorShowStack")}</summary>
                <pre style={{
                  fontSize: 9, fontFamily: MONO, color: "var(--text-dim)", margin: "4px 0 0",
                  maxHeight: 160, overflow: "auto", whiteSpace: "pre-wrap", wordBreak: "break-word",
                }}>{error.stack}</pre>
              </details>
            )}
          </div>
          <button
            onClick={this.retry}
            style={{
              flexShrink: 0, padding: "4px 10px", cursor: "pointer", fontSize: 10,
              border: "1px solid var(--border-strong)", background: "transparent",
              color: "var(--text-secondary)", fontFamily: MONO,
            }}
          >
            {tx("errorRetry")}
          </button>
        </div>
      );
    }

    return (
      <div
        style={{
          position: "fixed", inset: 0, zIndex: 9999,
          display: "flex", alignItems: "center", justifyContent: "center",
          background: "var(--bg, #0a0a0a)", padding: 24,
        }}
      >
        <div
          style={{
            maxWidth: 640, width: "100%",
            border: "1px solid var(--border-strong, #444)", background: "var(--surface, #141414)",
            padding: "20px 22px",
          }}
        >
          <div
            style={{
              display: "flex", alignItems: "center", gap: 8,
              paddingBottom: 10, marginBottom: 12,
              borderBottom: "1px solid var(--border, #2a2a2a)",
            }}
          >
            <span style={{ width: 7, height: 7, background: "var(--critical, #ff4444)" }} />
            <span
              style={{
                fontSize: 11, fontWeight: 700, letterSpacing: "0.12em",
                textTransform: "uppercase", color: "var(--text, #e8e8e8)", fontFamily: MONO,
              }}
            >
              {tx("errorSystemFailure")}
            </span>
          </div>

          <div style={{ fontSize: 12, color: "var(--text-secondary, #ccc)", lineHeight: 1.8, marginBottom: 14 }}>
            {tx("errorAppIntro")}
            <br />
            {tx("errorAppRestore")}
          </div>

          <pre
            style={{
              fontSize: 10, fontFamily: MONO, color: "var(--critical, #ff4444)",
              background: "var(--bg, #0a0a0a)", border: "1px solid var(--border, #2a2a2a)",
              padding: "8px 10px", margin: "0 0 16px",
              maxHeight: 160, overflow: "auto", whiteSpace: "pre-wrap", wordBreak: "break-word",
            }}
          >
            {error.name}: {error.message}
          </pre>

          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={this.retry}
              style={{
                padding: "7px 16px", cursor: "pointer", fontSize: 11, fontFamily: MONO,
                border: "1px solid var(--border-strong, #444)", background: "transparent",
                color: "var(--text-secondary, #ccc)",
              }}
            >
              {tx("errorRetry")}
            </button>
            <button
              onClick={() => window.location.reload()}
              style={{
                // 主操作用高对比中性色区分优先级，不借用"系统健康/数据实时"的绿色——
                // 那个颜色在这个崩溃页面上会传达错误的信号。
                padding: "7px 16px", cursor: "pointer", fontSize: 11, fontWeight: 700, fontFamily: MONO,
                border: "1px solid var(--text, #e8e8e8)", background: "var(--text, #e8e8e8)",
                color: "var(--bg, #0a0a0a)",
              }}
            >
              {tx("errorReload")}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
