// DSH 的源码引用以工作区为基准，不能相对当前浏览器页面打开。
export function prepareMarkdownLinks(root: HTMLElement, usedHeadings?: ReadonlySet<string>): void {
  const headings = new Set<string>(usedHeadings);
  for (const heading of root.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6")) {
    const base = (heading.textContent || "").trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}_ -]/gu, "").replace(/ +/g, "-");
    let slug = base, n = 0;
    while (headings.has(slug)) slug = base + "-" + ++n;
    headings.add(slug);
    heading.dataset.mdHeading = slug;
  }
  for (const link of root.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    const href = link.getAttribute("href")!;
    if (/^https?:\/\//i.test(href)) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      continue;
    }
    if (/^mailto:/i.test(href)) continue;
    let path = href;
    try { path = decodeURI(href); } catch { /* 保留不完整的百分号编码。 */ }
    if (href.startsWith("#")) {
      link.addEventListener("click", event => {
        event.preventDefault();
        const target = Array.from(link.closest(".yunai-md")?.querySelectorAll<HTMLElement>("[data-md-heading]") ?? [])
          .find(heading => heading.dataset.mdHeading === path.slice(1));
        target?.scrollIntoView({ block: "nearest" });
      });
      continue;
    }
    if (/^[a-z][a-z\d+.-]*:|^[/\\]{2}/i.test(href)) {
      link.replaceWith(...link.childNodes);
      continue;
    }
    const reference = document.createElement("button");
    reference.type = "button";
    reference.className = "yunai-md-reference";
    reference.title = path;
    const label = [...link.childNodes];
    reference.append(...label);
    reference.setAttribute("aria-expanded", "false");
    reference.addEventListener("click", () => {
      const expand = reference.getAttribute("aria-expanded") === "false";
      reference.setAttribute("aria-expanded", String(expand));
      if (expand) reference.textContent = path;
      else reference.replaceChildren(...label);
    });
    link.replaceWith(reference);
  }
}

/** 等用户选择加载后才从答复中的地址获取图片，避免打开对话时向外部发起请求。 */
export function prepareMarkdownImages(fragment: DocumentFragment): void {
  for (const image of fragment.querySelectorAll("img")) {
    const src = image.getAttribute("src") || "";
    const alt = image.alt || "图片";
    if (!/^https?:\/\//i.test(src)) {
      const note = document.createElement("span");
      note.textContent = alt;
      note.title = src;
      image.replaceWith(note);
      continue;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "yunai-md-image";
    button.textContent = "查看图片：" + alt;
    button.title = image.title || alt;
    button.addEventListener("click", event => {
      event.preventDefault();
      const preview = document.createElement("img");
      preview.alt = alt;
      preview.title = image.title;
      preview.referrerPolicy = "no-referrer";
      preview.addEventListener("error", () => {
        button.textContent = "重新加载图片：" + alt;
        preview.replaceWith(button);
      }, { once: true });
      preview.src = src;
      button.replaceWith(preview);
    });
    image.replaceWith(button);
  }
}
