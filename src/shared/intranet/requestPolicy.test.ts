import { describe, expect, it } from "vitest";
import {
  DEFAULT_REQUEST_POLICY,
  backoffDelay,
  describeRetry,
  normalizeRequestPolicy,
  shouldRetry
} from "./requestPolicy";

describe("内网服务请求策略", () => {
  it("缺省值完整并带默认重试码", () => {
    expect(normalizeRequestPolicy()).toEqual(DEFAULT_REQUEST_POLICY);
  });

  it("把越界配置收敛到安全范围", () => {
    const policy = normalizeRequestPolicy({ timeoutMs: 10, maxRetries: 99, baseDelayMs: -5 });
    expect(policy.timeoutMs).toBe(1000);
    expect(policy.maxRetries).toBe(5);
    expect(policy.baseDelayMs).toBe(0);
  });

  it("按状态码与网络错误判断是否重试", () => {
    const policy = normalizeRequestPolicy({ maxRetries: 2 });
    expect(shouldRetry(policy, 0, 503)).toBe(true);
    expect(shouldRetry(policy, 0, 404)).toBe(false);
    expect(shouldRetry(policy, 0, "network")).toBe(true);
    expect(shouldRetry(policy, 2, 503)).toBe(false);
  });

  it("指数退避并按上限截断", () => {
    const policy = normalizeRequestPolicy({ baseDelayMs: 1000 });
    expect(backoffDelay(policy, 0)).toBe(1000);
    expect(backoffDelay(policy, 1)).toBe(2000);
    expect(backoffDelay(policy, 9)).toBe(15000);
  });

  it("无重试时给出简洁描述", () => {
    expect(describeRetry(normalizeRequestPolicy({ maxRetries: 0 }))).toContain("不重试");
    expect(describeRetry(DEFAULT_REQUEST_POLICY)).toContain("重试");
  });
});
