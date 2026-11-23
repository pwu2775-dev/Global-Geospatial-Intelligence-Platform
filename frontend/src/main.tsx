import ReactDOM from "react-dom/client";
import App from "./App";
import ErrorBoundary from "./components/common/ErrorBoundary";
import { applySolarShareLink } from "./utils/solarShare";
// 中文 UI 字体：本地打包的 Noto Sans SC（可变字体，按 unicode-range 分片、用到才加载）。
// 系统自带的微软雅黑（含 UI 版）在 12–15px 的粗体下有 GDI 式点阵 hinting，笔画被吸附到像素格，看起来方正、有锯齿。
import "@fontsource-variable/noto-sans-sc";
// 外观设置里的「衬线」字体：只有选了才会下载对应分片
import "@fontsource-variable/noto-serif-sc";
import "./styles/index.css";
import "./styles/uiStyles.css";

// 分享链接带 engine=solar-system 时，启动时直接进入太阳系工作区（view 与 engine 都不持久化）。
applySolarShareLink();

// 根级兜底：任何未被下层边界拦住的渲染异常都在此收敛为故障卡片，
// 而不是整页白屏（此前无任何边界，一个图层组件抛错即卸载整棵树）。
ReactDOM.createRoot(document.getElementById("root")!).render(
  <ErrorBoundary label="应用根">
    <App />
  </ErrorBoundary>,
);
