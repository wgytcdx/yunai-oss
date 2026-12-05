import { pageUrl, type PageTarget } from "./pageTools";
export const TRANSFER_KEY = "yunaiFieldTransferSession";
export const MAPPINGS_KEY = "yunaiFieldMappingsV1";
export interface FieldLocation { tabId: number; frameId: number; documentId?: string; page: string; target: PageTarget }
export interface FieldCard { id: string; label: string; value: string; source: FieldLocation; destination?: FieldLocation; before?: string }
export interface TransferPreview { id: string; destination: FieldLocation; rows: Array<{label:string;before:string;after:string}> }
export interface TransferState {
  cards: FieldCard[]; status: string;
  pending?: { id: string; tabId: number; kind: "source" | "destination"; cardId?: string; workbenchTabId?: number };
  preview?: TransferPreview; undo?: { id: string; destination: FieldLocation; beforeValues?: Array<string | undefined> };
}
export interface FieldMapping { id: string; name: string; rows: Array<{ label: string; source: PageTarget; destination: PageTarget }> }
export const emptyTransfer = (): TransferState => ({ cards: [], status: "先从来源页面选取字段" });
export function fieldText(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("来源值为空；不会用空值覆盖目标字段。");
  if (value.length > 4000) throw new Error("单个字段最多 4000 字。");
  return value;
}
export function validateFieldTarget(value: PageTarget): PageTarget {
  if (!value || typeof value.selector !== "string" || !value.selector || value.selector.length > 2000 || !/^[A-Z][A-Z0-9-]*$/.test(value.tag)) throw new Error("字段定位信息无效");
  return {selector:value.selector, tag:value.tag, label:String(value.label || "").slice(0,160), text:"", frameUrl:pageUrl(value.frameUrl)};
}
export function mappingFromCards(name: string, cards: FieldCard[]): FieldMapping {
  if (!name.trim() || name.length > 80 || !cards.length || cards.length > 20 || cards.some(c=>!c.destination)) throw new Error("请填写映射名称并完成所有目标字段标注。");
  return {id:crypto.randomUUID(),name:name.trim(),rows:cards.map(c=>({label:c.label.slice(0,80),source:{...validateFieldTarget(c.source.target),label:""},destination:validateFieldTarget(c.destination!.target)}))};
}
export function validateDestinations(cards: FieldCard[]): FieldLocation {
  if (!cards.length || cards.length > 20 || cards.some(c=>!c.destination)) throw new Error("请为所有字段指定目标，或移除本次不需要的字段。");
  const destination = cards[0].destination!;
  if (cards.some(c=>c.destination!.tabId !== destination.tabId || c.destination!.frameId !== destination.frameId || c.destination!.documentId !== destination.documentId || c.destination!.page !== destination.page)) throw new Error("一次回填的目标必须位于同一个页面区域（同一框架）。");
  if (new Set(cards.map(c=>c.destination!.target.selector)).size !== cards.length) throw new Error("多个来源指向了同一个字段，请重新指定目标。");
  cards.forEach(c=>fieldText(c.value)); return destination;
}
