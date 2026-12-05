import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { migrateDesktopData } from "./desktopMigration";
import { nativeDesktopRequest } from "../shared/desktopBridge";
import { getConversation, searchConversations, type ConversationRecord } from "../shared/conversationHistory";
import { mergeSettings } from "../shared/settings";
import { buildUserSkillSource, KEEP_LOGIN_SKILL_TEMPLATE, parseUserSkillSource, type StoredUserSkill } from "../shared/userSkills";

vi.mock("../shared/desktopBridge", async original => ({
  ...await original<typeof import("../shared/desktopBridge")>(), nativeDesktopRequest: vi.fn()
}));
vi.mock("../shared/conversationHistory", () => ({ getConversation: vi.fn(), searchConversations: vi.fn() }));

const localSettings = () => mergeSettings({ dshService: { token: "local-test-token" } });
const skill = (id: string) => parseUserSkillSource(buildUserSkillSource({ ...KEEP_LOGIN_SKILL_TEMPLATE, id }), "browser.js", id, 1);
let local: Record<string, unknown>;
let remoteSettings = mergeSettings();
let remoteSkills: StoredUserSkill[];
let set: ReturnType<typeof vi.fn>;
const record: ConversationRecord = { id: "test-conversation", revision: 1, createdAt: 1, updatedAt: 1, title: "测试", baseConversationText: "", contextLabel: "提问", contextPrivacy: "", messages: [
  { id: "message-1", createdAt: 1, role: "user", content: "测试内容", action: "custom", triggerSource: "toolbar", status: "done", sourceText: "" }
] };

async function respond(operation: string, payload?: unknown): Promise<unknown> {
  if (operation === "ping") return { connected: true, anyMigrationCompleted: false };
  if (operation === "getSettings") return remoteSettings;
  if (operation === "saveSettings") { remoteSettings = mergeSettings(payload as Parameters<typeof mergeSettings>[0]); return remoteSettings; }
  if (operation === "getUserSkills") return remoteSkills;
  if (operation === "saveUserSkills") { remoteSkills = (payload as { skills: StoredUserSkill[] }).skills; return { ok: true }; }
  if (operation === "importConversations") return { imported: 1, skipped: 0 };
  if (operation === "getConversation") return record;
  if (operation === "markMigrationComplete") return { ok: true };
  throw new Error(`Unexpected operation: ${operation}`);
}

beforeEach(() => {
  local = { yunaiSettings: localSettings(), yunaiUserSkills: [skill("local-skill")] };
  remoteSettings = mergeSettings(); remoteSkills = [skill("desktop-skill")];
  set = vi.fn(async () => undefined);
  vi.stubGlobal("chrome", { storage: { local: { get: vi.fn(async () => local), set } } });
  vi.mocked(nativeDesktopRequest).mockImplementation(respond as typeof nativeDesktopRequest);
  vi.mocked(searchConversations).mockResolvedValue({ items: [], hasMore: false });
  vi.mocked(getConversation).mockResolvedValue(record);
});
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("desktop migration verification", () => {
  it("retains existing desktop skills on first migration, verifies reads, and pairs only at the end", async () => {
    expect(await migrateDesktopData()).toEqual({ conversations: 0, skills: 1, alreadyMigrated: false });
    expect(remoteSkills.map(item => item.id)).toEqual(["desktop-skill", "local-skill"]);
    const saved = vi.mocked(nativeDesktopRequest).mock.calls.find(([type]) => type === "saveSettings")![1];
    expect(saved).not.toHaveProperty("dshService");
    expect(set).toHaveBeenCalledTimes(1);
    expect(set.mock.calls[0][0]).toMatchObject({ yunaiDesktopPaired: true, yunaiSettings: { dshService: { token: "local-test-token" } } });
    expect(local).toEqual({ yunaiSettings: localSettings(), yunaiUserSkills: [skill("local-skill")] });
  });

  it("does not accept same-count skills with different content", async () => {
    let writes = false;
    vi.mocked(nativeDesktopRequest).mockImplementation((async (type, payload) => {
      if (type === "saveUserSkills") writes = true;
      const result = await respond(type, payload);
      return type === "getUserSkills" && writes ? remoteSkills.map(item => ({ ...item, instructions: "changed" })) : result;
    }) as typeof nativeDesktopRequest);
    await expect(migrateDesktopData()).rejects.toThrow("Skill 迁移读回不一致");
    expect(set).not.toHaveBeenCalled();
    expect(vi.mocked(nativeDesktopRequest).mock.calls.some(([type]) => type === "markMigrationComplete")).toBe(false);
  });

  it("checks conversation contents, not only whether the ID exists", async () => {
    vi.mocked(searchConversations).mockResolvedValueOnce({ items: [{ id: record.id } as never], hasMore: false });
    vi.mocked(nativeDesktopRequest).mockImplementation((async (type, payload) => type === "getConversation"
      ? { ...record, messages: [{ ...record.messages[0], content: "different" }] } : respond(type, payload)) as typeof nativeDesktopRequest);
    await expect(migrateDesktopData()).rejects.toThrow("对话迁移读回不一致");
    expect(set).not.toHaveBeenCalled();
  });

  it("accepts an identical conversation and keeps the local history", async () => {
    vi.mocked(searchConversations).mockResolvedValueOnce({ items: [{ id: record.id } as never], hasMore: false });
    expect((await migrateDesktopData()).conversations).toBe(1);
    expect(set).toHaveBeenCalledTimes(1);
  });

  it("rejects unsupported DSH configuration before sending it to the desktop", async () => {
    local.yunaiSettings = mergeSettings({ serviceMode: "dsh" });
    await expect(migrateDesktopData()).rejects.toThrow("不支持 DSH");
    expect(nativeDesktopRequest).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it("copies data added while disconnected when reconnecting a previously migrated extension", async () => {
    vi.mocked(nativeDesktopRequest).mockImplementation((async (type, payload) => type === "ping"
      ? { connected: true, anyMigrationCompleted: true, migrationCompletedAt: 1 } : respond(type, payload)) as typeof nativeDesktopRequest);
    vi.mocked(searchConversations).mockResolvedValueOnce({ items: [{ id: record.id } as never], hasMore: false });
    expect(await migrateDesktopData()).toEqual({ conversations: 1, skills: 1, alreadyMigrated: true });
    expect(remoteSkills.some(item => item.id === "local-skill")).toBe(true);
    expect(vi.mocked(nativeDesktopRequest).mock.calls.some(([type]) => type === "saveSettings")).toBe(false);
  });

  it("prevents concurrent migration and releases the lock after failure", async () => {
    let rejectPing!: (error: Error) => void;
    vi.mocked(nativeDesktopRequest).mockImplementationOnce(() => new Promise((_, reject) => { rejectPing = reject; }));
    const first = migrateDesktopData();
    await Promise.resolve(); await Promise.resolve();
    await expect(migrateDesktopData()).rejects.toThrow("正在进行");
    rejectPing(new Error("offline"));
    await expect(first).rejects.toThrow("offline");
    expect((await migrateDesktopData()).alreadyMigrated).toBe(false);
  });
});
