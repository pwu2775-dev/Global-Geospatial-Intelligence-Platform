/**
 * 切换/初始化 Cesium 底图时，需要从 viewer 里移除哪些旧图层（纯函数，便于测试）。
 *
 * 记录的"上一套底图栈"必须带上它所属的 viewer：viewer 在开发模式下会被重建（StrictMode），
 * 旧栈属于已销毁的旧 viewer，对新 viewer 毫无意义；新 viewer 创建时自带的初始底图层仍要移除。
 */

export interface BaseStackRecord<T> { owner: unknown; layers: T[] }

export function staleBaseLayers<T>(prev: BaseStackRecord<T> | null, owner: unknown, initialLayers: T[]): T[] {
  return prev && prev.owner === owner && prev.layers.length > 0 ? prev.layers : initialLayers;
}
