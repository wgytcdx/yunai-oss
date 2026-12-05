import type { SelectionAction } from "./types";

const RECENT_TASKS_KEY = "yunaiRecentTasks";
const MAX_RECENT_TASKS = 8;
const MAX_SOURCE_TEXT_LENGTH = 6000;

export interface RecentTask {
  id: string;
  action: SelectionAction;
  title: string;
  sourceText: string;
  createdAt: number;
}

export async function readRecentTasks(): Promise<RecentTask[]> {
  const sessionStorage = typeof chrome !== "undefined" ? chrome.storage?.session : undefined;
  if (!sessionStorage) return [];
  const result = await sessionStorage
    .get(RECENT_TASKS_KEY)
    .catch((): Record<string, unknown> => ({}));
  const tasks = result[RECENT_TASKS_KEY];
  if (!Array.isArray(tasks)) return [];
  const actions = new Set<SelectionAction>(["explain", "summarize", "translate", "expand", "condense", "custom"]);
  return tasks.filter((item): item is RecentTask => Boolean(item && typeof item === "object" &&
    typeof item.id === "string" && actions.has(item.action) && typeof item.title === "string" &&
    typeof item.sourceText === "string" && Number.isFinite(item.createdAt)));
}

export async function addRecentTask(input: Omit<RecentTask, "id" | "createdAt">): Promise<void> {
  const sessionStorage = typeof chrome !== "undefined" ? chrome.storage?.session : undefined;
  if (!sessionStorage) return;
  const sourceText = input.sourceText.trim().slice(0, MAX_SOURCE_TEXT_LENGTH);
  if (!sourceText) return;

  const current = await readRecentTasks();
  const task: RecentTask = {
    ...input,
    sourceText,
    id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now()
  };
  const next = [task, ...current.filter((item) => item.sourceText !== sourceText || item.action !== input.action)].slice(
    0,
    MAX_RECENT_TASKS
  );
  await sessionStorage.set({ [RECENT_TASKS_KEY]: next });
}
