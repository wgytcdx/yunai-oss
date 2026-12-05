import type { ExternalApiFormat, YunaiSettings } from "./types";

export interface StoredServiceSecrets {
  openaiApiKey?: string;
  anthropicApiKey?: string;
  geminiApiKey?: string;
  dshToken?: string;
}

const DB_NAME = "yunai-secret-vault";
const STORE_NAME = "secrets";
const RECORD_KEY = "serviceCredentials";

let dbPromise: Promise<IDBDatabase> | null = null;
let memoryFallback: StoredServiceSecrets = {};

export function isTrustedExtensionRuntime(): boolean {
  if (typeof chrome === "undefined" || !chrome.runtime?.id) return false;
  if (typeof location === "undefined") return true;
  return location.protocol === "chrome-extension:";
}

function openSecretDb(): Promise<IDBDatabase> | null {
  if (!isTrustedExtensionRuntime() || typeof indexedDB === "undefined") return null;
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error("无法打开凭据存储。"));
    };
  });
  return dbPromise;
}

export async function readServiceSecrets(): Promise<StoredServiceSecrets> {
  if (!isTrustedExtensionRuntime()) return {};
  const pendingDb = openSecretDb();
  if (!pendingDb) return { ...memoryFallback };
  try {
    const db = await pendingDb;
    return await new Promise<StoredServiceSecrets>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
      req.onsuccess = () => {
        const value = req.result as StoredServiceSecrets | undefined;
        resolve(normalizeSecrets(value && typeof value === "object" ? value : memoryFallback));
      };
      req.onerror = () => resolve({ ...memoryFallback });
    });
  } catch {
    return { ...memoryFallback };
  }
}

export async function writeServiceSecrets(secrets: StoredServiceSecrets): Promise<boolean> {
  if (!isTrustedExtensionRuntime()) return false;
  const normalized = normalizeSecrets(secrets);
  memoryFallback = normalized;
  const pendingDb = openSecretDb();
  if (!pendingDb) return false;
  try {
    const db = await pendingDb;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({ ...normalized }, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("保存凭据失败。"));
    });
    return true;
  } catch {
    return false;
  }
}

function normalizeSecrets(value: unknown): StoredServiceSecrets {
  if (!value || typeof value !== "object") return {};
  const source = value as Record<string, unknown>;
  const result: StoredServiceSecrets = {};
  for (const key of ["openaiApiKey", "anthropicApiKey", "geminiApiKey", "dshToken"] as const) {
    if (typeof source[key] === "string") result[key] = source[key];
  }
  return result;
}

export function extractSecretsFromSettings(settings: YunaiSettings): StoredServiceSecrets {
  return {
    openaiApiKey: settings.externalService.profiles.openai.apiKey,
    anthropicApiKey: settings.externalService.profiles.anthropic.apiKey,
    geminiApiKey: settings.externalService.profiles.gemini.apiKey,
    dshToken: settings.dshService.token
  };
}

export function stripSecretsFromSettings(settings: YunaiSettings): YunaiSettings {
  const profiles = settings.externalService.profiles;
  return {
    ...settings,
    externalService: {
      ...settings.externalService,
      profiles: {
        openai: { ...profiles.openai, apiKey: "" },
        anthropic: { ...profiles.anthropic, apiKey: "" },
        gemini: { ...profiles.gemini, apiKey: "" }
      }
    },
    dshService: { ...settings.dshService, token: "" }
  };
}

export function mergeSecretsIntoSettings(settings: YunaiSettings, secrets: StoredServiceSecrets): YunaiSettings {
  const pick = (vaultVal: string | undefined, localVal: string): string =>
    vaultVal !== undefined && vaultVal !== "" ? vaultVal : localVal;
  const profiles = settings.externalService.profiles;
  const resolveProfileKey = (format: ExternalApiFormat, vaultKey: string | undefined) =>
    pick(vaultKey, profiles[format].apiKey);
  return {
    ...settings,
    externalService: {
      ...settings.externalService,
      profiles: {
        openai: { ...profiles.openai, apiKey: resolveProfileKey("openai", secrets.openaiApiKey) },
        anthropic: { ...profiles.anthropic, apiKey: resolveProfileKey("anthropic", secrets.anthropicApiKey) },
        gemini: { ...profiles.gemini, apiKey: resolveProfileKey("gemini", secrets.geminiApiKey) }
      }
    },
    dshService: {
      ...settings.dshService,
      token: pick(secrets.dshToken, settings.dshService.token)
    }
  };
}
