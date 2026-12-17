# PlanPinGo — 前端项目总览

旅行计划 Web 应用 **PlanPinGo** 的 Next.js 前端。用户可在交互式地图上规划行程、管理地点标记，并生成可分享链接。

对应后端：`../travel-plan-server-less-node/`（Express + TypeORM + PostgreSQL，部署在 Vercel）

---

## 技术栈

| 依赖 | 版本/说明 |
|------|-----------|
| Next.js | 14（App Router） |
| React | 18 |
| TypeScript | 5 |
| Tailwind CSS | 3 + shadcn/ui（Radix UI） |
| Mapbox GL | 3 — 交互式地图核心 |
| Auth0 React SDK | `@auth0/auth0-react` |
| Zustand | 状态管理 |
| DnD Kit | 行程天数拖拽排序 |
| pnpm | 包管理器（不要用 npm/yarn） |

---

## 页面路由（App Router）

```
src/app/
├── page.tsx                    # 落地页（PlanPinGo 品牌介绍）
├── login/page.tsx              # 登录页
├── packets/
│   ├── page.tsx                # 我的旅行计划列表（CRUD + 分享管理 + 凭码解锁的他人路线，后者只能查看）
│   └── [id]/view/page.tsx      # 查看单个计划详情
├── createTravelPlan/page.tsx   # 地图编辑器（?packetId=xxx 则为编辑已有计划）
├── travelPlans/page.tsx        # 精选路线（免费 + 凭码解锁，可看评价）
├── travelPlans/[id]/page.tsx   # 路线详情（未解锁时隐藏地图和站点）
├── creators/[id]/page.tsx      # 创作者公开主页：名片 + 全部公开路线（免费的排前面），无需登录
├── redeem/page.tsx             # 旧兑换地址，跳转到 /travelPlans 并打开兑换弹窗（创作者已把它发给读者，不能删）
├── creator/page.tsx            # 分享码管理（买额度、生码、导出）+ 授权用户（按用户名直接授权、好友）
├── credits/page.tsx            # 购买积分；「积分可以用来」列出生码、授权、AI 点数，并可兑换 AI 点数
├── profile/page.tsx            # 额度订单 & 兑换记录
└── shared/[shareCode]/page.tsx # 公开分享页（无需登录）
```

---

## 关键组件

```
src/components/
├── mapbox/index.tsx            # Mapbox 地图主组件
├── mapbox/toolsMenu/           # 地图工具栏（添加标记等）
├── traveTracks/                # 行程轨迹列表（支持 DnD 拖拽排序）
├── dialogs/createMarkerDialog/ # 创建地图标记弹窗
├── CreatorLink.tsx            # 创作者名字，点开是创作者主页；所有显示作者的地方都用它
├── RouteCard.tsx              # 路线卡片，用在精选路线和创作者主页
├── MySubscriptions.tsx        # 我的阅读订阅，用在我的旅行计划和个人中心
├── SpotPhotos.tsx             # 地点照片（点击放大）和照片数量标记
├── PlaceTypeIcon.tsx          # 地点类型的标记图标，用在类型选择器和列表；地图上用 lib/placeTypes.ts 的 createMarkerIconElement
├── RedeemCodeButton.tsx        # 兑换分享码（按钮 + 弹窗），用在我的旅行计划和精选路线
├── GrantAccessPanel.tsx        # 创作者页的授权用户：输入用户名授权、显示余卡、好友列表、最近授权
├── MyUsername.tsx              # 个人中心头部的「@用户名」，可复制、可修改
├── AiPlanner/                  # AI 对话面板；额度显示和兑换用 lib/aiQuota.ts
├── TokenGuard.tsx              # Auth0 token 注入 Zustand store 的守卫
└── ui/                         # shadcn/ui 组件库
```

---

## 状态管理（Zustand）

- `src/store/authStore.ts` — 存储 Auth0 JWT token；后续 API 请求从 `useAuthStore.getState().token` 取
- `src/store/languageStore.ts` — 语言切换（`zh` / `en`）
- `src/app/store/mapStore.ts` — 地图状态

---

## 国际化

`src/lib/i18n.ts` — 内置中英文翻译字典，通过 `useTranslation(language)` 使用，支持 `zh` / `en` 两种语言。

---

## HTTP 请求

`src/lib/http.ts` — 封装的 HTTP 客户端，自动从 authStore 注入 Bearer token。
- 收到 401 会先续期登录并重试一次，仍失败才登出；加载失败统一用 `components/LoadError.tsx`
- 看过的行程离线可看：数据用 `lib/offlineTrips.ts` 的 `loadWithOfflineCopy`，页面和脚本由 `public/sw.js` 缓存（只在生产环境注册）
- 编辑器未保存的修改存在本机：`lib/tripDraft.ts`

---

## 主题色

- 用 `brand-50` 到 `brand-950`，色值在 `src/app/globals.css`；不要再写 `purple-*`
- 地图图层等读不到 CSS 变量的地方用 `lib/dayColors.ts` 的 `BRAND_HEX`
- 地点类型（13 种，key 存在数据库里，不能改名）的名称、颜色、图标和 AI 别名都在 `lib/placeTypes.ts`；术语见 `GLOSSARY.md`

---

## 核心业务流程

1. 用户登录（Auth0） → `TokenGuard` 把 token 写入 Zustand store
2. `/createTravelPlan` — Mapbox 地图上添加标记、安排天数 → 保存为 Packet（调 `POST /api/packets`）
3. `/packets` — 列表页：查看 / 编辑 / 分享 / 删除
4. 分享：生成 `shareCode` → `/shared/:shareCode` 无需登录可查看

---

## 分享功能

- `shareType: 'free'` — 已上线，任何人可通过链接查看
- `shareType: 'code_gated'` — 凭码解锁；没有免费分享链接，旧链接会跳到 `/travelPlans/:id`
- 分享方式和分享链接统一在 `components/ShareManagerDialog.tsx`（仅自己可见 / 链接分享 / 免费公开 / 凭码解锁），判断用 `lib/access.ts` 的 `getShareMode`；不要只看 `shareCode`，改成私密后它仍在但链接已失效
- 阅读订阅（`creator_month`）：一个码解锁某位创作者的全部公开路线 30 天，只能查看、不能保存副本；重复兑换顺延
- 平台只售卖积分（积分包 5 / 20 / 60 / 150，约 ¥3.1–¥5.8 / 积分，美元价格单独定，见后端 `CREDIT_PACKS`；1 日码 1、永久卡 6、阅读订阅码 6），路线本身没有价格，不做分成、提现和收款码
- 已分享的计划卡片显示分享方式徽章，浏览次数在分享管理里
- 直接授权：创作者输入对方用户名授权，不需要加好友；每次消耗一张同类型的未使用卡密（余卡为 0 时引导去生码）。好友只是创作者自己的联系人列表

## AI 对话额度

- 每人每天 3 次免费对话，不累计；用完后用 AI 点数，1 积分 = 1000 AI 点数，每轮按实际用量扣点
- 前端只显示「免费剩余次数」「AI 点数」「本次消耗 N 点」，不要出现模型名、厂商、token 单价或加价比例
- 额度接口和兑换在 `lib/aiQuota.ts`；兑换后派发 `ai-quota-changed` 事件，打开的 AI 面板和积分页会刷新

---

## 开发命令

```bash
pnpm dev    # http://localhost:3000
pnpm build
pnpm start
pnpm lint
```

---

## 注意事项

- 使用 **pnpm**，不要用 npm/yarn
- Auth0 token 由 `TokenGuard` 注入，不要直接在组件里调 `getAccessTokenSilently` 而绕过 store
- Mapbox 相关代码集中在 `src/components/mapbox/`
- 后端 API 基础路径：`/api/packets`、`/api/shared`、`/user/profile`

---

## 开发工作流（每个改文件的任务都按此执行）

任务只要会改本仓库的文件（代码、文档、CLAUDE.md 都算），就从第 0 步走到第 6 步；纯问答和只读调研不走。在本仓库里，commit、push 功能分支、建 PR、建 Ticket、在 Ticket 下评论和改状态 label 都已获授权，直接执行，不用先问。始终守住：PR 留给用户合并，push 只推功能分支，从不 force push，从不关闭 Ticket（关闭留给需求方验收）。用户当次说「先别提交」「别建 PR」时，停在那一步。

0. **Ticket**（在动手之前）
   - Ticket 统一放在前端仓库 `usernameisMan/travel-plan` 的 Issues 里，一个 Ticket 对应一个可独立验收的改动，同时改前后端也只有一个 Ticket。术语见前端仓库的 `GLOSSARY.md`，原因见前端仓库的 `docs/adr/0001-tickets-in-frontend-issues.md`。
   - 用户给了编号（如「做 travel-plan#12」）：`gh issue view <N> -R usernameisMan/travel-plan --comments`，读需求和全部评论。
   - 用户没给编号：先 `gh issue create -R usernameisMan/travel-plan` 建一个，正文按「需求」模板的字段写，附上用户原话，开头注明「由实施方代为记录」。
   - 打上 `进行中`：`gh issue edit <N> -R usernameisMan/travel-plan --add-label 进行中 --remove-label 待确认`。
   - 在 Ticket 下发 `## 📋 计划` 评论：理解的需求、实施方案、涉及哪些仓库和文件、疑问。
   - 有疑问（需求有歧义、涉及产品取舍）时，把疑问列在计划里，label 换成 `待确认`（`--add-label 待确认 --remove-label 进行中`），然后停下，告诉用户在等需求方回复；需求方回复后从本步重新读 Ticket。没有疑问就直接往下做。
1. **建 worktree**（在改第一个文件之前）
   - `git fetch origin`，从 `origin/main` 拉分支；分支名 `<type>/<N>-<kebab-描述>`，N 是 Ticket 编号，type 用 feat / fix / chore / docs / refactor，例如 `feat/12-creator-page-share`。
   - worktree 放在两个仓库的公共父目录 `len-travel-plan/.worktrees/<仓库名>/<分支名>`，在主仓库目录执行：
     `git worktree add --no-track -b <分支> ../.worktrees/<仓库名>/<分支> origin/main`
   - 当前会话已在基于最新 `origin/main` 的 worktree 里时，直接复用。
   - 同时改前后端：两个仓库各建一个 worktree，分支名相同。
   - 之后所有编辑都在 worktree 里做。
2. **按功能提交**：一个功能一个 commit。message 用英文 conventional 格式（`feat: ...`），结尾不加 Claude 署名行。不装依赖，也不在本地跑 lint/build，构建交给 Vercel Preview 把关。
3. **merge 远端 main**：`git fetch origin && git merge origin/main`（用 merge）。有冲突时按两边意图合并，提交 merge commit，并记下每个冲突文件的处理方式，写进 PR 正文。只有两边意图互斥、留哪边都会丢掉一方功能时，才停下来问用户。
4. **push 并建 PR**：`git push -u origin <分支>`，然后 `gh pr create --base main`。
   - 正文第一行写 `Ticket: usernameisMan/travel-plan#<N>`。不用 `Closes` / `Fixes`：Ticket 由需求方验收后手动关闭，不随 PR 合并自动关闭。
   - 标题用英文 conventional 格式；正文用中文，写改了什么、怎么在 Vercel Preview 上测、冲突怎么处理的（如有）。
   - 跨仓库时，两个 PR 互相附链接并注明合并顺序（一般先合后端）。前端 Preview 的 `/api` 指向生产后端，依赖新接口的前端改动要等后端上线后才能测，在 PR 里写明。
   - 用 `gh pr checks <PR> --watch` 等 Vercel 构建；失败就修复，重走第 3–4 步，直到构建通过。例外：前端仓库是私有仓库，提交作者不在 Vercel 项目里，Vercel 检查会以 "Git author ... must have access to the project on Vercel" 失败；这种失败与代码无关，不用修，在 PR 正文注明「前端 Preview 被 Vercel 拦截，合并后在 Production 验证」即可。
5. **在 Ticket 下汇报**（构建结束后）
   - `## 🛠 实施结果` 评论：改了什么，附上前后端 PR 链接和合并顺序。
   - `## 🧪 测试结果` 评论：Vercel 构建结果（前端被拦截时写明）、自己验证了什么、给需求方的验收步骤（合并上线后在 Production 上怎么操作、看到什么算对）；最后附上合并后改状态的命令 `gh issue edit <N> -R usernameisMan/travel-plan --add-label 待验收 --remove-label 进行中`。
6. **清理**：在主仓库目录执行 `git worktree remove ../.worktrees/<仓库名>/<分支>` 和 `git branch -D <分支>`（只删本地分支，远端分支留给 PR）。

完成标准：Ticket 下有计划、实施结果、测试结果三条评论，PR 已建好，Vercel 构建通过（前端被拦截时除外），worktree 和本地分支已删除，并把 Ticket 和 PR 链接发给用户。

- **PR 合并后**：用户说「#N 合并了」时，把 Ticket 的 label 从 `进行中` 换成 `待验收`，不关闭 Ticket。
- **验收没过**（需求方在 Ticket 下留言，Ticket 仍开着）：在同一个 Ticket 下继续，从第 0 步读新评论、发新的计划；原 PR 已合并就开新分支和新 PR，未合并就按下一条处理。Ticket 关闭后再提的修改，开新 Ticket，并在正文里链接原 Ticket。
- **PR 建好后还要改**：PR 未合并时，`git fetch origin` 后用 `git worktree add -b <分支> ../.worktrees/<仓库名>/<分支> origin/<分支>` 重建 worktree，提交后重走第 3–6 步，push 到同一分支，不新建 PR。PR 已合并或关闭时，按新任务从第 0 步开始。
- **任务没做完**（被叫停，或在等用户 / 需求方回答）：保留 worktree，下次接着用；清理只在 PR 建好之后做。
- `dev` 分支已停用（保留不删）；线上测试用每个 PR 的 Vercel Preview，`main` 部署到 Production。
