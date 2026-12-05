# 一键复制可见正文

输入 `@一键复制可见正文`，抓取当前主内容区（`main`/`article`/`[role=main]`，否则 `body`）的可见文字，排除 `nav/header/footer/script/style/button/aside` 等，压缩空白后复制到剪贴板并返回字符数，便于快速把正文发给同事。只读抓取；剪贴板不可用时降级为返回文本预览。
