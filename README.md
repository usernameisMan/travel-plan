# PlanPinGo

旅行计划 Web 应用，https://www.planpingo.site/

| 目录 | 内容 |
|------|------|
| `apps/web` | Next.js 14 前端 |
| `apps/api` | Express + TypeORM + PostgreSQL 后端（Vercel serverless） |
| `apps/miniprogram` | 微信小程序（用微信开发者工具打开） |

```bash
pnpm install        # installs both apps
pnpm dev:web        # http://localhost:3330
pnpm dev:api        # http://localhost:3331
```

项目说明和开发约定见 `AGENTS.md`（所有 AI agent 共用），架构决定见 `docs/adr/`。
