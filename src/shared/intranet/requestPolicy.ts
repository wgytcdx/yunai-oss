// 内网功能 2：内网服务请求策略（超时与重试）
// 内网 AI 服务（POST 流式接口）有时会因网关或负载抖动而首包超时；
// 这里给出可配置的超时、重试次数与指数退避，供后台发起请求时统一使用。
export interface RequestPolicy {
  timeoutMs: number;
  maxRetries: number;
  baseDelayMs: number;
  retryOn: number[];
}

export const DEFAULT_REQUEST_POLICY: RequestPolicy = {
  timeoutMs: 60000,
  maxRetries: 2,
  baseDelayMs: 800,
  retryOn: [408, 429, 500, 502, 503, 504]
};

export function normalizeRequestPolicy(value?: Partial<RequestPolicy> | null): RequestPolicy {
  const merged = { ...DEFAULT_REQUEST_POLICY, ...(value ?? {}) };
  return {
    timeoutMs: clampInt(merged.timeoutMs, 1000, 600000, DEFAULT_REQUEST_POLICY.timeoutMs),
    maxRetries: clampInt(merged.maxRetries, 0, 5, DEFAULT_REQUEST_POLICY.maxRetries),
    baseDelayMs: clampInt(merged.baseDelayMs, 0, 10000, DEFAULT_REQUEST_POLICY.baseDelayMs),
    retryOn: Array.isArray(merged.retryOn)
      ? [...new Set(merged.retryOn.map((n) => Math.trunc(n)).filter((n) => n >= 100 && n <= 599))]
      : [...DEFAULT_REQUEST_POLICY.retryOn]
  };
}

export function shouldRetry(policy: RequestPolicy, attempt: number, statusOrError: number | "network"): boolean {
  if (attempt >= policy.maxRetries) return false;
  if (statusOrError === "network") return true;
  return policy.retryOn.includes(statusOrError);
}

export function backoffDelay(policy: RequestPolicy, attempt: number): number {
  const delay = policy.baseDelayMs * Math.pow(2, Math.max(0, attempt));
  return Math.min(delay, 15000);
}

export function describeRetry(policy: RequestPolicy): string {
  if (policy.maxRetries <= 0) return `超时 ${Math.round(policy.timeoutMs / 1000)} 秒，不重试。`;
  return `超时 ${Math.round(policy.timeoutMs / 1000)} 秒，失败最多重试 ${policy.maxRetries} 次（指数退避）。`;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
