export const DSH_BROWSER_TOOL = "yunai_read_page";
export const DSH_BROWSER_TEXT_LIMIT = 16000;
export const DSH_BROWSER_REQUEST_TTL = 120000;

export interface DshBrowserPage { id: number; title: string; url: string }
export interface DshBrowserPreview { title: string; url: string; text: string; truncated: boolean }
export interface DshBrowserReply {
  ok?: boolean;
  error?: string;
  pages?: DshBrowserPage[];
  preview?: DshBrowserPreview;
}
export interface DshBrowserRuntimeMessage {
  type: "yunai:dshBrowser";
  payload: { requestId: string; operation: "list" | "preview" | "allow" | "reject"; tabId?: number };
}
export interface DshReadPageRuntimeMessage {
  type: "yunai:dshReadPage";
  payload: { expectedUrl: string };
}

export function browserPageSource(rawUrl: string): string {
  const url = new URL(rawUrl);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("仅支持普通 HTTP/HTTPS 网页。");
  // 来源不携带可能包含凭据或业务参数的查询、片段和账号。
  return `${url.origin}${url.pathname}`;
}
