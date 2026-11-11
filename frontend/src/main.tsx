import ReactDOM from "react-dom/client";
import App from "./App";
import ErrorBoundary from "./components/common/ErrorBoundary";
import { applySolarShareLink } from "./utils/solarShare";
import "./styles/index.css";

// 分享链接带 engine=solar-system 时，启动时直接进入太阳系工作区（view 与 engine 都不持久化）。
applySolarShareLink();

// 根级兜底：任何未被下层边界拦住的渲染异常都在此收敛为故障卡片，
// 而不是整页白屏（此前无任何边界，一个图层组件抛错即卸载整棵树）。
ReactDOM.createRoot(document.getElementById("root")!).render(
  <ErrorBoundary label="应用根">
    <App />
  </ErrorBoundary>,
);
