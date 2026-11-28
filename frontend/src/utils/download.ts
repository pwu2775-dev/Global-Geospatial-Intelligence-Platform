/**
 * 统一的浏览器下载出口：Blob → 隐藏 <a download> → 点击 → 延迟 revoke。
 *
 * revoke 不能在 click() 之后**同步**做：Chrome 已经把 URL 引用交给下载器没问题，
 * 但 Firefox 对惰性解析的 blob URL 同步 revoke 可能直接下载失败。这里统一延迟
 * 释放，免去每个调用点自己拼 createObjectURL / a.download / click / revoke 四件套
 * （此前 10+ 处各自实现，revoke 时序还不一致）。
 *
 * 注意适用边界：只收"本次创建、下载即完事"的一次性 URL。URL 交给 store 长期持有、
 * 用户可反复点击的（regionExportStore.revokeJobUrls 一族）不适用——提前 revoke 会
 * 把 store 还要用的 URL 弄坏。
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
