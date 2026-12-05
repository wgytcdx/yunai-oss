import { afterEach, describe, expect, it, vi } from "vitest";
import { appendDebugLog, getDebugLogsPage, updateDebugLog } from "./debugLogs";
import { getSettings, mergeSettings } from "../shared/settings";

vi.mock("../shared/settings", async original => ({ ...await original<typeof import("../shared/settings")>(), getSettings: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());
describe("最近日志", () => {
  it("关闭通用回复记录时，DSH 最终正文完整保存在原请求内，其他通道不记录回复", async () => {
    const store: Record<string, unknown> = {};
    vi.stubGlobal("chrome", { storage: { local: { get: async () => store, set: async (value: object) => Object.assign(store, value) } } });
    vi.mocked(getSettings).mockResolvedValue(mergeSettings({ debugLog: { enabled: true, includeRequestBody: true, includeResponseText: false } }));
    const entry = { id: "dsh", type: "request", status: "start", createdAt: Date.now(), requestBody: { text: "问题" } } as const;
    await appendDebugLog(entry);
    const answer = "长回复".repeat(140000) + "最终结论";
    await updateDebugLog(entry.id, { status: "success", dshFinal: true, responseText: answer });
    await appendDebugLog({ ...entry, id: "external" });
    await updateDebugLog("external", { status: "success", responseText: "其他模型正文" });
    const { logs } = await getDebugLogsPage();
    expect(logs).toHaveLength(2);
    expect(logs[0].responseText).toBeUndefined();
    expect(logs[1]).toMatchObject({ requestBody: entry.requestBody, responseText: answer, dshFinal: true });
    vi.mocked(getSettings).mockResolvedValue(mergeSettings());
    await updateDebugLog("disabled", { dshFinal: true, responseText: answer });
    expect((await getDebugLogsPage()).total).toBe(2);
  });
});
