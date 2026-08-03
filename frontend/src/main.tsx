import ReactDOM from "react-dom/client";
import App from "./App";
import ErrorBoundary from "./components/common/ErrorBoundary";
import "./styles/index.css";

// 根级兜底：任何未被下层边界拦住的渲染异常都在此收敛为故障卡片，
// 而不是整页白屏（此前无任何边界，一个图层组件抛错即卸载整棵树）。
ReactDOM.createRoot(document.getElementById("root")!).render(
  <ErrorBoundary label="应用根">
    <App />
  </ErrorBoundary>,
);
