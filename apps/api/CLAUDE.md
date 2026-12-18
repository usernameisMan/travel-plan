# PlanPinGo — 后端项目总览

旅行计划 Web 应用 **PlanPinGo** 的 Express.js 后端，部署在 Vercel（serverless）。

对应前端：`../travel-plan/`（Next.js 14，App Router）

---

## 技术栈

| 依赖 | 说明 |
|------|------|
| Express.js 5 | HTTP 框架 |
| TypeORM 0.3 | ORM |
| PostgreSQL | 数据库（`pg` 驱动） |
| Auth0 JWT | `express-oauth2-jwt-bearer` 验证 token |
| class-validator | DTO 校验 |
| TypeScript 5 | |
| pnpm | 包管理器（不要用 npm/yarn） |
| Vercel | 部署平台（`vercel.json` 配置） |

---

## 目录结构

```
api/
├── index.ts              # 入口：Express app、中间件注册、路由挂载
├── packets.ts            # /api/packets 路由
├── shared.ts             # /api/shared 路由（公开，无需认证）
├── marketplace.ts        # /api/marketplace 路由（精选路线列表、详情、收藏、保存副本）
├── creator.ts            # 积分、Creem、生码、兑换、评价、创作者资料
├── grants.ts             # 用户名、好友、创作者直接授权（消耗未使用的卡密）
├── ai.ts                 # AI 对话（SSE）、AI 额度查询、积分兑换 AI 点数
├── uploads.ts            # 地点照片上传
├── places.ts             # 编辑器地点搜索（高德输入提示，返回 WGS-84）
└── middleware/
    ├── auth.ts           # Auth0 checkJwt + extractUser + handleAuthError
    ├── logging.ts        # 请求/错误日志中间件
    └── validation.ts     # DTO 校验中间件

lib/
├── data-source.ts        # TypeORM DataSource 配置与初始化
├── access.ts             # 谁能看、谁能保存副本：统一用 resolveRouteAccess
├── creators.ts           # 创作者公开 ID、名字和阅读订阅查询
├── contact.ts            # 创作者联系方式：保存时清洗（sanitizeContact），未登录不返回（visibleContact）
├── user-accounts.ts      # 用户名：首次请求时自动分配，可修改，按用户名精确查找
├── ai-billing.ts         # AI 计费：每日免费次数、AI 点数钱包、按 token 成本扣点
├── gcj.ts                # WGS-84 与 GCJ-02（高德）坐标互转，route.ts 和 places.ts 共用
├── photo-storage.ts      # 图片存储：七牛云 Kodo 新加坡区域（as0），所有图片都存这里
├── creator-tables.ts     # 积分、解锁码、评价等表的建表语句（首次请求时执行）
├── entities/             # TypeORM 实体
└── dto/                  # Data Transfer Objects（class-validator）
```

---

## 数据库实体（`lib/entities/`）

| 实体 | 数据库表 | 说明 |
|------|----------|------|
| `Packet` | `packet` | 旅行计划主体 |
| `ItineraryDay` | — | 行程天数 |
| `Marker` | — | 地图标记点 |
| `User` | — | 用户信息 |
| `Orders` | — | 订单 |
| `PacketFavorites` | — | 收藏 |
| `PacketPurchase` | — | 购买记录 |
| `PacketShareAccess` | — | 分享访问权限 |
| `PaymentLog` | — | 支付日志 |
| `RefundLog` | — | 退款日志 |
| `SellerPayout` | — | 卖家结算 |

**Packet 分享字段**：`shareCode`（唯一）、`shareType`（`'private'`/`'free'`/`'code_gated'`）、`shareViews`、`shareEnabledAt`

实体字段命名：数据库列名用 snake_case，TypeScript 属性用 camelCase（TypeORM `@Column({ name: 'snake_case' })` 映射）。

---

## API 路由

```
公开路由（无需认证）：
  GET  /api/shared/:shareCode      # 访问公开分享的计划（凭码路线返回 403 CODE_GATED）
  GET  /api/marketplace            # 精选路线列表
  GET  /api/marketplace/:id        # 路线详情（未解锁时不返回站点内容）
  GET  /api/marketplace/creators/:creatorId # 创作者主页：名片和全部公开路线
  GET  /api/marketplace/:id/extras # 路线评价和创作者名片
  # 以上精选路线 / 创作者接口：联系方式（creatorContact / contactInfo）只返回给登录用户，未登录时为空并带 contactRequiresLogin: true
  GET  /api/credits/packs          # 积分包、每种码消耗的积分、支付是否开通（missingConfig 列出缺少的变量）
  POST /api/payments/creem/webhook # Creem 回调，验签后发放积分

认证路由（需 Bearer JWT）：
  GET    /api/packets              # 当前用户的计划列表；redeemed 是凭码解锁、仍在有效期内的他人路线（带 creator）；复制来的路线带 copiedFrom（原标题和创作者），副本标题与原路线相同、不加后缀
  POST   /api/packets              # 创建新计划
  GET    /api/packets/:id          # 计划详情
  PUT    /api/packets/:id          # 更新计划
  DELETE /api/packets/:id          # 删除计划
  POST   /api/packets/:id/share    # 启用分享（body: { shareType: 'free' }）
  DELETE /api/packets/:id/share    # 停止分享
  PATCH  /api/packets/:id/publish  # 访问权限（publishMode: private | free | code_gated）；可带 name 顺便改标题（分享弹窗给副本改名用）
  GET    /api/credits/me                 # 积分余额和记录
  POST   /api/credits/creem-checkout     # 购买积分包（body: { packId, locale: zh | en }），预填买家邮箱，结账页语言跟随 locale
  POST   /api/credits/orders/:id/resume  # 继续支付本人待支付的积分订单（body: { locale }）：按同一积分包新建订单和结账页，旧订单标为 cancelled
  DELETE /api/credits/orders/:id         # 删除本人待支付的积分订单：标为 cancelled（不物理删除），活动列表不再返回；之后若仍付款，webhook 照常发放积分
  GET    /api/creator/dashboard          # 解锁码管理页数据
  GET    /api/creator/guides/:id/codes   # 路线的解锁码
  POST   /api/creator/guides/:id/codes   # 批量生码 1–200 个，积分不足返回 402
  GET    /api/creator/subscription-codes # 阅读订阅码
  POST   /api/creator/subscription-codes # 批量生成阅读订阅码，没有公开的凭码路线时返回 409
  GET    /api/creator/profile            # 创作者名片
  GET    /api/marketplace/my/subscriptions # 我订阅的创作者和到期时间
  POST   /api/redeem                     # 兑换解锁码（单事务）
  GET    /api/me/activity                # 积分订单与兑换记录
  GET    /api/me/account                 # 我的用户名（没有就自动分配）
  PUT    /api/me/account                 # 修改用户名（2–20 位字母/数字/下划线/中文，重名返回 409）
  GET    /api/users/lookup?username=     # 按用户名精确查找
  GET    /api/friends                    # 我的好友（单向联系人，对方不需要同意）
  POST   /api/friends                    # 加好友（body: { username }）
  DELETE /api/friends/:username          # 删除好友
  GET    /api/creator/grants             # 授权记录 + 余卡（每条路线、每种类型的未使用卡密数）
  POST   /api/creator/grants             # 直接授权（body: { username, passType, packetId? }），消耗一张未使用的卡密，没有余卡返回 409 NO_CODES_LEFT
  POST   /api/ai/chat                    # AI 对话（SSE）；额度用完返回 error 事件 402 AI_QUOTA_EXHAUSTED，成功时 done 前有 usage 事件
  GET    /api/ai/quota                   # 今日免费剩余次数、AI 点数、积分余额
  POST   /api/ai/exchange                # 积分兑换 AI 点数（body: { credits }，1 积分 = 1000 点）
  GET    /api/places/search?keywords=&lng=&lat=  # 编辑器地点搜索（高德输入提示，最多 8 条），返回 WGS-84 坐标、地址和高德 typecode；lng/lat 用来优先附近结果
  GET    /api/uploads/config             # 照片存储是否已开通（missingConfig 列出缺少的变量）
  POST   /api/uploads/photos             # 上传一张地点照片（body: { image: dataURL }），返回公开地址
  GET    /user/profile             # 当前用户信息
```

---

## 认证

- 中间件顺序：`checkJwt` → `extractUser` → `handleAuthError`
- 路由中取用户：`req.user?.sub`（Auth0 用户 ID）、`req.user?.email`
- `/api/shared` 路由在认证中间件之前注册，无需 token

---

## 环境变量（`.env`）

```env
AUTH0_AUDIENCE=
AUTH0_ISSUER_BASE_URL=
DATABASE_URL=          # PostgreSQL 连接串
AI_VISION_MODEL=       # 识别聊天图片的模型，必须支持图片；留空用 AI_MODEL
AI_VISION_API_KEY=     # 留空用 OPENAI_API_KEY
AI_VISION_BASE_URL=    # 留空用 OPENAI_BASE_URL
QINIU_ACCESS_KEY=      # 七牛云 AccessKey；四个 QINIU_ 变量缺任何一个，前端都会隐藏照片上传
QINIU_SECRET_KEY=      # 七牛云 SecretKey
QINIU_BUCKET=          # 新加坡区域的公开空间名称
QINIU_DOMAIN=          # 空间绑定的访问域名，必须支持 HTTPS
CREEM_API_KEY=         # 与 CREEM_WEBHOOK_SECRET 都配置后才开放购买
CREEM_WEBHOOK_SECRET=  # webhook 验签密钥，积分由 webhook 发放
CNY_TO_USD_RATE=7.2    # 只用于折算改价前旧订单的美元金额；积分包的人民币和美元价格都在 CREDIT_PACKS 里写死
AI_PRICE_INPUT_PER_M=2        # AI 计费：模型高峰时段每百万 token 价格（元），默认是当前对话模型的官方价
AI_PRICE_CACHE_HIT_PER_M=0.04 # 缓存命中的输入
AI_PRICE_OUTPUT_PER_M=8       # 输出
AI_VISION_PRICE_INPUT_PER_M=  # 识图模型的三项价格（AI_VISION_PRICE_CACHE_HIT_PER_M / _INPUT_ / _OUTPUT_），留空沿用对话模型
AI_BILLING_MARKUP=0.15        # 在 token 成本上加的比例，只在后端，不能返回给前端
AI_CNY_PER_CREDIT=3.06        # 换算 AI 点数时 1 积分算多少元；取最便宜积分包的单价，保证任何买家都至少有这个加价
```

---

## 开发命令

```bash
pnpm dev    # ts-node api/index.ts，端口 3000
pnpm build  # tsc 编译到 dist/
pnpm start  # node dist/api/index.js
```

---

## 注意事项

- 使用 **pnpm**，不要用 npm/yarn
- 新增实体后需在 `lib/data-source.ts` 的 `entities` 数组中注册
- DTO 校验通过 `api/middleware/validation.ts` 中的 `validateDto` 工具函数触发
- 积分只有一种：1 日码消耗 1 积分，永久卡和阅读订阅码各消耗 6 积分（`CODE_CREDIT_COST`）。余额存在 `day_credits` 列，旧的 `perm_credits` 在首次读取时按 1:6 折算
- 平台只售卖积分；路线没有价格，不做分成、提现和收款码
- 凭码路线（`code_gated`）不能有免费分享链接；返回内容前先用 `lib/access.ts` 判断权限
- 阅读订阅存在 `creator_subscriptions`，只覆盖该创作者的公开路线；订阅码的 `guide_redeem_codes.packet_id` 为空
- 公开接口不要返回 Auth0 用户 ID，用 `getCreatorPublicId` 生成的 ID 代替
- 直接授权不另扣积分，而是消耗创作者一张未使用的同类卡密，走和兑换完全相同的 `redeemCode`；所以对方的「已兑换路线」和阅读订阅照常出现
- AI 对话：每人每天（北京时间）3 次免费，不累计；之后每轮按实际 token 成本 ×（1 + `AI_BILLING_MARKUP`）换算成 AI 点数扣除，空闲时段按官方半价计算。付费轮开始时先预扣最多 300 点，结束时多退少补（余额扣到 0 为止），防止并发请求绕过余额检查。出错且用户什么都没收到（回复、路线、识图文字都没有）的一轮不计次、不扣点。成本明细记在 `ai_usage_logs`
- 不要在任何返回给前端的内容里出现模型名、厂商、token 单价或加价比例；系统提示词也要求模型不透露身份

---

## 开发工作流（每个改文件的任务都按此执行）

任务只要会改本仓库的文件（代码、文档、CLAUDE.md 都算），就从第 0 步走到第 6 步；纯问答和只读调研不走。在本仓库里，commit、push 功能分支、建 PR、建 Ticket、在 Ticket 下评论和改状态 label 都已获授权，直接执行，不用先问。始终守住：PR 留给用户合并，push 只推功能分支，从不 force push，从不关闭 Ticket（关闭留给需求方验收）。用户当次说「先别提交」「别建 PR」时，停在那一步。

0. **Ticket**（在动手之前）
   - Ticket 统一放在前端仓库 `usernameisMan/travel-plan` 的 Issues 里（本仓库的改动也一样，不在本仓库建 issue），一个 Ticket 对应一个可独立验收的改动，同时改前后端也只有一个 Ticket。术语见前端仓库的 `GLOSSARY.md`，原因见前端仓库的 `docs/adr/0001-tickets-in-frontend-issues.md`。定时自动检测 Ticket 的规则见前端仓库 `CLAUDE.md` 的「自动检测」小节。
   - 用户给了编号（如「做 travel-plan#12」）：`gh issue view <N> -R usernameisMan/travel-plan --comments`，读需求和全部评论。如果它已带 `进行中`，说明自动检测的运行或别的 session 可能正在做：先停下告诉用户，用户确认接手后再继续。
   - 用户没给编号：用 `gh issue create -R usernameisMan/travel-plan --label 进行中` 建一个（建的同时打上 `进行中`，免得被自动检测抢走），正文按「需求」模板的字段写，附上用户原话，开头注明「由实施方代为记录」。
   - 已有的 Ticket 打上 `进行中`：`gh issue edit <N> -R usernameisMan/travel-plan --add-label 进行中 --remove-label 待确认 --remove-label 待验收`（从 `待确认` 或 `待验收` 回来都适用）。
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
   - `## 🧪 测试结果` 评论：Vercel 构建结果（前端被拦截时写明）、自己验证了什么、给需求方的验收步骤（合并上线后在 Production 上怎么操作、看到什么算对）。
6. **清理**：在主仓库目录执行 `git worktree remove ../.worktrees/<仓库名>/<分支>` 和 `git branch -D <分支>`（只删本地分支，远端分支留给 PR）。

完成标准：Ticket 下有计划、实施结果、测试结果三条评论，PR 已建好，Vercel 构建通过（前端被拦截时除外），worktree 和本地分支已删除，并把 Ticket 和 PR 链接发给用户。

- **PR 合并后**：自动检测会把关联 PR 全部合并的 Ticket 改成 `待验收`；用户说「#N 合并了」时也可以立即改（`--add-label 待验收 --remove-label 进行中`）。不关闭 Ticket。
- **验收没过**（需求方在 Ticket 下留言，Ticket 仍开着）：在同一个 Ticket 下继续，从第 0 步读新评论、发新的计划；原 PR 已合并就开新分支和新 PR，未合并就按下一条处理。Ticket 关闭后再提的修改，开新 Ticket，并在正文里链接原 Ticket。
- **PR 建好后还要改**：PR 未合并时，`git fetch origin` 后用 `git worktree add -b <分支> ../.worktrees/<仓库名>/<分支> origin/<分支>` 重建 worktree，提交后重走第 3–6 步，push 到同一分支，不新建 PR。PR 已合并或关闭时，按新任务从第 0 步开始。
- **任务没做完**（被叫停，或在等用户 / 需求方回答）：保留 worktree，下次接着用；清理只在 PR 建好之后做。
- `dev` 分支已停用（保留不删）；线上测试用每个 PR 的 Vercel Preview，`main` 部署到 Production。
