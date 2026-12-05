(async () => {
  const startedAt = Date.now();
  try {
    const url = new URL(window.location.href);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return { ok: false, message: "当前页面不是 HTTP/HTTPS 页面，已拒绝执行。", startedAt };
    }

    const riskyPathPattern = /\/(?:logout|log-out|signout|sign-out|exit|delete|remove|submit|download|export)(?:\/|$)/i;
    if (riskyPathPattern.test(url.pathname)) {
      return { ok: false, message: "当前地址疑似包含退出或产生业务影响的操作，已拒绝执行。", startedAt };
    }

    url.hash = "";
    const response = await fetch(url.href, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      redirect: "follow"
    });
    if (response.body) {
      await response.body.cancel().catch(() => undefined);
    }

    return {
      ok: response.ok,
      message: response.ok ? "登录态刷新请求成功。" : `登录态刷新请求失败：HTTP ${response.status}`,
      status: response.status,
      startedAt,
      finishedAt: Date.now()
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
      startedAt,
      finishedAt: Date.now()
    };
  }
})();
