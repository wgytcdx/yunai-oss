/** Layout-only corrections shared with the visual review fixture. */
export const contentLayoutStyles = `
  *, *::before, *::after { box-sizing: border-box; }
  button, input, textarea, select { font-family: inherit; }
  button { touch-action: manipulation; }
  .yunai-header { gap: 12px; }
  .yunai-brand, .yunai-title, .yunai-skill-input-wrap, .yunai-context-label { min-width: 0; }
  .yunai-title, .yunai-context-label, .yunai-history-notice-text { overflow-wrap: anywhere; }
  .yunai-close, .yunai-quick-submit, .yunai-tool { flex-shrink: 0; }
  .yunai-panel.is-side { height: 100dvh; }
  .yunai-panel.is-side .yunai-panel-inner { height: 100%; }
  .yunai-panel.is-side.is-result-view .yunai-body { overflow: hidden; }
  .yunai-context-bar { flex-wrap: wrap; gap: 4px 12px; }
  .yunai-context-label { max-width: 100%; white-space: normal; overflow: visible; text-overflow: clip; }
  .yunai-context-privacy { flex: 0 0 auto; }
  .yunai-quick-input-row, .yunai-footer { grid-template-columns: minmax(0, 1fr) 44px; }
  .yunai-quick-input-row { align-items: start; }
  .yunai-skill-menu { max-width: 100%; max-height: min(260px, 40dvh); overscroll-behavior: contain; }
  .yunai-selection-tidy { display: block; min-height: 32px; margin-top: 10px; border: 1px solid var(--yunai-primary-border); border-radius: 8px; background: var(--yunai-primary-soft); padding: 5px 10px; color: var(--yunai-primary); font-size: 12px; line-height: 1.5; cursor: pointer; }
  .yunai-selection-tidy:hover { background: var(--yunai-surface-elevated); border-color: var(--yunai-primary); }
  .yunai-result { overscroll-behavior: contain; overflow-wrap: anywhere; }
  .yunai-history-notice { flex-wrap: wrap; }
  .yunai-screenshot-status { max-width: calc(100vw - 24px); gap: 12px; flex-wrap: wrap; }
  .yunai-screenshot-status strong { min-width: 0; overflow-wrap: anywhere; }
  @media (max-width: 520px) {
    .yunai-header, .yunai-panel.is-side .yunai-header { padding: 12px; }
    .yunai-body, .yunai-panel.is-side .yunai-body { padding: 12px; gap: 10px; }
    .yunai-panel.is-side .yunai-result { padding-inline: 0; }
    .yunai-quick-input-row { grid-template-columns: 1fr; }
    .yunai-quick-action { min-width: 0; padding-inline: 6px; }
  }
  @media (max-height: 540px) {
    .yunai-header, .yunai-panel.is-side .yunai-header { padding-block: 8px; }
    .yunai-body, .yunai-panel.is-side .yunai-body { gap: 8px; padding-block: 10px; }
    .yunai-selection-text { max-height: 20dvh; }
  }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; animation: none !important; } }
`;
