(async () => {
  const input = window.prompt("请输入本次专注时长（分钟）", "25");
  if (input === null) {
    return { ok: false, message: "已取消番茄提醒。" };
  }

  const minutes = Number(input);
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 240) {
    return { ok: false, message: "请输入 1–240 之间的分钟数。" };
  }

  function showReminder() {
    document.querySelector('[data-yunai-pomodoro-notice="true"]')?.remove();

    const iconDataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAAAXNSR0IArs4c6QAAADhlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAAqACAAQAAAABAAAAYKADAAQAAAABAAAAYAAAAACK+310AAAEWElEQVR4Ae2XTWhUVwCFz0wycTT+JlETEBUhFWu7KYZiN20WVWi1btoKYjClIKib6kIqUhACuhC6qQsRhJYsAv1Z1FhQKqggUtD+aMFqbG2jDYkhP2omGZM48/rei/NKGCmceKCbcxcz8+68cwa+b96776aCcMDjfyOQLv3ytVtj+ObccOnwme9d3Y/Rfnrwmd95cmYEYgE//TaK3Ye7UboUCsUAkZAzlx/i0s8jeJQrxO1zsml80TmAT9v7ZvZrTpURSN3rGw+27v8De7Yuwba3atF58QE+6+jH4/Eili2twsMQfv/QJLY0L8Te7Utxf/AJdrb9hR2b69Cyqbas0BMcgdRovhD8ensMr748F8e/6kfHmSHsb63HxtcWoLIiFbdFt54jJ3uRD6WcPLQSw48K8efG5Vnu13x2OYFoEY7GjzdywfqWG8HNP/NTE+HroeM9QXSFRGNishi0fnInaDvREx/7RUMgWYTbvxvCextqsHrlv//qy7/k0DswGVvLVKZw4MMGfHv+QbImlOv0DEsgERAtxG+sm/ef+RdWZLGkJoPr4S3LQ0MgETA6VsSCuRXTWutrM/j6+2FET0WlMT88J5cvlg79/pwEEgH1dRl0945Pqzu6bxluhQtwaX/wpBCg5/4EGkIxHhoClaWa5qZ58b+9uWl+aSq+3XQcWYWKpxfG2XBfkJ2VxkuNs5Nz/OH5CCRXQOs7deG9PY+Dx/6e1jg73HxVZdL44XoObSd6w/3CYlSkpx5Pp53ogxkRSK6Aa11jmJgMcPFqDnvCXfG7by7CioZZ8UbswtURfHl2ENmqSMQoNr2+0BJmhLs8lIqeZqPpLR/9jl3vL0bTi9X4/NQAzl8ZQV/4CFo9J41X1lSj5e2aeGe8+/BdfPxBPdatrS5v8wxNIBFAJx2QEEjWAEmbS2gCFkAj0wYsQMuTbrMAGpk2YAFannSbBdDItAEL0PKk2yyARqYNWICWJ91mATQybcACtDzpNgugkWkDFqDlSbdZAI1MG7AALU+6zQJoZNqABWh50m0WQCPTBixAy5NuswAamTZgAVqedJsF0Mi0AQvQ8qTbLIBGpg1YgJYn3WYBNDJtwAK0POk2C6CRaQMWoOVJt1kAjUwbsAAtT7rNAmhk2oAFaHnSbRZAI9MGLEDLk26zABqZNmABWp50mwXQyLQBC9DypNssgEamDViAlifdZgE0Mm3AArQ86TYLoJFpAxag5Um3WQCNTBuwAC1Pus0CaGTagAVoedJtFkAj0wYsQMuTbrMAGpk2YAFannSbBdDItAEL0PKk2yyARqYNWICWJ91mATQybcACtDzpNgugkWkDFqDlSbdZAI1MG7AALU+6zQJoZNqABWh50m0WQCPTBixAy5NuswAamTZgAVqedJsF0Mi0AQvQ8qTbLIBGpg1YgJYn3WYBNDJtwAK0POk2C6CRaQMWoOVJt1kAjUwbsAAtT7rNAmhk2oAFaHnSbf8AE0FFxvbqiecAAAAASUVORK5CYII=";
    const iconSvgDataUrl = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='48' viewBox='0 0 24 24' fill='none' stroke='%233157d5' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='13' r='8'/%3E%3Cpath d='M12 9v4l2 2'/%3E%3Cpath d='M5 3 2 6'/%3E%3Cpath d='m22 6-3-3'/%3E%3Cpath d='M6.38 18.7 4 21'/%3E%3Cpath d='M17.64 18.67 20 21'/%3E%3C/svg%3E";
    const iconUrl =
      typeof chrome !== "undefined" && chrome.runtime?.getURL
        ? chrome.runtime.getURL("icons/alarm-clock.svg")
        : iconSvgDataUrl;
    const host = document.createElement("div");
    host.dataset.yunaiPomodoroNotice = "true";
    Object.assign(host.style, {
      all: "initial",
      position: "fixed",
      top: "18px",
      left: "0",
      right: "0",
      zIndex: "2147483647",
      display: "flex",
      justifyContent: "center",
      padding: "0 16px",
      pointerEvents: "none"
    });

    const shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; }
        .notice {
          width: min(430px, calc(100vw - 32px));
          display: grid;
          grid-template-columns: 46px minmax(0, 1fr) auto;
          align-items: center;
          gap: 12px;
          border: 1px solid rgba(76, 99, 146, 0.18);
          border-radius: 18px;
          background: rgba(255, 255, 255, 0.96);
          box-shadow: 0 18px 48px rgba(23, 35, 61, 0.18), 0 4px 12px rgba(23, 35, 61, 0.08);
          color: #182230;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
          padding: 13px 14px;
          opacity: 0;
          pointer-events: auto;
          transform: translateY(-18px) scale(0.98);
          transition: opacity 220ms ease, transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
          -webkit-backdrop-filter: blur(16px);
          backdrop-filter: blur(16px);
        }
        .notice.is-visible { opacity: 1; transform: translateY(0) scale(1); }
        .notice.is-leaving { opacity: 0; transform: translateY(-12px) scale(0.98); }
        .icon {
          width: 46px;
          height: 46px;
          border-radius: 14px;
          background: #edf3ff;
          object-fit: contain;
          padding: 9px;
        }
        .copy { min-width: 0; }
        .title {
          margin: 0;
          color: #3157d5;
          font-size: 12px;
          font-weight: 760;
          letter-spacing: 0.02em;
        }
        .message {
          margin: 4px 0 0;
          color: #202939;
          font-size: 14px;
          font-weight: 650;
          line-height: 1.45;
        }
        .meta {
          margin: 3px 0 0;
          color: #7a8493;
          font-size: 11px;
          line-height: 1.4;
        }
        button {
          min-height: 34px;
          border: 0;
          border-radius: 10px;
          background: #eef3ff;
          color: #3157d5;
          cursor: pointer;
          font: 700 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          padding: 0 12px;
        }
        button:hover { background: #e2eaff; }
        button:focus-visible { outline: 3px solid rgba(49, 87, 213, 0.2); outline-offset: 2px; }
        @media (max-width: 460px) {
          .notice { grid-template-columns: 42px minmax(0, 1fr); padding: 12px; }
          .icon { width: 42px; height: 42px; border-radius: 13px; padding: 8px; }
          button { grid-column: 2; justify-self: start; min-height: 30px; margin-top: 2px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .notice { transition: opacity 120ms ease; transform: none; }
          .notice.is-visible { transform: none; }
          .notice.is-leaving { transform: none; }
        }
      </style>
      <section class="notice" role="status" aria-live="polite" aria-label="番茄专注提醒">
        <img class="icon" src="${iconUrl}" alt="" />
        <div class="copy">
          <p class="title">番茄专注提醒</p>
          <p class="message">专注 ${minutes} 分钟已完成，休息一下吧。</p>
          <p class="meta">轻提醒 · 不会中断当前页面操作</p>
        </div>
        <button type="button">知道了</button>
      </section>
    `;

    document.documentElement.append(host);
    const notice = shadow.querySelector(".notice");
    const button = shadow.querySelector("button");
    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      notice?.classList.add("is-leaving");
      window.setTimeout(() => host.remove(), 260);
    };
    button?.addEventListener("click", dismiss);
    window.requestAnimationFrame(() => notice?.classList.add("is-visible"));
    window.setTimeout(dismiss, 12000);
  }

  const endsAt = Date.now() + minutes * 60 * 1000;
  window.setTimeout(showReminder, minutes * 60 * 1000);

  return {
    ok: true,
    message: `番茄提醒已启动：${minutes} 分钟后在页面顶部提醒。请保持当前页面打开。`,
    endsAt
  };
})();
