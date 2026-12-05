// 内网功能 12：首次使用引导进度
// 内网新同事首次部署时常卡在“配置内网服务地址、选模型、试一次总结”。
// 记录引导清单完成情况，关闭已读提示，避免重复打扰。
export interface OnboardingStep {
  id: string;
  title: string;
  description: string;
}

export interface OnboardingState {
  completed: string[];
  dismissed: boolean;
  version: number;
}

export const ONBOARDING_VERSION = 1;

export const DEFAULT_ONBOARDING_STEPS: OnboardingStep[] = [
  { id: "configure-service", title: "配置 AI 服务", description: "选择企业服务、模型 API 或 DSH，填写实际服务配置。" },
  { id: "pick-model", title: "确认服务可用", description: "企业接口确认地址；模型 API 确认模型；DSH 测试网关连接。" },
  { id: "try-summary", title: "试一次总结当前页", description: "在任意业务页面点击悬浮图标或弹窗试用总结当前页。" },
  { id: "bind-shortcut", title: "绑定快捷键", description: "按需在 chrome://extensions/shortcuts 调整快捷键。" }
];

export function emptyOnboarding(): OnboardingState {
  return { completed: [], dismissed: false, version: ONBOARDING_VERSION };
}

export function completeStep(state: OnboardingState, stepId: string): OnboardingState {
  if (state.completed.includes(stepId)) return state;
  return { ...state, completed: [...state.completed, stepId] };
}

export function onboardingProgress(
  state: OnboardingState,
  steps: OnboardingStep[] = DEFAULT_ONBOARDING_STEPS
): { done: number; total: number; percent: number; finished: boolean } {
  const total = steps.length;
  const done = steps.filter((step) => state.completed.includes(step.id)).length;
  const percent = total ? Math.round((done / total) * 100) : 0;
  return { done, total, percent, finished: done >= total };
}

export function shouldShowOnboarding(state: OnboardingState, steps: OnboardingStep[] = DEFAULT_ONBOARDING_STEPS): boolean {
  return !state.dismissed && !onboardingProgress(state, steps).finished;
}
