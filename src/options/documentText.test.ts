// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { extractDocumentText, truncateExtractedText } from "./documentText";

describe("document text limits", () => {
  it("limits plain text extraction to the index excerpt budget", async () => {
    const file = {
      size: 6000,
      text: async () => "x".repeat(6000)
    } as unknown as File;
    await expect(extractDocumentText(file, ".txt")).resolves.toHaveLength(5200);
  });

  it("limits text returned from unsupported extraction paths", () => {
    expect(truncateExtractedText("x".repeat(6000))).toHaveLength(5200);
  });
});
