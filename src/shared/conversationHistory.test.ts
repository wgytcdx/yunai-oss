import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  deriveConversationTitle,
  formatConversationTranscript,
  getConversation,
  importConversations,
  listAllConversations,
  saveConversation,
  searchConversations,
  updateConversationMeta,
  type ConversationRecord,
  type HistoryMessage
} from "./conversationHistory";

let sequence = 0;

function message(role: "user" | "assistant", content: string): HistoryMessage {
  return {
    id: `message-${++sequence}`,
    createdAt: Date.now(),
    role,
    content,
    action: "custom",
    triggerSource: "toolbar",
    status: "done",
    sourceText: ""
  };
}

function record(messages: HistoryMessage[], createdAt = Date.now()): ConversationRecord {
  return {
    id: `conversation-${++sequence}`,
    revision: 0,
    createdAt,
    updatedAt: createdAt,
    title: deriveConversationTitle(messages),
    baseConversationText: "",
    contextLabel: "全新对话",
    contextPrivacy: "不读取网页",
    messages
  };
}

describe("conversation history", () => {
  it("直接导出内存对话时清除回复回显的图片数据", () => {
    const image = "data:image/png;base64,iVBORw0KGgo=";
    const input = record([{ ...message("assistant", `分析正文 ${image}，请核对。`), imageName: "材料.png" }]);
    const transcript = formatConversationTranscript(input);
    expect(transcript).toContain("分析正文 [图片数据已省略]，请核对。");
    expect(transcript).toContain("图片：材料.png（原图未保存）");
    expect(transcript).not.toContain("iVBOR");
    expect(input.messages[0].content).toContain(image);
  });

  it("保存和导入时清除回复及错误里的图片数据，保留材料和版本字段", async () => {
    const image = "data:image/png;base64,iVBORw0KGgo=";
    const input = record([
      { ...message("assistant", `正常回复 ${image}`), sourceFiles: [{ id: "file", name: "材料.txt", content: "完整材料正文" }] },
      { ...message("assistant", `HTTP 400: invalid ${image}`), status: "error" }
    ]);
    input.baseConversationText = "材料上下文";
    const saved = await saveConversation(input, 0);
    const stored = await getConversation(saved.id);
    expect(stored).toMatchObject({
      revision: 1, baseConversationText: "材料上下文",
      messages: [
        { content: "正常回复 [图片数据已省略]", sourceFiles: input.messages[0].sourceFiles },
        { content: "HTTP 400: invalid [图片数据已省略]", status: "error" }
      ]
    });
    expect(JSON.stringify(stored)).not.toContain("iVBOR");
    expect(input.messages[0].content).toContain(image);
    const imported = { ...input, id: `import-image-${++sequence}`, revision: 3 };
    await importConversations([imported]);
    expect(await getConversation(imported.id)).toMatchObject({ revision: 3, messages: stored!.messages });
  });

  it("标题包含后段业务单号，导出保留停止原因", () => {
    const text = "采购背景说明".repeat(12) + " PO-2026-031";
    const entry = message("user", text);
    expect(deriveConversationTitle([entry])).toContain("PO-2026-031");
    const answer = { ...message("assistant", "部分结果"), status: "stopped" as const, stopReason: "取消未确认，请到 DSH 核对任务状态。" };
    expect(formatConversationTranscript(record([entry, answer]))).toContain(answer.stopReason);
  });

  it("保存与分叉保留扩展页历史标记", async () => {
    const input = { ...record([message("assistant", "侧栏回答")]), extensionOnly: true };
    const saved = await saveConversation(input, 0);
    const update = { ...input }; delete (update as Partial<ConversationRecord>).extensionOnly;
    await saveConversation(update, saved.revision);
    expect((await getConversation(input.id))?.extensionOnly).toBe(true);
    const fork = await saveConversation(update, 0);
    expect((await getConversation(fork.id))?.extensionOnly).toBe(true);
    expect((await searchConversations({ keyword: "侧栏回答" })).items.every(item => item.extensionOnly)).toBe(true);
  });

  it("保存并读取完整的多轮消息与上下文", async () => {
    const messages = [message("user", "第一轮问题"), message("assistant", "第一轮回答"), message("user", "第二轮问题"), message("assistant", "第二轮回答")];
    const input = record(messages);
    input.baseConversationText = "一段选区内容";
    input.messages[0].sourceFiles = [{ id: "file-1", name: "资料.pdf", content: "文件正文" }];
    const saved = await saveConversation(input, 0);

    expect(saved).toMatchObject({ id: input.id, revision: 1, forked: false });
    expect(await getConversation(input.id)).toMatchObject({
      baseConversationText: "一段选区内容",
      messages: [{ content: "第一轮问题", sourceFiles: [{ content: "文件正文" }] }, { content: "第一轮回答" }, { content: "第二轮问题" }, { content: "第二轮回答" }]
    });
  });

  it("按消息正文关键词和时间范围检索，并分页", async () => {
    const first = record([message("user", "预算如何计算"), message("assistant", "采用成本加成法")], 1000);
    const second = record([message("user", "另一个问题"), message("assistant", "预算结论见附录")], 2000);
    await saveConversation(first, 0);
    await saveConversation(second, 0);

    const page1 = await searchConversations({ keyword: "预算", sortBy: "createdAt", from: 1000, to: 2000, limit: 1 });
    expect(page1.items.map((item) => item.id)).toEqual([second.id]);
    expect(page1.items[0].snippet).toContain("预算结论");
    expect(page1.hasMore).toBe(true);
    const page2 = await searchConversations({ keyword: "预算", sortBy: "createdAt", from: 1000, to: 2000, offset: 1, limit: 1 });
    expect(page2.items.map((item) => item.id)).toEqual([first.id]);
    expect(page2.hasMore).toBe(false);
    expect((await searchConversations({ keyword: "预算", sortBy: "createdAt", from: 2000, to: 2000 })).items.map((item) => item.id)).toEqual([second.id]);
    expect((await searchConversations({ keyword: "成本 加成" })).items.some((item) => item.id === first.id)).toBe(true);
  });

  it("过期版本续聊自动分叉，保留原记录", async () => {
    const original = record([message("user", "并发问题")]);
    const initial = await saveConversation(original, 0);
    const updated = { ...original, messages: [...original.messages, message("assistant", "第一窗口的回答")] };
    await saveConversation(updated, initial.revision);
    const fork = await saveConversation({ ...original, messages: [...original.messages, message("assistant", "第二窗口的回答")] }, initial.revision);

    expect(fork.forked).toBe(true);
    expect(fork.id).not.toBe(original.id);
    expect((await getConversation(original.id))?.messages.at(-1)?.content).toBe("第一窗口的回答");
    expect(await getConversation(fork.id)).toMatchObject({ parentId: original.id, messages: [{ content: "并发问题" }, { content: "第二窗口的回答" }] });
  });

  it("收藏、改名、归档和恢复不被正在续聊的旧快照覆盖", async () => {
    const input = record([message("user", "项目进度")]);
    const saved = await saveConversation(input, 0);
    await updateConversationMeta(input.id, { type: "favorite", favorite: true });
    await updateConversationMeta(input.id, { type: "rename", title: "  周报讨论  " });
    await updateConversationMeta(input.id, { type: "archive" });

    expect((await searchConversations({ keyword: "项目进度" })).items.some((item) => item.id === input.id)).toBe(false);
    expect((await searchConversations({ archivedOnly: true, favoriteOnly: true })).items.find((item) => item.id === input.id)).toMatchObject({ title: "周报讨论", favorite: true });

    await saveConversation({ ...input, messages: [...input.messages, message("assistant", "已更新")] }, saved.revision);
    expect(await getConversation(input.id)).toMatchObject({ title: "周报讨论", favorite: true, archivedAt: expect.any(Number) });

    await updateConversationMeta(input.id, { type: "restore" });
    await saveConversation({ ...input, messages: [...input.messages, message("assistant", "新进度")] }, saved.revision + 1);
    expect((await getConversation(input.id))?.archivedAt).toBeUndefined();
    expect((await searchConversations({ favoriteOnly: true })).items.some((item) => item.id === input.id)).toBe(true);
  });

  it("导出全部对话并按合并/覆盖方式导入", async () => {
    const first = record([message("user", "配置迁移甲")]);
    const second = record([message("user", "配置迁移乙")]);
    await saveConversation(first, 0);
    await saveConversation(second, 0);

    const exported = await listAllConversations();
    expect(exported.some((item) => item.id === first.id)).toBe(true);
    expect(exported.some((item) => item.id === second.id)).toBe(true);

    const merged = await importConversations([{ ...first, title: "不应覆盖" }, record([message("user", "新增丙")])], "merge");
    expect(merged.imported).toBe(1);
    expect((await getConversation(first.id))?.title).not.toBe("不应覆盖");
  });

  it("完整对话转录包含每一轮消息和时间", () => {
    const input = record([message("user", "请解释接口"), message("assistant", "接口说明")]);
    const transcript = formatConversationTranscript(input);
    expect(transcript).toContain(`# ${input.title}`);
    expect(transcript).toContain("## 我 ·");
    expect(transcript).toContain("请解释接口");
    expect(transcript).toContain("## AI ·");
    expect(transcript).toContain("接口说明");
  });

  it("支持彻底删除单条历史对话并同步清理内存搜索索引", async () => {
    const target = record([message("user", "待删除敏感草稿 9981")]);
    await saveConversation(target, 0);
    expect((await searchConversations({ keyword: "9981" })).items.some((item) => item.id === target.id)).toBe(true);
    await updateConversationMeta(target.id, { type: "delete" });
    expect(await getConversation(target.id)).toBeNull();
    expect((await searchConversations({ keyword: "9981" })).items.some((item) => item.id === target.id)).toBe(false);
  });
});
