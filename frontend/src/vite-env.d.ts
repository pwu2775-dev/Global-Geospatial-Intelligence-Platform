/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL: string;
  readonly VITE_WS_URL: string;
  readonly VITE_MAPLIBRE_STYLE: string;
  /** "1" 时启用演示模式：读快照、不访问后端（见 src/demo/）。 */
  readonly VITE_DEMO?: string;
  /** "1" 时启用录制模式：不改行为，只记录发往后端的 GET（见 src/demo/recorder.ts）。 */
  readonly VITE_DEMO_RECORD?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
