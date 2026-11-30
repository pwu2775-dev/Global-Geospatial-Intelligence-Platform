// 应用主体（原 main.tsx）：由 main.tsx 在桌面版设置恢复完成后动态导入。
import ReactDOM from "react-dom/client";
import App from "./App";
import { installSoundUnlock } from "./utils/sound";
import ErrorBoundary from "./components/common/ErrorBoundary";
import { I18nProvider } from "./i18n";
import { applySolarShareLink } from "./utils/solarShare";
// 中文 UI 字体：本地打包的 Noto Sans SC（可变字体，按 unicode-range 分片、用到才加载）。
// 系统自带的微软雅黑（含 UI 版）在 12–15px 的粗体下有 GDI 式点阵 hinting，笔画被吸附到像素格，看起来方正、有锯齿。
import "@fontsource-variable/noto-sans-sc";
// 外观设置里的「衬线」字体：只有选了才会下载对应分片
import "@fontsource-variable/noto-serif-sc";
// 日文 UI 字体：本地打包的 Noto Sans JP（仅日文界面需用到日文字形，按 unicode-range 分片、切片才加载；
// 不加它，日文的汉字会回退到简体字形或系统默认，造成「字」写法和简体混排）。
import "@fontsource-variable/noto-sans-jp";
import "./styles/index.css";
import "./styles/uiStyles.css";

// 分享链接带 engine=solar-system 时，启动时直接进入太阳系工作区（view 与 engine 都不持久化）。
applySolarShareLink();

// 根级兜底：任何未被下层边界拦住的渲染异常都在此收敛为故障卡片，
// 而不是整页白屏（此前无任何边界，一个图层组件抛错即卸载整棵树）。
// 提示音需要用户手势解锁音频；首次点击/按键时完成
installSoundUnlock();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <ErrorBoundary label="应用根">
    <I18nProvider>
      <App />
    </I18nProvider>
  </ErrorBoundary>,
);
