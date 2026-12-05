// 内网增强功能的可视化演示：在「网页工具 → 内网增强」中直接运行真实纯函数。
// 每个演示都使用与生产同一份实现，输入输出均为纯文本。
import { buildPageDigest, renderPageDigest } from "./pageDigest";
import { boostPageText } from "./pageTextBoost";
import { extractQuotes, summarizeQuotes } from "./pageQuotes";
import { normalizeSelection } from "./selectionNormalize";
import { cleanAssistantReply } from "./replyCleaner";
import { deriveIntranetTitle } from "./conversationTitle";
import { exportConversationMarkdown } from "./conversationExport";
import { filterConversations } from "./conversationFilter";
import { rankRecentTasks } from "./recentTasksPin";
import { exportSettingsBackup } from "./settingsBackup";
import { resolveSitePreference } from "./siteActionPrefs";
import { normalizeShortcut, validateShortcuts } from "./shortcutAudit";
import { completeStep, emptyOnboarding, onboardingProgress } from "./onboarding";
import { buildIntranetDiagnostics } from "./diagnosticsPlus";
import { redactLogText } from "./logRedact";
import { checkIndexHealth } from "./indexHealth";
import { evaluateBudget, truncateKeepEnds } from "./tokenBudget";
import { backoffDelay, describeRetry, normalizeRequestPolicy, shouldRetry } from "./requestPolicy";
import { renderPromptTemplate } from "./promptTemplate";

export interface FeatureDemo {
  inputLabel: string;
  inputPlaceholder: string;
  sampleInput: string;
  paramLabel?: string;
  paramPlaceholder?: string;
  sampleParam?: string;
  run: (input: string, param: string) => string;
}

function parseJson<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("输入内容不是合法 JSON。");
  }
}

export const FEATURE_DEMOS: Record<string, FeatureDemo> = {
  promptTemplate: {
    inputLabel: "提示词模板",
    inputPlaceholder: "支持 {{title}}、{{domain}}、{{date}}、{{action}}、{{source}}",
    sampleInput: "请总结《{{title}}》的关键结论，来源 {{domain}}，日期 {{date}}。",
    paramLabel: "页面标题",
    paramPlaceholder: "采购申请单",
    sampleParam: "采购申请单",
    run: (input, param) =>
      renderPromptTemplate(input, {
        title: param,
        domain: "oa.intranet.local",
        date: Date.now(),
        action: "summarize",
        source: "OA 待办"
      })
  },
  requestPolicy: {
    inputLabel: "策略 JSON",
    inputPlaceholder: '{"timeoutMs":60000,"maxRetries":2,"baseDelayMs":800}',
    sampleInput: '{"timeoutMs":45000,"maxRetries":3,"baseDelayMs":1000}',
    run: (input) => {
      const policy = normalizeRequestPolicy(parseJson<Record<string, number>>(input));
      return [
        describeRetry(policy),
        `可用重试码：${policy.retryOn.join("、")}`,
        `第 1 次重试等待：${backoffDelay(policy, 1)}ms`,
        `遇到 503 是否重试：${shouldRetry(policy, 0, 503) ? "是" : "否"}`,
        `遇到 404 是否重试：${shouldRetry(policy, 0, 404) ? "是" : "否"}`
      ].join("\n");
    }
  },
  tokenBudget: {
    inputLabel: "待检查正文",
    inputPlaceholder: "粘贴长文档片段…",
    sampleInput: "制度文件正文。".repeat(300),
    paramLabel: "预算 tokens",
    paramPlaceholder: "500",
    sampleParam: "500",
    run: (input, param) => {
      const budget = Math.max(1, Number(param) || 500);
      const result = evaluateBudget(input, budget);
      if (!result.overBudget) return result.suggestion;
      return `${result.suggestion}\n\n${truncateKeepEnds(input, result.keepHead, result.keepTail)}`;
    }
  },
  replyCleaner: {
    inputLabel: "模型原始回复",
    inputPlaceholder: "粘贴包含思考残留或多余空行的回复…",
    sampleInput: "已完成思考（用时 3 秒）\n\n• 审批通过\n\n\n\n• 下次评审前补充材料",
    run: (input) => cleanAssistantReply(input)
  },
  conversationTitle: {
    inputLabel: "首轮内容",
    inputPlaceholder: "例如：请审阅 PO-2026-031 采购申请",
    sampleInput: "请审阅 PO-2026-031 采购申请的审批意见与风险点",
    paramLabel: "动作（explain/summarize/translate/expand/condense/custom）",
    paramPlaceholder: "summarize",
    sampleParam: "summarize",
    run: (input, param) => {
      const action = (["explain", "summarize", "translate", "expand", "condense", "custom"].includes(param)
        ? param
        : "summarize") as "explain" | "summarize" | "translate" | "expand" | "condense" | "custom";
      return deriveIntranetTitle({ action, text: input });
    }
  },
  conversationExport: {
    inputLabel: "对话行（角色: 内容）",
    inputPlaceholder: "user: 请总结\nassistant: 结论：同意",
    sampleInput: "user: 请总结这条审批\nassistant: 结论：同意，需补充预算说明\nuser: 再补充风险",
    paramLabel: "导出标题",
    paramPlaceholder: "采购审批复盘",
    sampleParam: "采购审批复盘",
    run: (input, param) => {
      const messages = input
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, index) => {
          const match = line.match(/^(user|assistant)\s*[:：]\s*(.*)$/u);
          const role: "user" | "assistant" = match?.[1] === "user" ? "user" : "assistant";
          return { role, content: match?.[2] ?? line, createdAt: Date.now() + index };
        });
      return exportConversationMarkdown(messages, { title: param, withTimestamps: true, withSources: true });
    }
  },
  recentTasksPin: {
    inputLabel: "任务 JSON 数组",
    inputPlaceholder: '[{"id":"a","action":"summarize","title":"总结A","sourceText":"x","createdAt":1,"pinned":false}]',
    sampleInput:
      '[{"id":"a","action":"summarize","title":"总结A","sourceText":"x","createdAt":100,"pinned":false},{"id":"b","action":"translate","title":"翻译B","sourceText":"y","createdAt":300,"pinned":false},{"id":"c","action":"explain","title":"解释C","sourceText":"z","createdAt":200,"pinned":true}]',
    run: (input) => {
      const tasks = parseJson<Array<Record<string, unknown>>>(input);
      const ranked = rankRecentTasks(
        tasks.map((task) => ({
          id: String(task.id ?? ""),
          action: (task.action ?? "custom") as "explain" | "summarize" | "translate" | "expand" | "condense" | "custom",
          title: String(task.title ?? ""),
          sourceText: String(task.sourceText ?? ""),
          createdAt: Number(task.createdAt ?? 0),
          pinned: Boolean(task.pinned)
        }))
      );
      return ranked.map((task, index) => `${index + 1}. ${task.pinned ? "📌 " : ""}${task.title}（${task.action}）`).join("\n");
    }
  },
  conversationFilter: {
    inputLabel: "对话 JSON 数组",
    inputPlaceholder: '[{"id":"1","title":"A","action":"summarize","hasFiles":true,"charCount":800}]',
    sampleInput:
      '[{"id":"1","title":"A","action":"summarize","hasFiles":true,"charCount":800},{"id":"2","title":"B","action":"translate","hasFiles":false,"charCount":200},{"id":"3","title":"C","action":"summarize","hasFiles":false,"charCount":5000}]',
    paramLabel: "过滤条件 JSON",
    paramPlaceholder: '{"actions":["summarize"],"minChars":400}',
    sampleParam: '{"actions":["summarize"],"minChars":400}',
    run: (input, param) => {
      const items = parseJson<Array<Record<string, unknown>>>(input);
      const filter = parseJson<Record<string, unknown>>(param || "{}");
      const result = filterConversations(
        items.map((item) => ({
          id: String(item.id ?? ""),
          title: String(item.title ?? ""),
          action: item.action as "explain" | "summarize" | "translate" | "expand" | "condense" | "custom" | undefined,
          hasFiles: Boolean(item.hasFiles),
          charCount: Number(item.charCount ?? 0)
        })),
        {
          actions: filter.actions as Array<"explain" | "summarize" | "translate" | "expand" | "condense" | "custom"> | undefined,
          hasFiles: filter.hasFiles as boolean | undefined,
          minChars: filter.minChars as number | undefined,
          maxChars: filter.maxChars as number | undefined
        }
      );
      return result.length ? result.map((item) => `${item.title}（${item.action}）`).join("\n") : "没有符合条件的对话。";
    }
  },
  settingsBackup: {
    inputLabel: "设置 JSON",
    inputPlaceholder: '{"internalService":{"serviceUrl":"http://..."}}',
    sampleInput: '{"serviceMode":"internal","externalService":{"profiles":{"openai":{"apiKey":"sk-secret","model":"gpt"}}}}',
    run: (input) => exportSettingsBackup(parseJson<Record<string, unknown>>(input))
  },
  siteActionPrefs: {
    inputLabel: "站点偏好 JSON",
    inputPlaceholder: '[{"hostname":"oa.example.com","defaultAction":"summarize"}]',
    sampleInput:
      '[{"hostname":"oa.example.com","defaultAction":"summarize"},{"hostname":"example.com","defaultAction":"explain"}]',
    paramLabel: "访问域名",
    paramPlaceholder: "a.oa.example.com",
    sampleParam: "a.oa.example.com",
    run: (input, param) => {
      const prefs = parseJson<Array<{ hostname: string; defaultAction: "explain" | "summarize" | "translate" | "expand" | "condense" | "custom" }>>(input);
      const matched = resolveSitePreference(prefs, param);
      return matched ? `命中站点：${matched.hostname}\n默认动作：${matched.defaultAction}` : "未命中任何站点偏好，使用全局默认动作。";
    }
  },
  shortcutAudit: {
    inputLabel: "快捷键（每行 名称=按键）",
    inputPlaceholder: "对话=Ctrl+K\n探索=Ctrl+K",
    sampleInput: "对话=Ctrl+K\n探索=Ctrl+K\n截图=Command+J",
    run: (input) =>
      validateShortcuts(
        input
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            const [label, ...rest] = line.split("=");
            return { command: label, label, keys: rest.join("=") };
          })
      )
        .map((issue) => `${issue.severity === "error" ? "✕" : "!"} ${issue.message}`)
        .join("\n") || `全部正常：${input.split("\n").filter(Boolean).map((line) => normalizeShortcut(line.split("=")[1] ?? "")).join("、")}`
  },
  onboarding: {
    inputLabel: "已完成的步骤（逗号分隔）",
    inputPlaceholder: "configure-service,pick-model",
    sampleInput: "configure-service,pick-model",
    run: (input) => {
      let state = emptyOnboarding();
      for (const id of input.split(/[,，\s]+/).filter(Boolean)) state = completeStep(state, id);
      const progress = onboardingProgress(state);
      return `已完成 ${progress.done}/${progress.total}（${progress.percent}%）\n是否继续展示引导：${progress.finished ? "否" : "是"}`;
    }
  },
  pageTextBoost: {
    inputLabel: "原始正文",
    inputPlaceholder: "粘贴含页码、打印时间或重复行的正文…",
    sampleInput: "采购申请说明\n采购申请说明\n打印时间：2026-11-03 10:00\n第 1 页 共 2 页\n结论：同意",
    run: (input) => boostPageText(input)
  },
  pageDigest: {
    inputLabel: "长正文",
    inputPlaceholder: "粘贴制度 / 规范正文…",
    sampleInput: "采购管理办法\n第一章 总则\n本办法适用于公司内部采购活动。\n第二章 审批\n金额超过五万元需分管领导审批。",
    paramLabel: "最大长度",
    paramPlaceholder: "600",
    sampleParam: "600",
    run: (input, param) => renderPageDigest(buildPageDigest(input, Math.max(80, Number(param) || 600)))
  },
  pageQuotes: {
    inputLabel: "含引用与代码的正文",
    inputPlaceholder: "> 引用内容\n```ts\ncode\n```",
    sampleInput: "规范说明\n> 本条款自发布之日起执行。\n> 由信息中心负责解释。\n```ts\nconst a = 1;\n```",
    run: (input) => {
      const quotes = extractQuotes(input);
      if (!quotes.length) return "没有发现引用或代码块。";
      return `${summarizeQuotes(quotes)}\n\n${quotes
        .map((quote, index) => `${index + 1}. [${quote.kind === "code" ? "代码" : "引用"}] ${quote.content}`)
        .join("\n\n")}`;
    }
  },
  selectionNormalize: {
    inputLabel: "原始选区文字",
    inputPlaceholder: "粘贴从 OA / WPS 复制的文字…",
    sampleInput: "这是一段被\n软换行截断的文字。\n•   第一项\n•   第二项",
    run: (input) => normalizeSelection(input)
  },
  diagnosticsPlus: {
    inputLabel: "诊断输入 JSON",
    inputPlaceholder: '{"serviceMode":"internal","serviceUrl":"http://...","hasApiKey":false,"excludedDomainCount":0}',
    sampleInput:
      '{"serviceMode":"internal","serviceUrl":"https://internal-ai.example.com/service_run_stream","hasApiKey":false,"excludedDomainCount":2,"storageBytes":47185920,"requiredPermissions":["storage","history"],"grantedPermissions":["storage"]}',
    run: (input) => {
      const payload = parseJson<Record<string, unknown>>(input);
      const items = buildIntranetDiagnostics({
        serviceMode: payload.serviceMode === "external" ? "external" : "internal",
        serviceUrl: String(payload.serviceUrl ?? ""),
        hasApiKey: Boolean(payload.hasApiKey),
        excludedDomainCount: Number(payload.excludedDomainCount ?? 0),
        storageBytes: payload.storageBytes as number | undefined,
        requiredPermissions: payload.requiredPermissions as string[] | undefined,
        grantedPermissions: payload.grantedPermissions as string[] | undefined
      });
      return items.map((item) => `${item.status === "error" ? "✕" : item.status === "warning" ? "!" : "✓"} ${item.label}：${String(item.value)}`).join("\n");
    }
  },
  logRedact: {
    inputLabel: "原始日志 / 请求信息",
    inputPlaceholder: "粘贴含 token、Authorization 或链接的日志…",
    sampleInput: "GET http://oa.intranet/api?token=abc&name=采购\nAuthorization: Bearer sk-123456\napi_key=secretvalue",
    run: (input) => redactLogText(input)
  },
  indexHealth: {
    inputLabel: "索引项 JSON 数组",
    inputPlaceholder: '[{"id":"1","title":"A","url":"file:///a.pdf","source":"localFile"}]',
    sampleInput:
      '[{"id":"1","title":"A","url":"file:///a/report.pdf","source":"localFile"},{"id":"2","title":"B","url":"file:///a/b.docx","source":"localFile"},{"id":"3","title":"C","url":"not-a-url","source":"localFile"}]',
    run: (input) => {
      const results = parseJson<Array<Record<string, unknown>>>(input);
      const report = checkIndexHealth(
        results.map((item) => ({
          id: String(item.id ?? ""),
          source: "localFile" as const,
          title: String(item.title ?? ""),
          url: String(item.url ?? ""),
          extension: item.extension as string | undefined
        }))
      );
      return [
        `索引 ${report.total} 项，类型：${Object.entries(report.byExtension).map(([ext, count]) => `${ext}×${count}`).join("、") || "无"}`,
        `地址异常：${report.staleCount} 条`,
        ...report.suggestions.map((suggestion) => `· ${suggestion}`)
      ].join("\n");
    }
  }
};
