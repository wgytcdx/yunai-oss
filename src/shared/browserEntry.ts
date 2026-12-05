import type { AssistantContextFile, SelectionAction } from "./types";

export const SIDE_PANEL_ACTIONS: Array<{ id: SelectionAction; label: string }> = [
  { id: "summarize", label: "总结" },
  { id: "explain", label: "解释" },
  { id: "translate", label: "翻译" }
];

export interface SidePanelDraft {
  id: string;
  action: SelectionAction;
  text: string;
  title: string;
  url: string;
  truncated: boolean;
  conversationId?: string;
  question?: string;
  contextFiles?: AssistantContextFile[];
  autoSubmit?: boolean;
  fromPopup?: boolean;
}

export interface SidePanelHistoryRequestMessage {
  type: "yunai:queueSidePanelHistory";
  windowId: number;
  conversationId: string;
}

export interface SidePanelDraftRequestMessage {
  type: "yunai:queueSidePanelDraft";
  windowId: number;
  question?: string;
  contextFiles?: AssistantContextFile[];
  action?: SelectionAction;
  autoSubmit?: boolean;
}

export const sidePanelDraftKey = (windowId: number): string => `yunai:sidePanelDraft:${windowId}`;
