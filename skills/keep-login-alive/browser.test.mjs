import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

const source = await readFile(new URL("./browser.js", import.meta.url), "utf8");

describe("keep-login-alive browser skill", () => {
  it("performs one credentialed same-page request without touching the DOM", async () => {
    const cancel = vi.fn(async () => undefined);
    const fetch = vi.fn(async () => ({ ok: true, status: 200, body: { cancel } }));
    const result = await runSkill("https://example.com/app/home#section", fetch);

    expect(fetch).toHaveBeenCalledWith("https://example.com/app/home", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      redirect: "follow"
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ ok: true, status: 200 });
  });

  it("refuses suspicious action and logout URLs", async () => {
    const fetch = vi.fn();
    const result = await runSkill("https://example.com/logout", fetch);
    expect(fetch).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: false });
  });
});

function runSkill(href, fetch) {
  return vm.runInNewContext(source, {
    window: { location: { href } },
    URL,
    fetch,
    Date,
    Error,
    String
  });
}
