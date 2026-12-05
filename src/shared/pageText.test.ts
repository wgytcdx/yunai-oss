import { describe, expect, it } from "vitest";
import { normalizeCollectedPageTexts } from "./pageText";

describe("normalizeCollectedPageTexts", () => {
  it("keeps frame order and removes duplicate lines", () => {
    expect(normalizeCollectedPageTexts(["第一段\n重复", "重复\n第二段"], 100)).toBe("第一段\n重复\n第二段");
  });

  it("respects the configured length limit", () => {
    expect(normalizeCollectedPageTexts(["12345", "67890"], 7)).toBe("12345\n6");
  });
});
