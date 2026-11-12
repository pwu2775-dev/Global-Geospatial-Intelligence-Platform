import { Cartesian3 } from "cesium";

/** 新采样到达后，把「画面位置与新预测位置的差」在这段现实时间内渐渐抹平，避免位置突然跳一下。 */
const BLEND_MS = 400;
/** 最多沿速度外推 3 个采样间隔：轮询停滞时位置不会无限飞出去。 */
const MAX_EXTRAPOLATION = 3;

interface Entry { t0: number; p0: Cartesian3 | null; t1: number; p1: Cartesian3; corr: Cartesian3; corrStart: number; shown: Cartesian3 }

/**
 * 以「模拟时刻」而不是现实时间显示位置：后端每 ~0.9 秒给一个采样（带它对应的模拟时刻），
 * 采样间按最近两个采样的速度线性内插 / 外推到当前模拟时刻，每一帧都在动，而不是「动 450ms、停 450ms」的一卡一卡。
 * 同一帧内所有读取者（实体位置、相机跟随、标签）读到的是同一个模拟时刻，所以结果完全一致。
 * 暂停时模拟时刻不动，位置就停在最后一个采样上；显式跳时（clear）不把旧位置跨年代连线。
 */
export class SolarMotion {
  private entries = new Map<number, Entry>();
  /** 一帧开始时冻结的模拟时刻 / 现实时刻与按 id 缓存的结果：同一帧内所有读取者拿到同一份位置。 */
  private frameSim: number | null = null;
  private frameNow = 0;
  private frameCache = new Map<number, Cartesian3>();
  constructor(private simNow: () => number = () => Date.now(), private realNow: () => number = () => performance.now()) {}

  private base(entry: Entry, sim: number, out: Cartesian3): Cartesian3 {
    if (!entry.p0 || entry.t1 === entry.t0) return Cartesian3.clone(entry.p1, out);
    const span = entry.t1 - entry.t0;
    const k = Math.max(-MAX_EXTRAPOLATION, Math.min(MAX_EXTRAPOLATION, (sim - entry.t1) / span));
    return Cartesian3.add(entry.p1, Cartesian3.multiplyByScalar(Cartesian3.subtract(entry.p1, entry.p0, out), k, out), out);
  }

  /** position 为模拟时刻 simMs 的采样位置。 */
  update(id: number, position: Cartesian3, simMs = this.simNow(), now = this.realNow()) {
    const old = this.entries.get(id);
    if (old && old.t1 === simMs && Cartesian3.equals(old.p1, position)) return;
    if (!old) {
      this.entries.set(id, { t0: simMs, p0: null, t1: simMs, p1: Cartesian3.clone(position), corr: new Cartesian3(), corrStart: now, shown: new Cartesian3() });
      return;
    }
    const sim = this.simNow();
    const shown = Cartesian3.clone(this.position(id, sim, now)!);
    old.t0 = old.t1; old.p0 = old.p1;
    old.t1 = simMs; old.p1 = Cartesian3.clone(position);
    const predicted = this.base(old, sim, new Cartesian3());
    Cartesian3.subtract(shown, predicted, old.corr);
    old.corrStart = now;
    // 注意：不作废当前帧缓存——采样可能在帧中间（React effect）到达，帧内读取者必须看到同一份位置，下一帧 freeze() 才会采用新采样。
  }

  /**
   * 帧起点调用（Cesium clock.onTick）：冻结本帧的模拟时刻与混合用的现实时刻。
   * 之前 position() 每次调用都读一次现实时钟做平滑混合、还返回同一个被反复改写的对象——
   * 同一帧里实体、轨道线、近景球、相机跟随几处读到的位置相差几十到上百公里，
   * 贴近国际空间站（相机离它几百米）时就表现为标记、轨道线和模型一阵阵乱跳。
   */
  freeze(sim = this.simNow(), now = this.realNow()) { this.frameSim = sim; this.frameNow = now; this.frameCache.clear(); }

  position(id: number, sim?: number, now?: number): Cartesian3 | undefined {
    const framed = sim === undefined && now === undefined && this.frameSim !== null;
    if (framed) {
      const hit = this.frameCache.get(id);
      if (hit) return hit;
      const value = this.compute(id, this.frameSim!, this.frameNow);
      if (value) this.frameCache.set(id, value);
      return value;
    }
    return this.compute(id, sim ?? this.simNow(), now ?? this.realNow());
  }

  private compute(id: number, sim: number, now: number): Cartesian3 | undefined {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.base(entry, sim, entry.shown);
    const k = Math.max(0, Math.min(1, (now - entry.corrStart) / BLEND_MS));
    const w = 1 - k * k * (3 - 2 * k);
    if (w > 0) Cartesian3.add(entry.shown, Cartesian3.multiplyByScalar(entry.corr, w, new Cartesian3()), entry.shown);
    return Cartesian3.clone(entry.shown);
  }

  clear() { this.entries.clear(); this.frameCache.clear(); }
  remove(id: number) { this.entries.delete(id); this.frameCache.delete(id); }
}
