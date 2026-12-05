import type { NavigationSearchResult } from "./types";

export const YUNAI_URL_FOLDER_RESULTS_KEY = "yunaiUrlFolderResults";
export const YUNAI_URL_FOLDER_META_KEY = "yunaiUrlFolderMeta";
export const YUNAI_LOCAL_FOLDER_RESULTS_KEY = "yunaiLocalFolderResults";
export const YUNAI_LOCAL_FOLDER_META_KEY = "yunaiLocalFolderMeta";

export const TEXT_LIKE_EXTENSIONS = [
  ".md",
  ".markdown",
  ".txt",
  ".rtf",
  ".csv",
  ".tsv"
] as const;

export const OFFICE_EXTENSIONS = [".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt", ".pdf"] as const;

export const FRONTEND_CODE_EXTENSIONS = [
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".html",
  ".htm",
  ".vue",
  ".json",
  ".jsonc",
  ".yaml",
  ".yml",
  ".xml"
] as const;

export const LEGACY_FILENAME_ONLY_EXTENSIONS = [".doc", ".ppt", ".xlsx", ".xls"] as const;

export const LOCAL_FILE_EXTENSIONS = [
  ...TEXT_LIKE_EXTENSIONS,
  ...OFFICE_EXTENSIONS,
  ...FRONTEND_CODE_EXTENSIONS
] as const;

export interface LocalFolderMeta {
  folderName: string;
  indexedAt: number;
  count: number;
  urlShortcutCount: number;
  documentCount: number;
  extensions: string[];
}

export type UrlFolderMeta = LocalFolderMeta;

export function normalizeSearchText(value: string): string {
  return value.trim().toLowerCase();
}

export function matchesNavigationQuery(result: NavigationSearchResult, query: string): boolean {
  const normalizedQuery = normalizeSearchText(query);

  if (!normalizedQuery) {
    return false;
  }

  return [result.title, result.url, result.subtitle, result.bookmarkPath, result.relativePath, result.extension, result.excerpt]
    .filter(Boolean)
    .some((value) => normalizeSearchText(String(value)).includes(normalizedQuery));
}

export function isOpenableUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

export function isOpenableFileUrl(url: string): boolean {
  return /^file:\/\/\//i.test(url);
}
