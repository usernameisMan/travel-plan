# PlanPinGo — 管理后台（apps/admin）

只给管理员用的后台：查看账号、调整积分（必填原因）、迁移账号数据（仅超级管理员）、强制下架路线、处理用户反馈（受理、解决）、发布和撤下公告、增删管理员、看操作日志。仓库级说明见根目录 `AGENTS.md`，先读它；接口在 `../api/api/admin.ts`，说明在 `../api/AGENTS.md` 的「管理后台」。

## 技术栈

Vite 5 + React 18 + TypeScript，`@auth0/auth0-spa-js` 登录。纯静态单页应用：构建产物是 `dist/` 里的静态文件，Vercel 只做静态托管、不跑函数；`/api/*` 由 `vercel.json` rewrite 到后端，其余路径回落到 `index.html`。

## 登录

1. Auth0 登录（与 `apps/web` 同一个 Auth0 应用、同一个 audience）。
2. 用 Auth0 access token 调 `POST /api/admin/session`；后端向 Auth0 `/userinfo` 确认已验证邮箱，并检查 `admin_users` 表，通过后返回后台 token（8 小时）。
3. 后台 token 只存 `sessionStorage`，Auth0 的 token 只存在内存里；之后所有 `/api/admin/*` 只带后台 token。

## 约定

- 界面只有中文（只给管理员用，需求方确认过），不走 `apps/web` 的 i18n。
- 颜色沿用全站的 `--j-*` 色值（`src/styles.css`），不引入 Tailwind 或组件库，保持依赖最少。
- 不在代码里写任何密钥；Auth0 的 domain / clientId 是公开的 SPA 配置，可用 `VITE_AUTH0_DOMAIN` / `VITE_AUTH0_CLIENT_ID` 覆盖（见 `.env.example`）。
- 后台和后端各自部署：后端还没有某个接口时，请求会落到它的 Auth0 校验，返回不带 `code` 的 401。`session.ts` 只在 401 的 code 是 `ADMIN_SESSION_INVALID` 时才登出，新页面遇到其他 401 / 404 应提示「后端还没有该接口」。

## 文件

```
src/
├── main.tsx            # 入口
├── App.tsx             # 登录页 + 顶栏和六个标签页
├── session.ts          # Auth0 登录、换后台 token、api() 请求封装
├── components.tsx      # 分页、错误提示、<dialog> 弹窗
├── format.ts           # 时间格式、各种类型的中文名
└── views/              # UsersView（账号与积分；超级管理员另有「账号迁移」按钮 → AccountMigrationModal：填旧、新 Auth0 ID，先预览每张表的行数，再填原因确认）、RoutesView（下架）、FeedbackView（用户反馈：默认只列未解决的，可受理、解决；解决后不能改回）、AnnouncementsView（公告：编辑框默认填入最新版本，发布即新版本；可撤下当前版本；下方列历史版本）、AdminsView、AuditView
```

「用户 ID」指我们自己的数字 ID（`uid`）；Auth0 的 `google-oauth2|…` 叫「Auth0 ID」，只在详情里显示，接口路径 `/users/:userId` 仍用它。邮箱来自后端的 Auth0 资料镜像，用户登录访问过之后才有。

## 部署

Vercel 项目 Root Directory = `apps/admin`，Framework 选 Vite（`vercel.json` 已写好 build 命令和输出目录）。域名要登记到 Auth0 应用的 Allowed Callback URLs / Logout URLs / Web Origins。本地开发 `pnpm dev`（端口 3332，`/api` 代理到线上后端），本地登录同样要在 Auth0 登记 `http://localhost:3332`。
