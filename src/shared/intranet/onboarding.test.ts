import { describe, expect, it } from "vitest";
import { completeStep, emptyOnboarding, onboardingProgress, shouldShowOnboarding } from "./onboarding";

describe("内网首次使用引导", () => {
  it("初始进度为零且应展示", () => {
    const state = emptyOnboarding();
    expect(onboardingProgress(state).percent).toBe(0);
    expect(shouldShowOnboarding(state)).toBe(true);
  });

  it("完成步骤后进度增加且幂等", () => {
    let state = completeStep(emptyOnboarding(), "configure-service");
    state = completeStep(state, "configure-service");
    expect(state.completed).toEqual(["configure-service"]);
    expect(onboardingProgress(state).done).toBe(1);
  });

  it("全部完成后不再展示", () => {
    let state = emptyOnboarding();
    for (const id of ["configure-service", "pick-model", "try-summary", "bind-shortcut"]) {
      state = completeStep(state, id);
    }
    const progress = onboardingProgress(state);
    expect(progress.finished).toBe(true);
    expect(shouldShowOnboarding(state)).toBe(false);
  });

  it("手动关闭后不再展示", () => {
    expect(shouldShowOnboarding({ completed: [], dismissed: true, version: 1 })).toBe(false);
  });
});
