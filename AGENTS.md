# AGENTS.md

给 Codex、Gemini CLI、Cursor、Copilot 等 agent 看的入口。项目规则只维护一份，在 `CLAUDE.md`：

1. 先读根目录 `CLAUDE.md`（仓库结构、开发工作流、Ticket、浏览器验证）。
2. 要改哪个应用，再读那个应用目录下的 `CLAUDE.md`：`apps/web/CLAUDE.md`（前端）、`apps/api/CLAUDE.md`（后端）。

文中提到的 Claude 专用工具（如 Skill 工具、Agent 工具），换成你所用 agent 的等价功能。

## 项目 skill

| skill | 用途 | 位置 |
|-------|------|------|
| `impeccable` | 前端设计、评审、打磨（读根目录 `PRODUCT.md`、`DESIGN.md`） | 每种 agent 一份专用版本，见下表 |
| `grilling` | 逐轮逼问一个计划或设计，直到双方理解一致 | `.agents/skills/grilling/SKILL.md` |
| `grill-me` | 只供用户手动触发，执行 `grilling` | `.agents/skills/grill-me/SKILL.md` |

| agent | skill 目录 |
|-------|-----------|
| Claude Code | `.claude/skills/` |
| Codex 及读 `.agents/` 的工具 | `.agents/skills/` |
| Gemini CLI | `.gemini/skills/` |
| GitHub Copilot | `.github/skills/` |
| Cursor | `.cursor/skills/` |
| OpenCode | `.opencode/skills/`（命令在 `.opencode/commands/`） |
| Google Antigravity | `.agent/skills/` |

你的 agent 不会自动加载 skill 时，用户提到某个 skill，就直接读上表里对应的 `SKILL.md` 并照做。
