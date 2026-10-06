import { describe, it, expect, vi } from "vitest";
import { openContextMenu, closeContextMenu, subscribeContextMenu, type ContextMenuRequest } from "./contextMenuBus";

const req = (over: Partial<ContextMenuRequest> = {}): ContextMenuRequest =>
  ({ screenX: 10, screenY: 20, lon: 121.5, lat: 31.2, engine: "cesium", ...over });

describe("contextMenuBus：二维与三维共用同一个右键菜单", () => {
  it("订阅后收到打开请求与关闭通知；取消订阅后不再收到", () => {
    const onOpen = vi.fn(), onClose = vi.fn();
    const off = subscribeContextMenu(onOpen, onClose);
    openContextMenu(req());
    expect(onOpen).toHaveBeenCalledWith(req());
    closeContextMenu();
    expect(onClose).toHaveBeenCalledTimes(1);
    off();
    openContextMenu(req());
    closeContextMenu();
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("多个订阅者都收到；一个取消不影响另一个", () => {
    const a = vi.fn(), b = vi.fn();
    const offA = subscribeContextMenu(a, () => {});
    const offB = subscribeContextMenu(b, () => {});
    openContextMenu(req());
    offA();
    openContextMenu(req({ lon: 1 }));
    offB();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });
});
