/**
 * 粒子层 spec 的 label 回归：曾经是「风场/波浪/海流」硬编码中文，唯一消费者
 * 是 ParticleFieldLayer 的 console.warn——为避免日后被图例复用时漏出中文，
 * 现在统一为英文（console 诊断文案不需要 i18n）。
 */

import { describe, expect, it } from "vitest";

import { SPEC as WIND } from "./WindCanvas";
import { SPEC as WAVE } from "./WaveCanvas";
import { SPEC as CURRENT } from "./OceanCurrentCanvas";

const HAS_CJK = /[\u4e00-\u9fff]/;

describe("粒子层 label 不再是硬编码中文", () => {
  it("三个 spec 的 label 都是英文", () => {
    for (const [name, spec] of [["wind", WIND], ["waves", WAVE], ["current", CURRENT]] as const) {
      expect(HAS_CJK.test(spec.label), `${name}.label = ${spec.label}`).toBe(false);
      expect(spec.label.length).toBeGreaterThan(0);
    }
    expect(WIND.label).toBe("wind field");
    expect(WAVE.label).toBe("waves");
    expect(CURRENT.label).toBe("ocean current");
  });
});
