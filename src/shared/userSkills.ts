import { listBuiltInSkills, type BuiltInSkillDefinition } from "./skills";
import { desktopRequest, isDesktopPaired } from "./desktopBridge";

export const YUNAI_USER_SKILLS_KEY = "yunaiUserSkills";
export const MAX_USER_SKILL_COUNT = 100;
export const MAX_USER_SKILL_BYTES = 256 * 1024;
export const MAX_USER_SKILLS_TOTAL_BYTES = 5 * 1024 * 1024;

export interface StoredUserSkill extends BuiltInSkillDefinition {
  source: "user";
  code: string;
  filename: string;
  folderName: string;
  updatedAt: number;
  instructions?: string;
}

export interface UserSkillFormValue {
  id: string;
  name: string;
  description: string;
  aliases: string[];
  naturalLanguageTriggers: string[];
  world: "ISOLATED" | "MAIN";
  allowedMatches: string[];
  schedule?: BuiltInSkillDefinition["schedule"];
  instructions: string;
  browserCode: string;
}

export const KEEP_LOGIN_SKILL_TEMPLATE: UserSkillFormValue = {
  id: "keep-login-alive-copy",
  name: "会话保持（我的模板）",
  description: "周期性访问当前业务页面，用于参考如何编写可调度的浏览器 Skill。",
  aliases: ["保持会话", "保持登录"],
  naturalLanguageTriggers: ["帮我保持当前会话", "定时刷新当前登录态"],
  world: "ISOLATED",
  allowedMatches: ["https://*.example.com/*"],
  schedule: { defaultIntervalMinutes: 10, minIntervalMinutes: 1, maxIntervalMinutes: 720 },
  instructions: "# 会话保持\n\n用于演示一个完整的浏览器 Skill。请先把允许访问的网站范围改成你的业务域名，再保存并在对话中通过 @Skill名称 调用。",
  browserCode: `(async () => {
  const startedAt = Date.now();
  try {
    const url = new URL(window.location.href);
    const response = await fetch(url.href, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      redirect: "follow"
    });
    if (response.body) await response.body.cancel().catch(() => undefined);
    return {
      ok: response.ok,
      message: response.ok ? "会话保持请求成功。" : \`请求失败：HTTP \${response.status}\`,
      startedAt,
      finishedAt: Date.now()
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error), startedAt };
  }
})();`
};

export const POMODORO_REMINDER_SKILL_TEMPLATE: UserSkillFormValue = {
  id: "pomodoro-reminder",
  name: "番茄专注提醒",
  description: "输入专注时长后在当前页面计时，到点以顶部悬浮消息提醒休息。",
  aliases: ["番茄钟", "专注提醒"],
  naturalLanguageTriggers: ["开始一个番茄钟", "提醒我休息"],
  world: "ISOLATED",
  allowedMatches: ["<all_urls>"],
  instructions: "# 番茄专注提醒\n\n调用后输入本次专注分钟数。计时依赖当前页面，请保持页面打开；到点后会在页面顶部显示轻量消息卡片，不阻断当前操作。",
  browserCode: `(async () => {
  const input = window.prompt("请输入本次专注时长（分钟）", "25");
  if (input === null) {
    return { ok: false, message: "已取消番茄提醒。" };
  }

  const minutes = Number(input);
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 240) {
    return { ok: false, message: "请输入 1–240 之间的分钟数。" };
  }

  function showReminder() {
    document.querySelector('[data-yunai-pomodoro-notice="true"]')?.remove();

    const iconDataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAAAXNSR0IArs4c6QAAADhlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAAqACAAQAAAABAAAAYKADAAQAAAABAAAAYAAAAACK+310AAAEWElEQVR4Ae2XTWhUVwCFz0wycTT+JlETEBUhFWu7KYZiN20WVWi1btoKYjClIKib6kIqUhACuhC6qQsRhJYsAv1Z1FhQKqggUtD+aMFqbG2jDYkhP2omGZM48/rei/NKGCmceKCbcxcz8+68cwa+b96776aCcMDjfyOQLv3ytVtj+ObccOnwme9d3Y/Rfnrwmd95cmYEYgE//TaK3Ye7UboUCsUAkZAzlx/i0s8jeJQrxO1zsml80TmAT9v7ZvZrTpURSN3rGw+27v8De7Yuwba3atF58QE+6+jH4/Eili2twsMQfv/QJLY0L8Te7Utxf/AJdrb9hR2b69Cyqbas0BMcgdRovhD8ensMr748F8e/6kfHmSHsb63HxtcWoLIiFbdFt54jJ3uRD6WcPLQSw48K8efG5Vnu13x2OYFoEY7GjzdywfqWG8HNP/NTE+HroeM9QXSFRGNishi0fnInaDvREx/7RUMgWYTbvxvCextqsHrlv//qy7/k0DswGVvLVKZw4MMGfHv+QbImlOv0DEsgERAtxG+sm/ef+RdWZLGkJoPr4S3LQ0MgETA6VsSCuRXTWutrM/j6+2FET0WlMT88J5cvlg79/pwEEgH1dRl0945Pqzu6bxluhQtwaX/wpBCg5/4EGkIxHhoClaWa5qZ58b+9uWl+aSq+3XQcWYWKpxfG2XBfkJ2VxkuNs5Nz/OH5CCRXQOs7deG9PY+Dx/6e1jg73HxVZdL44XoObSd6w/3CYlSkpx5Pp53ogxkRSK6Aa11jmJgMcPFqDnvCXfG7by7CioZZ8UbswtURfHl2ENmqSMQoNr2+0BJmhLs8lIqeZqPpLR/9jl3vL0bTi9X4/NQAzl8ZQV/4CFo9J41X1lSj5e2aeGe8+/BdfPxBPdatrS5v8wxNIBFAJx2QEEjWAEmbS2gCFkAj0wYsQMuTbrMAGpk2YAFannSbBdDItAEL0PKk2yyARqYNWICWJ91mATQybcACtDzpNgugkWkDFqDlSbdZAI1MG7AALU+6zQJoZNqABWh50m0WQCPTBixAy5NuswAamTZgAVqedJsF0Mi0AQvQ8qTbLIBGpg1YgJYn3WYBNDJtwAK0POk2C6CRaQMWoOVJt1kAjUwbsAAtT7rNAmhk2oAFaHnSbRZAI9MGLEDLk26zABqZNmABWp50mwXQyLQBC9DypNssgEamDViAlifdZgE0Mm3AArQ86TYLoJFpAxag5Um3WQCNTBuwAC1Pus0CaGTagAVoedJtFkAj0wYsQMuTbrMAGpk2YAFannSbBdDItAEL0PKk2yyARqYNWICWJ91mATQybcACtDzpNgugkWkDFqDlSbdZAI1MG7AALU+6zQJoZNqABWh50m0WQCPTBixAy5NuswAamTZgAVqedJsF0Mi0AQvQ8qTbLIBGpg1YgJYn3WYBNDJtwAK0POk2C6CRaQMWoOVJt1kAjUwbsAAtT7rNAmhk2oAFaHnSbf8AE0FFxvbqiecAAAAASUVORK5CYII=";
    const iconSvgDataUrl = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='48' viewBox='0 0 24 24' fill='none' stroke='%233157d5' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='13' r='8'/%3E%3Cpath d='M12 9v4l2 2'/%3E%3Cpath d='M5 3 2 6'/%3E%3Cpath d='m22 6-3-3'/%3E%3Cpath d='M6.38 18.7 4 21'/%3E%3Cpath d='M17.64 18.67 20 21'/%3E%3C/svg%3E";
    const iconUrl =
      typeof chrome !== "undefined" && chrome.runtime?.getURL
        ? chrome.runtime.getURL("icons/alarm-clock.svg")
        : iconSvgDataUrl;
    const host = document.createElement("div");
    host.dataset.yunaiPomodoroNotice = "true";
    Object.assign(host.style, {
      all: "initial",
      position: "fixed",
      top: "18px",
      left: "0",
      right: "0",
      zIndex: "2147483647",
      display: "flex",
      justifyContent: "center",
      padding: "0 16px",
      pointerEvents: "none"
    });

    const shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = \`
      <style>
        * { box-sizing: border-box; }
        .notice {
          width: min(430px, calc(100vw - 32px));
          display: grid;
          grid-template-columns: 46px minmax(0, 1fr) auto;
          align-items: center;
          gap: 12px;
          border: 1px solid rgba(76, 99, 146, 0.18);
          border-radius: 18px;
          background: rgba(255, 255, 255, 0.96);
          box-shadow: 0 18px 48px rgba(23, 35, 61, 0.18), 0 4px 12px rgba(23, 35, 61, 0.08);
          color: #182230;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
          padding: 13px 14px;
          opacity: 0;
          pointer-events: auto;
          transform: translateY(-18px) scale(0.98);
          transition: opacity 220ms ease, transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
          -webkit-backdrop-filter: blur(16px);
          backdrop-filter: blur(16px);
        }
        .notice.is-visible { opacity: 1; transform: translateY(0) scale(1); }
        .notice.is-leaving { opacity: 0; transform: translateY(-12px) scale(0.98); }
        .icon {
          width: 46px;
          height: 46px;
          border-radius: 14px;
          background: #edf3ff;
          object-fit: contain;
          padding: 9px;
        }
        .copy { min-width: 0; }
        .title {
          margin: 0;
          color: #3157d5;
          font-size: 12px;
          font-weight: 760;
          letter-spacing: 0.02em;
        }
        .message {
          margin: 4px 0 0;
          color: #202939;
          font-size: 14px;
          font-weight: 650;
          line-height: 1.45;
        }
        .meta {
          margin: 3px 0 0;
          color: #7a8493;
          font-size: 11px;
          line-height: 1.4;
        }
        button {
          min-height: 34px;
          border: 0;
          border-radius: 10px;
          background: #eef3ff;
          color: #3157d5;
          cursor: pointer;
          font: 700 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          padding: 0 12px;
        }
        button:hover { background: #e2eaff; }
        button:focus-visible { outline: 3px solid rgba(49, 87, 213, 0.2); outline-offset: 2px; }
        @media (max-width: 460px) {
          .notice { grid-template-columns: 42px minmax(0, 1fr); padding: 12px; }
          .icon { width: 42px; height: 42px; border-radius: 13px; padding: 8px; }
          button { grid-column: 2; justify-self: start; min-height: 30px; margin-top: 2px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .notice { transition: opacity 120ms ease; transform: none; }
          .notice.is-visible { transform: none; }
          .notice.is-leaving { transform: none; }
        }
      </style>
      <section class="notice" role="status" aria-live="polite" aria-label="番茄专注提醒">
        <img class="icon" src="\${iconUrl}" alt="" />
        <div class="copy">
          <p class="title">番茄专注提醒</p>
          <p class="message">专注 \${minutes} 分钟已完成，休息一下吧。</p>
          <p class="meta">轻提醒 · 不会中断当前页面操作</p>
        </div>
        <button type="button">知道了</button>
      </section>
    \`;

    document.documentElement.append(host);
    const notice = shadow.querySelector(".notice");
    const button = shadow.querySelector("button");
    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      notice?.classList.add("is-leaving");
      window.setTimeout(() => host.remove(), 260);
    };
    button?.addEventListener("click", dismiss);
    window.requestAnimationFrame(() => notice?.classList.add("is-visible"));
    window.setTimeout(dismiss, 12000);
  }

  const endsAt = Date.now() + minutes * 60 * 1000;
  window.setTimeout(showReminder, minutes * 60 * 1000);

  return {
    ok: true,
    message: \`番茄提醒已启动：\${minutes} 分钟后在页面顶部提醒。请保持当前页面打开。\`,
    endsAt
  };
})();`
};

export const BATCH_BRANCH_SKILL_TEMPLATE: UserSkillFormValue = {
  id: "batch-create-branches",
  name: "批量创建分支",
  description: "按配置遍历多个内网仓库和多个分支，通过用户填写的同源 fetch 批量创建。",
  aliases: ["批量建分支", "创建多个分支"],
  naturalLanguageTriggers: ["批量创建开发分支", "给多个仓库创建分支"],
  world: "ISOLATED",
  allowedMatches: ["https://git.example.com/*"],
  instructions: "# 批量创建分支\n\n请先把允许访问的网站改成你的内网 Git 域名，并在 browser.js 中填写仓库、来源分支、目标分支及 fetch 请求。模板不保存账号或令牌，默认复用当前页面登录态。建议先用一个测试仓库验证接口字段。",
  browserCode: `(async () => {
  const plans = [
    {
      repository: "team/repository-a",
      sourceBranch: "main",
      branches: ["feature/example-a", "feature/example-b"]
    },
    {
      repository: "team/repository-b",
      sourceBranch: "develop",
      branches: ["release/example"]
    }
  ];

  async function createBranch(plan, branch) {
    // 按你的内网 Git 平台修改下面的路径、请求头和请求体字段。
    // 保持相对路径即可复用当前站点登录态，无需在 Skill 中保存鉴权信息。
    return fetch("/api/replace-with-your-create-branch-endpoint", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        repository: plan.repository,
        branch,
        sourceBranch: plan.sourceBranch
      })
    });
  }

  const results = [];
  for (const plan of plans) {
    for (const branch of plan.branches) {
      try {
        const response = await createBranch(plan, branch);
        results.push({ repository: plan.repository, branch, ok: response.ok, status: response.status });
      } catch (error) {
        results.push({
          repository: plan.repository,
          branch,
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }

  const succeeded = results.filter((item) => item.ok).length;
  return {
    ok: succeeded === results.length,
    message: \`批量创建完成：成功 \${succeeded}/\${results.length}。\`,
    results
  };
})();`
};

export function buildUserSkillSource(value: UserSkillFormValue): string {
  const manifest: BuiltInSkillDefinition = {
    id: value.id.trim(),
    name: value.name.trim(),
    description: value.description.trim(),
    aliases: value.aliases,
    naturalLanguageTriggers: value.naturalLanguageTriggers,
    runtime: "browser",
    entry: "browser.js",
    world: value.world,
    allowedMatches: value.allowedMatches,
    requiresConfirmation: true,
    ...(value.schedule ? { schedule: value.schedule } : {})
  };
  return `/* @yunai-skill\n${JSON.stringify(manifest, null, 2)}\n*/\n${value.browserCode.trim()}\n`;
}

export function stripUserSkillHeader(code: string): string {
  return code.replace(/^\s*\/\*\s*@yunai-skill\s*[\s\S]*?\*\/\s*/u, "").trim();
}

export function parseUserSkillSource(
  code: string,
  filename: string,
  folderName: string,
  updatedAt = Date.now()
): StoredUserSkill {
  if (new TextEncoder().encode(code).byteLength > MAX_USER_SKILL_BYTES) {
    throw new Error(`${filename} 超过单个 Skill 256KB 限制。`);
  }
  const match = code.match(/^\s*\/\*\s*@yunai-skill\s*([\s\S]*?)\*\//u);
  if (!match) throw new Error(`${filename} 缺少文件头 /* @yunai-skill { ... } */`);
  const raw = JSON.parse(match[1]) as Partial<BuiltInSkillDefinition>;
  const required = ["id", "name", "description", "runtime", "world"] as const;
  for (const key of required) {
    if (typeof raw[key] !== "string" || !raw[key]?.trim()) throw new Error(`${filename} 缺少字段 ${key}`);
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(raw.id!)) throw new Error(`${filename} 的 id 格式不正确。`);
  if (raw.runtime !== "browser") throw new Error(`${filename} 当前只支持 runtime=browser。`);
  if (raw.world !== "ISOLATED" && raw.world !== "MAIN") throw new Error(`${filename} 的 world 不正确。`);
  const aliases = stringArray(raw.aliases, filename, "aliases");
  const naturalLanguageTriggers = stringArray(raw.naturalLanguageTriggers, filename, "naturalLanguageTriggers");
  const allowedMatches = stringArray(raw.allowedMatches, filename, "allowedMatches");
  if (!allowedMatches.length) throw new Error(`${filename} 至少需要一个 allowedMatches。`);
  if (typeof raw.requiresConfirmation !== "boolean") throw new Error(`${filename} 缺少 requiresConfirmation。`);
  const schedule = raw.schedule
    ? {
        defaultIntervalMinutes: positive(raw.schedule.defaultIntervalMinutes, filename, "defaultIntervalMinutes"),
        minIntervalMinutes: positive(raw.schedule.minIntervalMinutes, filename, "minIntervalMinutes"),
        maxIntervalMinutes: positive(raw.schedule.maxIntervalMinutes, filename, "maxIntervalMinutes")
      }
    : undefined;
  if (schedule && (schedule.minIntervalMinutes > schedule.defaultIntervalMinutes || schedule.defaultIntervalMinutes > schedule.maxIntervalMinutes)) {
    throw new Error(`${filename} 的调度区间顺序无效`);
  }
  return {
    id: raw.id!,
    name: raw.name!,
    description: raw.description!,
    aliases,
    naturalLanguageTriggers,
    runtime: "browser",
    entry: "",
    world: raw.world!,
    allowedMatches,
    // User-provided code is always confirmation-gated, regardless of its header.
    requiresConfirmation: true,
    schedule,
    source: "user",
    code,
    filename,
    folderName,
    updatedAt
  };
}

export async function loadStoredUserSkills(): Promise<StoredUserSkill[]> {
  const sanitize = (items: unknown): StoredUserSkill[] => {
    if (!Array.isArray(items)) return [];
    const builtInIds = new Set(listBuiltInSkills().map((item) => item.id));
    return items
      .filter((item): item is StoredUserSkill =>
        Boolean(item && typeof item === "object" && typeof (item as StoredUserSkill).id === "string" && typeof (item as StoredUserSkill).code === "string")
      )
      .filter((item) => !builtInIds.has(item.id))
      .map((item) => ({ ...item, source: "user", requiresConfirmation: true }));
  };
  if (typeof chrome !== "undefined" && chrome.storage?.local && await isDesktopPaired()) {
    try { return sanitize(await desktopRequest<StoredUserSkill[]>("getUserSkills")); }
    catch { /* Fall back to the last local copy while desktop is unavailable. */ }
  }
  if (typeof chrome === "undefined" || !chrome.storage?.local) {
    if (typeof window === "undefined") return [];
    const fallback = window.localStorage.getItem(YUNAI_USER_SKILLS_KEY);
    try { return fallback ? sanitize(JSON.parse(fallback)) : []; }
    catch { return []; }
  }
  const stored = await chrome.storage.local.get(YUNAI_USER_SKILLS_KEY);
  return sanitize(stored[YUNAI_USER_SKILLS_KEY]);
}

export async function saveStoredUserSkills(skills: StoredUserSkill[]): Promise<void> {
  if (skills.length > MAX_USER_SKILL_COUNT) throw new Error(`用户 Skill 最多 ${MAX_USER_SKILL_COUNT} 个。`);
  const bytes = new TextEncoder().encode(JSON.stringify(skills)).byteLength;
  if (bytes > MAX_USER_SKILLS_TOTAL_BYTES) throw new Error("用户 Skill 总大小超过 5MB。");
  const ids = new Set<string>();
  for (const skill of skills) {
    if (ids.has(skill.id)) throw new Error(`Skill id 重复：${skill.id}`);
    ids.add(skill.id);
  }
  if (typeof chrome !== "undefined" && chrome.storage?.local && await isDesktopPaired()) {
    await desktopRequest("saveUserSkills", { skills });
  }
  if (typeof chrome === "undefined" || !chrome.storage?.local) {
    if (typeof window === "undefined") throw new Error("当前环境不支持保存用户 Skill。");
    window.localStorage.setItem(YUNAI_USER_SKILLS_KEY, JSON.stringify(skills));
    return;
  }
  await chrome.storage.local.set({ [YUNAI_USER_SKILLS_KEY]: skills });
}

function stringArray(value: unknown, filename: string, field: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${filename} 的 ${field} 必须是字符串数组。`);
  }
  return value as string[];
}

function positive(value: unknown, filename: string, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`${filename} 的 schedule.${field} 必须是正数。`);
  }
  return value;
}
