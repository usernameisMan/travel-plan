# 项目说明以 AGENTS.md 为正本，CLAUDE.md 只导入它

项目同时会被 Claude Code、Codex、Gemini CLI、Cursor 等不同 agent 打开。原来规则只写在 `CLAUDE.md`，其他 agent 读不到；`apps/*/.cursor/rules` 里还有一套早期写的规则，和现行规则互相矛盾（比如要求把中文内容改成英文、不许重构）。我们决定把项目说明的正文放进 `AGENTS.md`（根目录和 `apps/web`、`apps/api` 各一份），因为它是多数 agent 默认读取的文件；`CLAUDE.md` 只写 `@AGENTS.md` 导入它，外加少量 Claude Code 专用说明；`GEMINI.md` 是指向 `AGENTS.md` 的软链接。`.cursor/rules` 删除，Cursor 直接读 `AGENTS.md`。

只有定时任务需要的「自动检测」规则移到 `docs/ticket-watch.md`，不再让每个 session 都读一遍。

## Considered Options

- 继续以 `CLAUDE.md` 为正本、`AGENTS.md` 只放一句「去读 CLAUDE.md」：其他 agent 多一跳，而且文件名暗示规则只对 Claude 有效。
- 每种 agent 各写一份说明：内容会分叉，正是这次要解决的问题。
- `CLAUDE.md` 做成指向 `AGENTS.md` 的软链接：Claude Code 专用的几条说明就没地方放了。
