# PlanPinGo — 给所有 agent 的项目说明

本文件是项目说明的正本，Claude Code、Codex、Gemini CLI、Cursor、Copilot 等都读它（`CLAUDE.md` 导入本文件，`GEMINI.md` 是指向本文件的软链接）。改项目规则只改 `AGENTS.md`；`apps/web`、`apps/api` 下各有一份同样结构的应用说明。

## 项目是什么

PlanPinGo（https://www.planpingo.site/）把旅行攻略做成地图上的逐日路线：创作者在地图上排好每天的站点（位置、地点类型、照片、顺序），用分享码或阅读订阅分发；读者解锁后在路上跟着走。也能用 AI 对话生成行程。中文用户为主，网站界面中英双语、默认中文，微信小程序只有中文。平台只卖积分，路线本身没有价格。

还在开发阶段，两个人协作：需求方 `usernameisMan` 在 GitHub Issues 提 Ticket，agent 实施并开 PR，PR 由用户合并，合并后立即上线。

## 仓库地图

```
apps/
├── web/   Next.js 14（App Router）+ Tailwind + Mapbox GL + Auth0 + Zustand   → apps/web/AGENTS.md
├── api/   Express 5 + TypeORM + PostgreSQL（Neon），Vercel serverless       → apps/api/AGENTS.md
├── admin/ 管理后台：Vite + React 纯静态单页，只给管理员用                     → apps/admin/AGENTS.md
└── miniprogram/ 微信小程序：读者用分享码看路线，微信原生写法                 → apps/miniprogram/AGENTS.md
docs/
├── adr/               架构决定（为什么这样做）
└── ticket-watch.md    定时自动处理 Ticket 的规则
PRODUCT.md   产品：用户、定位、做什么不做什么
GLOSSARY.md  术语：Route / Share Code / Place Type 等，代码和文案都按它用词
DESIGN.md    设计系统：颜色、字体、动效、组件规则（前端改动必读）
.impeccable/ impeccable skill 的设计上下文
```

## 从哪读起

| 要做的事 | 先读 |
|----------|------|
| 任何改文件的任务 | 本文件的「开发工作流」 |
| 改前端页面或组件 | `apps/web/AGENTS.md`、`DESIGN.md` |
| 改接口、数据库、计费 | `apps/api/AGENTS.md` |
| 改管理后台 | `apps/admin/AGENTS.md`、`apps/api/AGENTS.md` 的「管理后台」 |
| 改微信小程序 | `apps/miniprogram/AGENTS.md`、`DESIGN.md` |
| 拿不准一个词或概念 | `GLOSSARY.md` |
| 产品取舍（该不该做、优先谁） | `PRODUCT.md` |
| 想知道为什么是现在这样 | `docs/adr/` |

## 前后端契约

两边不共享代码，下面这些在两边各有一份，改一边必须同时改另一边，并在同一个 PR 里完成：

| 内容 | 前端 | 后端 |
|------|------|------|
| 访问方式判断（私密 / 免费 / 凭码，含旧数据里带价格的路线） | `apps/web/src/lib/access.ts` 的 `getAccessMode` | `apps/api/lib/access.ts` 的 `isCodeGatedPacket` |
| 码型 `PassType`：`7day`（唯一能新生成的）/ 已下架的 `1day` / `permanent` / `creator_month`，以及 `MINTABLE_PASS_TYPES` | `apps/web/src/lib/access.ts` | `apps/api/lib/access.ts` |
| 地点类型的 key（13 种，存在数据库里，不能改名）和 AI 别名 | `apps/web/src/lib/placeTypes.ts` | `apps/api/api/ai.ts`（AI 返回的类型） |
| WGS-84 ↔ GCJ-02 坐标换算 | `apps/web/src/lib/mapUtils.ts`、`apps/miniprogram/miniprogram/utils/gcj.js` | `apps/api/lib/gcj.ts` |
| 反馈内容长度（5–1000 字）和状态 `open` / `accepted` / `resolved` | `apps/web/src/lib/feedback.ts`、`apps/miniprogram/miniprogram/pages/feedback/` | `apps/api/api/feedback.ts` |
| 公告标题（60 字）和内容（2000 字）的长度上限 | `apps/admin/src/views/AnnouncementsView.tsx` | `apps/api/api/admin.ts` |
| 地点类型的名称、站点说明里附带的信息（`PLANPINGO_META`）、分享码格式和兑换错误码 | `apps/web/src/lib/placeTypes.ts`、`markerMeta.ts`、`redeem.ts`；小程序在 `apps/miniprogram/miniprogram/utils/` 另有一份 | `apps/api/api/creator.ts`（分享码格式和错误码） |
| 手机号格式、6 位验证码和短信登录的错误码 | `apps/web/src/components/PhoneLoginForm.tsx`、`apps/web/src/lib/phoneSession.ts`；小程序在 `pages/login/` | `apps/api/api/auth.ts`、`apps/api/lib/aliyun-sms.ts` |
| 小程序登录密码的长度（8–72）和错误码 | `apps/web/src/components/MiniProgramLogin.tsx`、`apps/miniprogram/miniprogram/utils/text.js` | `apps/api/lib/passwords.ts`、`apps/api/api/auth.ts` |
| 二维码和分享链接的格式 | `apps/web/src/lib/redeem.ts`、`access.ts`；小程序在 `utils/recognize.js` 识别 | — |
| 接口的请求和返回字段 | `apps/web/src/lib/*.ts` 里的类型 | `apps/api/AGENTS.md` 的「API 路由」 |

积分包价格、每种码消耗的积分只在后端定义，前端从 `GET /api/credits/packs` 读，不要在前端写死。数据库里存的坐标是 WGS-84。

## 硬性规则

- 本仓库是公开仓库：密钥、连接串、token 只放在 Vercel 环境变量或本地 `.env`（已被 git 忽略），代码里不写默认值。唯一的例外是手机号哈希的密钥：由程序生成，存在数据库的 `app_secrets` 表（见 `apps/api/AGENTS.md`）。
- 返回给前端或显示给用户的内容里，不出现 AI 的模型名、厂商、token 单价或加价比例。
- 网站上用户可见的文字都要有中英文两份（`apps/web/src/lib/i18n.ts`），不要把中文文案改成只有英文。微信小程序只有中文（需求方 2026-12-23 决定，travel-plan#230），文案在 `utils/text.js`。
- 用 pnpm，不用 npm / yarn。每个应用有自己的 `package.json` 和 `pnpm-lock.yaml`（根目录 `.npmrc` 设了 `shared-workspace-lockfile=false` 和 `recursive-install=false`：在应用目录里 `pnpm install` 只装这个应用，Vercel 各项目也只装自己的依赖；在不是应用的目录里执行时，`fail-if-no-match=true` 让它报错，而不是什么都不装却返回成功），加依赖时在对应应用目录里执行 `pnpm add`。
- 凭码路线的锁定页不露出任何路线内容（站数、地点类型分布、模糊地图都不行）。

## 本地开发

平时不在本地装依赖、不在本地启动，验证都在 production 上做（见下文）。只有任务明确要求本地运行时才用：

```bash
pnpm install -r       # 在仓库根目录，所有应用一起装（.npmrc 设了 recursive-install=false，不带 -r 只装根目录）
pnpm dev:web          # 前端 http://localhost:3330
pnpm dev:api          # 后端 http://localhost:3331（端口可用 PORT 覆盖）
```

- 前端默认连线上后端；要连本地后端，在 `apps/web/.env.local` 设 `NEXT_PUBLIC_USE_LOCAL_API=true`。
- 后端需要 `apps/api/.env`，变量见 `apps/api/.env.example`。
- 本地登录要先在 Auth0 应用里登记 `http://localhost:3330` 的回调地址。

## 部署

- 三个 Vercel 项目，分别以 `apps/web`、`apps/api`、`apps/admin` 为 Root Directory；`main` 合并后各自部署到 production。只改了一个应用时，其余的由各自 `vercel.json` 的 `ignoreCommand` 跳过：它和该项目上一次成功部署的提交（`VERCEL_GIT_PREVIOUS_SHA`）比较，取不到时才和 `HEAD^` 比较（比较范围是应用目录加上根目录的 `.npmrc`、`pnpm-workspace.yaml`、`package.json`，这几个文件影响每个项目的安装），所以某次部署失败（限流、构建报错）后，下一次合并会把漏掉的改动一起部署。合并后线上没变化时，先看合并提交的 Vercel 状态是不是失败了。
- 改了 Vercel 环境变量后要 Redeploy 才生效：在该项目的 Deployments 里对当前的 Production 部署（标着 Current 的那条）点 Redeploy。要部署的提交就是上一次成功部署的提交时，`ignoreCommand` 不跳过；对一条被跳过的部署点 Redeploy，仍会因为应用没有改动而跳过。
- 前端和管理后台的 `/api/*` 都由各自 `vercel.json` rewrite 到后端 `travel-plan-server-less-node.vercel.app`。
- 管理后台是纯静态站点，不跑函数；它的域名要登记到 Auth0 应用的回调地址（见 `apps/admin/AGENTS.md`）。
- 微信小程序不经过 Vercel：由需求方在微信开发者工具里上传、提交审核，合并到 `main` 不会自动上线，Vercel 也不会检查它的代码。
- 为什么是一个仓库两个部署，见 `docs/adr/0002-monorepo.md`。

## 项目 skill

| skill | 用途 |
|-------|------|
| `impeccable` | 前端设计、评审、打磨（读 `PRODUCT.md`、`DESIGN.md`） |
| `grilling` | 逐轮逼问一个计划或设计，直到双方理解一致 |
| `grill-me` | 只供用户手动触发，执行 `grilling` |

| agent | skill 目录 |
|-------|-----------|
| Claude Code | `.claude/skills/` |
| Codex 及读 `.agents/` 的工具 | `.agents/skills/` |
| Gemini CLI | `.gemini/skills/` |
| GitHub Copilot | `.github/skills/` |
| Cursor | `.cursor/skills/` |
| OpenCode | `.opencode/skills/`（命令在 `.opencode/commands/`） |
| Google Antigravity | `.agent/skills/` |

- 你的 agent 不会自动加载 skill 时，用户提到某个 skill，就直接读上表目录里对应的 `SKILL.md` 并照做。
- `impeccable` 上游给每种 agent 打了不同的版本，各目录下的不要互相复制或改成软链接。升级时从 impeccable 仓库根目录的同名目录整份覆盖（`<agent 目录>/skills/impeccable`），所有目录一起升；当前版本 4.13.16。只装了 skill，没装 hook。
- `grilling`、`grill-me` 正本在 `.agents/skills/`，其余目录是指向它的软链接，只改正本。

## 在浏览器中查看页面

- 要在浏览器里看页面（核对效果、截图、设计评审、验证修复）时，一律打开 production（有 ego-browser 就用它，Claude Code 先读 `ego-browser` skill）：https://www.planpingo.site/
- 不看 Vercel Preview，也不在本地启动。项目还在开发阶段，代码合并到 `main` 后第一时间发布到 production。
- 不要用 `travel-plan-mauve.vercel.app` 等 vercel.app 域名：Auth0 没有登记它们的回调地址，登录会报 Callback URL mismatch。
- 需要登录的页面：用户通常已在 ego-browser 里登录 planpingo.site。没登录时把页面交给用户登录（`task.handOff()`），不代填账号密码。
- 在 production 上只看不改：不要替用户创建或删除数据、购买积分、生码或兑换，除非任务本身就是这么要求的。

## 开发工作流（每个改文件的任务都按此执行）

任务只要会改本仓库的文件（代码、文档、AGENTS.md / CLAUDE.md 都算），就从第 0 步走到第 6 步；纯问答和只读调研不走。在本仓库里，commit、push 功能分支、建 PR、建 Ticket、在 Ticket 下评论和改状态 label 都已获授权，直接执行，不用先问。始终守住：PR 留给用户合并，push 只推功能分支，从不 force push，从不关闭 Ticket（关闭留给需求方验收）。用户当次说「先别提交」「别建 PR」时，停在那一步。

0. **Ticket**（在动手之前）
   - Ticket 统一放在本仓库 `usernameisMan/travel-plan` 的 Issues 里，一个 Ticket 对应一个可独立验收的改动，同时改前后端也只有一个 Ticket。术语见 `GLOSSARY.md`，原因见 `docs/adr/0001-tickets-in-frontend-issues.md`。
   - 用户给了编号（如「做 travel-plan#12」）：`gh issue view <N> -R usernameisMan/travel-plan --comments`，读需求和全部评论。如果它已带 `进行中`，说明自动检测的运行或别的 session 可能正在做：先停下告诉用户，用户确认接手后再继续。
   - 用户没给编号：用 `gh issue create -R usernameisMan/travel-plan --label 进行中` 建一个（建的同时打上 `进行中`，免得被自动检测抢走），正文按「需求」模板的字段写，附上用户原话，开头注明「由实施方代为记录」。
   - 已有的 Ticket 打上 `进行中`：`gh issue edit <N> -R usernameisMan/travel-plan --add-label 进行中 --remove-label 待确认 --remove-label 待验收`（从 `待确认` 或 `待验收` 回来都适用）。
   - 在 Ticket 下发 `## 📋 计划` 评论：理解的需求、实施方案、涉及哪些应用（`apps/web` / `apps/api`）和文件、疑问。
   - 有疑问（需求有歧义、涉及产品取舍）时，把疑问列在计划里，label 换成 `待确认`（`--add-label 待确认 --remove-label 进行中`），然后停下，告诉用户在等需求方回复；需求方回复后从本步重新读 Ticket。没有疑问就直接往下做。
1. **建 worktree**（在改第一个文件之前）
   - `git fetch origin`，从 `origin/main` 拉分支；分支名 `<type>/<N>-<kebab-描述>`，N 是 Ticket 编号，type 用 feat / fix / chore / docs / refactor，例如 `feat/12-creator-page-share`。
   - worktree 放在仓库根目录下的 `.worktrees/<分支名>`（已被 `.gitignore` 忽略），在仓库根目录执行：
     `git worktree add --no-track -b <分支> .worktrees/<分支> origin/main`
   - 当前会话已在基于最新 `origin/main` 的 worktree 里时，直接复用。
   - 同时改前后端：在同一个 worktree、同一个分支里改，最后只建一个 PR。
   - 之后所有编辑都在 worktree 里做。
2. **按功能提交**：一个功能一个 commit。message 用英文 conventional 格式（`feat: ...`），结尾不加 AI 署名行（如 `Co-Authored-By: Claude ...`）。不装依赖，也不在本地跑 lint/build，构建交给 Vercel Preview 把关。
3. **merge 远端 main**：`git fetch origin && git merge origin/main`（用 merge）。有冲突时按两边意图合并，提交 merge commit，并记下每个冲突文件的处理方式，写进 PR 正文。只有两边意图互斥、留哪边都会丢掉一方功能时，才停下来问用户。
4. **push 并建 PR**：`git push -u origin <分支>`，然后 `gh pr create --base main`。
   - 正文第一行写 `Ticket: usernameisMan/travel-plan#<N>`。不用 `Closes` / `Fixes`：Ticket 由需求方验收后手动关闭，不随 PR 合并自动关闭。
   - 标题用英文 conventional 格式；正文用中文，写改了什么、合并上线后怎么在 production（https://www.planpingo.site/）上测、冲突怎么处理的（如有）。
   - 同时改前后端时，合并后两个 Vercel 项目各自部署，谁先上线不确定：前端要能容忍新接口暂时还不存在（或旧接口仍在），后端改动要兼容线上旧前端；做不到时在 PR 里写明。
   - 用 `gh pr checks <PR> --watch` 等 Vercel 构建；失败就修复，重走第 3–4 步，直到构建通过。例外：提交作者不在 Vercel 项目里时，Vercel 检查会以 "Git author ... must have access to the project on Vercel" 失败；这种失败与代码无关，不用修，在 PR 正文注明「Preview 被 Vercel 拦截，合并后在 Production 验证」即可。
5. **在 Ticket 下汇报**（构建结束后）
   - `## 🛠 实施结果` 评论：改了什么，附上 PR 链接。
   - `## 🧪 测试结果` 评论：Vercel 构建结果（被拦截时写明）、自己验证了什么、给需求方的验收步骤（合并上线后在 Production 上怎么操作、看到什么算对）。
6. **清理**：在仓库根目录执行 `git worktree remove .worktrees/<分支>` 和 `git branch -D <分支>`（只删本地分支，远端分支留给 PR）。

完成标准：Ticket 下有计划、实施结果、测试结果三条评论，PR 已建好，Vercel 构建通过（被拦截时除外），worktree 和本地分支已删除，并把 Ticket 和 PR 链接发给用户。

- **PR 合并后**：自动检测会把关联 PR 全部合并的 Ticket 改成 `待验收`；用户说「#N 合并了」时也可以立即改（`--add-label 待验收 --remove-label 进行中`）。不关闭 Ticket。
- **验收没过**（需求方在 Ticket 下留言，Ticket 仍开着）：在同一个 Ticket 下继续，从第 0 步读新评论、发新的计划；原 PR 已合并就开新分支和新 PR，未合并就按下一条处理。Ticket 关闭后再提的修改，开新 Ticket，并在正文里链接原 Ticket。
- **PR 建好后还要改**：PR 未合并时，`git fetch origin` 后用 `git worktree add -b <分支> .worktrees/<分支> origin/<分支>` 重建 worktree，提交后重走第 3–6 步，push 到同一分支，不新建 PR。PR 已合并或关闭时，按新任务从第 0 步开始。
- **任务没做完**（被叫停，或在等用户 / 需求方回答）：保留 worktree，下次接着用；清理只在 PR 建好之后做。
- `dev` 分支已停用（保留不删）；`main` 合并后立即部署到 production（https://www.planpingo.site/），线上测试都在 production 上做。Vercel Preview 只当构建检查，不用来看页面。

## 自动检测

定时任务自动处理 Ticket 的规则在 `docs/ticket-watch.md`，只有那个任务需要读。
