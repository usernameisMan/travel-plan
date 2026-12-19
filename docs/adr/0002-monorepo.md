# 后端并入前端仓库，组成 pnpm monorepo

前后端原来是两个仓库（`travel-plan`、`travel-plan-server-less-node`），同时改前后端的需求要建两个 worktree、两个 PR，还要在 PR 里约定合并顺序。我们把后端并入 `travel-plan`，结构为 `apps/web`（前端）和 `apps/api`（后端），用 pnpm workspace 管理；一个需求只对应一个分支和一个 PR。

- 保留后端的 git 历史（`git filter-repo --to-subdirectory-filter apps/api`），但先把历史中硬编码过的数据库密码替换掉，因为本仓库是公开的；代码也不再给 `DATABASE_URL` 写默认值。
- 每个应用保留自己的 `pnpm-lock.yaml`（`shared-workspace-lockfile=false`），这样合并时不需要重新解析依赖，两个 Vercel 项目装到的版本与合并前一致。同时设 `recursive-install=false`，让每个 Vercel 项目在自己的 Root Directory 里只装自己的依赖：pnpm 默认在 workspace 子目录里也会装整个 workspace，加入 `apps/admin` 后后端项目因此在安装 admin 依赖时失败（travel-plan#194）。
- 仍是两个 Vercel 项目，分别以 `apps/web`、`apps/api` 为 Root Directory；前端 `/api/*` 仍 rewrite 到后端生产地址。用 `ignoreCommand` 跳过没改动的那一边（和上一次成功部署的提交比较，而不是只和上一个提交比较，见 travel-plan#190：#187 的 production 部署被限流后，只比上一个提交会让漏掉的改动一直不上线）。
- 原后端仓库归档保留，不再接受提交。

## Considered Options

- 前端留在根目录，后端放 `server/`：移动的文件最少，但前后端地位不对称，以后再加应用也不好放。
- 后端改写成 Next.js Route Handlers，合成一个部署：要重写 Express 中间件和 TypeORM 初始化，风险和改动都太大，留待以后再议。
- 不保留后端历史：最简单，但 `git blame` 和旧 PR 的上下文就只能去归档仓库找。
