import { describe, expect, it } from "vitest";
import {
  INTRANET_CATEGORIES,
  INTRANET_FEATURES,
  countIntranetFeatures,
  findIntranetFeature,
  listIntranetFeatures
} from "./featureCatalog";

describe("能力增强功能目录", () => {
  it("收录 19 个功能且顺序连续", () => {
    expect(INTRANET_FEATURES).toHaveLength(19);
    expect(INTRANET_FEATURES.map((feature) => feature.order)).toEqual(
      Array.from({ length: 19 }, (_, index) => index + 1)
    );
  });

  it("按五类分组且总计一致", () => {
    expect(INTRANET_CATEGORIES).toHaveLength(5);
    const sum = INTRANET_CATEGORIES.reduce((total, category) => total + countIntranetFeatures(category), 0);
    expect(sum).toBe(19);
    expect(countIntranetFeatures()).toBe(19);
  });

  it("每个功能都有唯一 id、图标与场景", () => {
    const ids = new Set(INTRANET_FEATURES.map((feature) => feature.id));
    expect(ids.size).toBe(19);
    for (const feature of INTRANET_FEATURES) {
      expect(feature.summary.trim()).not.toBe("");
      expect(feature.scene.trim()).not.toBe("");
      expect(feature.icon.trim()).not.toBe("");
      expect(feature.entry.startsWith("shared/intranet/")).toBe(true);
    }
  });

  it("支持按分类筛选与按 id 查找", () => {
    expect(listIntranetFeatures("诊断与运维")).toHaveLength(3);
    expect(findIntranetFeature("logRedact")?.title).toBe("请求日志脱敏增强");
    expect(findIntranetFeature("missing")).toBeUndefined();
  });
});
