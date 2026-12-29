# PlanPinGo — 后端项目总览

旅行计划 Web 应用 **PlanPinGo** 的 Express.js 后端，部署在 Vercel（serverless）。

monorepo 的 `apps/api`；前端在 `../web/`。仓库级说明（项目概况、前后端契约、开发工作流）见根目录 `AGENTS.md`，先读它。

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
| pnpm 10 | 包管理器（不要用 npm/yarn），版本由 `package.json` 的 `packageManager` 固定 |
| Vercel | 部署平台（`vercel.json` 配置） |

---

## 目录结构

Vercel 入口是 `apps/api/index.ts`（只转出 `api/index.ts` 的 app），必须和 `package.json` 放在同一层：`@vercel/node` 在入口文件所在目录执行 `pnpm install`，入口放进子目录就一个依赖都装不上，函数启动即崩溃（travel-plan#207）。`package.json` 的 `packageManager` 固定用 pnpm 10：不写时 Vercel 按项目创建时间选 pnpm 9，而 pnpm 9 在 workspace 里遇到「构建缓存有 `node_modules`、没有 pnpm store」会报 `ENOENT ...-index.json`、退出码 254（travel-plan#194 的报错）。

```
api/
├── index.ts              # Express app、中间件注册、路由挂载（Vercel 入口是上一级的 index.ts，见下）
├── packets.ts            # /api/packets 路由
├── shared.ts             # /api/shared 路由（公开，无需认证）
├── marketplace.ts        # /api/marketplace 路由（精选路线列表、详情、收藏、保存副本）
├── creator.ts            # 积分、Creem / 支付宝（虎皮椒）、生码、兑换、评价、创作者资料
├── grants.ts             # 用户名、好友、创作者直接授权（消耗未使用的卡密）
├── ai.ts                 # AI 对话（SSE）、AI 额度查询、积分兑换 AI 点数
├── uploads.ts            # 地点照片上传
├── places.ts             # 编辑器地点搜索（高德输入提示，返回 WGS-84）
├── route.ts              # 两点之间的公交路线（高德），返回 WGS-84 折线
├── admin.ts              # /api/admin 管理后台接口（见「管理后台」）
├── feedback.ts           # /api/feedback 用户反馈（提交、我的反馈）
├── referrals.ts          # /api/referrals 邀请好友（绑定邀请人、我的邀请数据）
├── announcements.ts      # /api/announcements 公告（当前公告、标记已读；发布和撤下在 admin.ts）
├── stamps.ts             # /api/stamps 读者给站点盖的「到过」章
├── wechat.ts             # /api/wechat 微信小程序登录、把微信绑定到已有账号
├── auth.ts               # /api/auth 手机号登录（网站和小程序）、用户名密码登录（小程序）、会话续期
└── middleware/
    ├── auth.ts           # checkSignedIn（Auth0 或自己的会话）、checkJwt（只认 Auth0）、extractUser、handleAuthError
    ├── admin.ts          # 后台 token 签发和校验（requireAdmin / requireSuperAdmin）
    ├── logging.ts        # 请求/错误日志中间件
    └── validation.ts     # DTO 校验中间件

lib/
├── data-source.ts        # TypeORM DataSource 配置与初始化
├── access.ts             # 谁能看、谁能保存副本：统一用 resolveRouteAccess
├── creators.ts           # 创作者公开 ID、名字和阅读订阅查询
├── contact.ts            # 创作者联系方式：保存时清洗（sanitizeContact），未登录不返回（visibleContact）
├── referrals.ts          # 邀请好友：绑定、判断是否完成攻略、给邀请人发积分（见「邀请好友」）
├── user-accounts.ts      # 用户名（首次请求时自动分配，可修改）、数字用户 ID、昵称、Auth0 资料镜像
├── user-sessions.ts      # 自己签发的登录会话（微信小程序和网站的手机号登录用）：生成、校验、查到对应账号
├── account-merge.ts      # 两个账号合并：带用户 ID 的表的清单和合并规则（后台账号迁移、小程序绑定共用）
├── account-binding.ts    # 微信绑定到已有账号、解除绑定
├── passwords.ts          # 小程序登录密码：scrypt 哈希、设置、核对
├── aliyun-sms.ts         # 阿里云短信认证：请求签名、发码、核对（验证码由阿里云生成，我们看不到也不存）
├── phone-limits.ts       # 手机号和 IP 的哈希、发送和输错次数的限制
├── ai-billing.ts         # AI 计费：每日免费次数、AI 点数钱包、按 token 成本扣点
├── xunhupay.ts           # 虎皮椒支付宝：签名、验签、发起付款、查询订单
├── test-payment.ts       # 临时（travel-plan#242）：0.01 元测试支付的定义和「每账号一次」的判断
├── gcj.ts                # WGS-84 与 GCJ-02（高德）坐标互转，route.ts 和 places.ts 共用
├── photo-storage.ts      # 图片存储：七牛云 Kodo 新加坡区域（as0），所有图片都存这里
├── creator-tables.ts     # 实体表 + 积分、解锁码、评价等表的建表语句（首次请求时执行）
├── entities/             # TypeORM 实体
└── dto/                  # Data Transfer Objects（class-validator）
```

---

## 数据库实体（`lib/entities/`）

| 实体 | 数据库表 | 说明 |
|------|----------|------|
| `Packet` | `packet` | 旅行计划主体 |
| `ItineraryDay` | `itinerary_day` | 行程天数 |
| `Marker` | `marker` | 地图标记点 |
| `User` | `user` | 旧的用户表（用户名在 `user_accounts`） |
| `Orders` | `orders` | 订单 |
| `PacketFavorites` | `packet_favorites` | 收藏 |
| `PacketPurchase` | `packet_purchase` | 购买记录 |
| `PacketShareAccess` | `packet_share_access` | 免费分享每次被打开的记录 |
| `PaymentLog` | `payment_log` | 支付日志 |
| `RefundLog` | `refund_log` | 退款日志 |
| `SellerPayout` | `seller_payout` | 卖家结算 |

**Packet 分享字段**：`shareCode`（唯一）、`shareType`（`'private'`/`'free'`/`'code_gated'`）、`shareViews`、`shareEnabledAt`、`shareModeChangedAt`（上次改成免费公开或凭码解锁的时间，用于 2 小时冷却；空 = 不受限制）

**Packet 强制下架**：`adminDisabledAt`（实体里只有这一列，会返回给作者）；原因和操作人在 `admin_disabled_reason`、`admin_disabled_by`，只用原生 SQL 读，不返回给作者。判断统一用 `lib/access.ts` 的 `isAdminDisabled`。

实体字段命名：数据库列名用 snake_case，TypeScript 属性用 camelCase（TypeORM `@Column({ name: 'snake_case' })` 映射）。

`User`、`PaymentLog`、`RefundLog`、`SellerPayout` 在 `api/` 里找不到使用处，是旧的分成和收款模型留下的，不要在它们上面加新功能。

**容易踩的坑**
- `itinerary_day.packet_id`、`marker.packet_id`、`packet_favorites.packet_id`、`packet_purchase.item_id` 是 **text**，而 `packet.id` 是 integer；写原生 SQL 关联时要 `::text` / `::int`。
- 没有迁移（没有 `lib/migrations/`，`synchronize: false`）。空库首次请求时，`lib/creator-tables.ts` 里的 `ensureCreatorTables()` 会自动建出全部表（11 张实体表 + 下面的辅助表）。新表、新列都写成幂等的 `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` 放进去；改实体字段时要同步改那里建表语句里的列。
- TypeORM 的 `query()` 对 `UPDATE` / `DELETE ... RETURNING` 返回 `[行数组, 影响行数]`，对 `SELECT` / `INSERT ... RETURNING` 直接返回行数组；解构时不要弄混。
- 生产环境连库开 SSL（`rejectUnauthorized: false`）。

**`lib/creator-tables.ts` 建的表**（下面这些没有 TypeORM 实体，用原生 SQL 读写；另含 11 张实体表的建表语句）

| 表 | 内容 |
|----|------|
| `guide_redeem_codes` | 分享码；`pass_type` 区分码型，阅读订阅码的 `packet_id` 为空 |
| `creator_subscriptions` | 读者对创作者的阅读订阅和到期时间 |
| `user_code_credits` | 积分余额（`day_credits`；旧列 `perm_credits` 按 1:6 折算） |
| `credit_transactions` | 积分流水（购买、生码扣减等） |
| `packet_contacts` | 每条路线的创作者联系方式 |
| `guide_reviews` | 路线评价（1–5 分） |
| `creator_profiles` | 创作者名片（简介、联系方式） |
| `creem_saas_product_cache` | 积分包对应的 Creem 商品缓存 |
| `guide_clone_logs` | 保存副本记录，用于 `copiedFrom`；`source_type = 'redeem'` 是兑换永久卡时自动生成的副本 |
| `quick_markers` | 用户的快捷标记点 |
| `user_accounts` | 用户名（唯一性靠 `username_lower`）；`uid` 是我们自己的数字用户 ID（序列 `user_accounts_uid_seq`，从 100001 起，建列时已有账号按注册时间补号），对外显示、不可改。其他表的 `user_id` 目前仍是 Auth0 sub，靠这张表对应 |
| `user_identities` | 登录身份镜像：`uid`、`provider`（`auth0`，或微信小程序的 `wechat_mp`，后者的 `provider_user_id` 是 openid，不能返回给任何接口；或手机号登录的 `phone`，`provider_user_id` 是号码的带密钥哈希；或小程序登录密码的 `password`，哈希在 `secret_hash` 列，不能返回给任何接口）+ `provider_user_id`（唯一）、`connection`（sub 的前缀，如 `google-oauth2`）、`email`、`email_verified`、`name`、`nickname`、`picture`、`profile`（/userinfo 原始 JSON）、`last_login_at`、`synced_at`。邮箱只给管理后台，不返回给前台接口 |
| `user_friends` | 单向好友 |
| `creator_grants` | 直接授权记录，每条对应消耗的一张卡密（`code_id`） |
| `ai_daily_usage` | 每人每天已用的免费 AI 次数 |
| `ai_wallets` | AI 点数钱包 |
| `ai_usage_logs` | 每轮 AI 对话的 token、成本和扣点 |
| `packet_purchase.access_expires_at` | 补到实体表上的列：凭码解锁的到期时间 |
| `packet.admin_disabled_*` | 补到实体表上的列：管理员强制下架的时间、原因、操作人 |
| `phone_code_events` | 短信登录的发送和核对记录，只用来限次数：`kind`（`send` / `check`）、`phone_hash`、`ip_hash`；超过一天的在下次发送时删除 |
| `login_sessions` | 自己签发的登录会话：`token_hash`（主键）、`identity_id`（`user_identities.id`）、`expires_at`；过期的在下次有人登录时删除。丢了这张表，用户重新登录即可 |
| `app_secrets` | 程序自己生成的密钥（`name`、`value`），目前只有手机号哈希的 `phone_hash`；任何接口都不能返回它，迁移数据库时必须一起带走 |
| `admin_users` | 管理员名单：`email_lower`、`user_id`（首次登录时绑定 Auth0 sub）、`role`（`super` / `admin`） |
| `admin_audit_log` | 管理后台的每一次写操作（谁、什么、改前改后、原因） |
| `user_referrals` | 邀请关系：`invitee_user_id`（主键，一个账号只绑定一次）、`inviter_user_id`、`created_at`（绑定时间）、`rewarded_at`（达成条件的时间）、`reward_credits`（发了几积分，到月上限时为 0）、`pending_reason`（`email_unverified` / `monthly_cap`） |
| `user_feedback` | 用户反馈：`content`、`page_path`（提交时所在页面的路径）、`status`（`open` 待处理 / `accepted` 已受理 / `resolved` 已解决）、受理和解决时间、`updated_by`（操作的管理员邮箱）。部分唯一索引 `user_feedback_one_unresolved_idx` 保证每人最多一条未解决（非 `resolved`）的反馈 |
| `announcements` | 公告，每次发布新增一行，`id` 就是版本号，内容不原地修改；`withdrawn_at` 不为空 = 已撤下。只展示 `id` 最大的一行，它被撤下后不展示任何公告（旧版本不恢复） |
| `announcement_reads` | 每个登录用户已读到的最新公告版本（`user_id` 主键、`version`）；未登录访客的已读只存在浏览器里 |
| `route_stamps` | 读者的「到过」章：每人每条路线一行（主键 `packet_id` + `user_id`），`stop_ids` 是盖过章的 `marker.id` 数组；写入时只保留路线里还有的站点，删除路线时一起删 |

---

## API 路由

```
公开路由（无需认证）：
  GET  /api/shared/:shareCode      # 访问公开分享的计划：只放行免费公开（isPublic 且非凭码）的路线；凭码路线返回 403 CODE_GATED，未公开的（含旧的「链接分享」）返回 404
  GET  /api/marketplace            # 精选路线列表（q、price=free|code_gated、sort=newest|popular|most_redeemed）；可选分页 limit（1–50）+ offset，带 limit 时只返回这一页，外加 total、offset、hasMore、nextOffset；不带 limit 返回全部（hasMore: false）
  GET  /api/marketplace/:id        # 路线详情（未解锁时不返回站点内容）
  GET  /api/marketplace/creators/:creatorId # 创作者主页：名片和全部公开路线
  GET  /api/marketplace/:id/extras # 路线评价和创作者名片
  GET  /api/announcements/current  # 当前公告 { version, titleZh, contentZh, titleEn, contentEn, publishedAt, read }，没有或已撤下时 data 为 null；英文没填时为 null；read 只对登录用户有意义，未登录恒为 false
  # 以上精选路线 / 创作者接口：联系方式（creatorContact / contactInfo）只返回给登录用户，未登录时为空并带 contactRequiresLogin: true
  GET  /api/credits/packs          # 积分包、每种码消耗的积分（codeCosts，含已下架的码型）、还能生成的码型（mintablePassTypes，目前只有 7day）、支付是否开通（missingConfig 列出缺少的变量）；alipayEnabled / alipayMissingConfig 是虎皮椒支付宝；maxPacksPerOrder 是一单最多买几份；testPack 是 0.01 元测试支付（临时），支付宝没开通时为 null
  POST /api/payments/creem/webhook # Creem 回调，验签后发放积分
  POST /api/payments/xunhupay/notify # 虎皮椒支付宝异步通知（表单），验签、核对 appid 和金额后发放积分，回纯文本 success；退款状态只记日志
  POST /api/wechat/session         # 微信小程序登录（body: { code }，来自 wx.login），返回 { token, expiresAt }，第一次登录自动建账号；没配环境变量返回 503 WECHAT_NOT_CONFIGURED，code 无效 400 INVALID_CODE，微信接口不可用 502 UNAVAILABLE
  POST /api/auth/phone/code        # 网站手机号登录：发验证码（body: { phone }，中国大陆 11 位），返回 { retryAfter（秒）, signName（短信签名，前端用来提示短信由谁代发） }；没配环境变量返回 503 SMS_NOT_CONFIGURED（missingConfig 列出缺少的变量），另有 400 INVALID_PHONE、429 CODE_TOO_SOON（带 retryAfter）/ PHONE_LIMIT / BURST_LIMIT / SITE_LIMIT、502 SMS_UNAVAILABLE
  POST /api/auth/phone/session     # 核对验证码并登录（body: { phone, code }），返回 { token, expiresAt, user: { sub, name } }，第一次登录自动建账号；400 INVALID_CODE、429 TOO_MANY_CHECKS
  POST /api/auth/password/session  # 用户名 + 小程序登录密码（body: { username, password }），返回同上；用户名不存在、没设密码、密码错都是 400 WRONG_PASSWORD，429 TOO_MANY_CHECKS
  POST /api/wechat/bind            # 带要绑定的账号的 token，body: { code }（wx.login）；返回 { token, expiresAt, outcome: linked | merged | switched }，原 token 作废。规则见「认证」
  POST /api/auth/session/renew     # 用还有效的会话换一个新的 30 天会话，返回同上；失效返回 401 SESSION_INVALID
  POST /api/route/transit          # 两点间公交路线（body: { origin: {lng, lat}, destination: {lng, lat} }，WGS-84），走高德，返回 WGS-84 折线；没配 AMAP_MAPS_API_KEY 返回 503

认证路由（需 Bearer token：Auth0 的 JWT，或 /api/wechat/session、/api/auth/phone/session 签发的会话）：
  GET    /api/packets              # 当前用户的计划列表；redeemed 是凭码解锁、仍在有效期内的他人路线（带 creator）；复制来的路线带 copiedFrom（原标题和创作者），副本标题与原路线相同、不加后缀
  POST   /api/packets              # 创建新计划；dayNumber 按数组顺序重写为 1..n，客户端传的 day 被忽略
  GET    /api/packets/:id          # 计划详情
  PUT    /api/packets/:id          # 更新计划：全量差异同步，带已有 id 的 day/marker 保留原 id，请求里没出现的 day/marker 会被删除
  POST   /api/packets/clone/:shareCode # 从免费分享链接保存一份副本到自己的路线（同样只限免费公开的路线）
  DELETE /api/packets/:id          # 删除计划
  POST   /api/packets/:id/share    # 启用分享（body: { shareType: 'free' }，只接受 'free'）；只对免费公开的路线可用（私密路线返回 409，「链接分享」已取消）；已有分享码时沿用原码和浏览数
  DELETE /api/packets/:id/share    # 停止分享；不会把 code_gated 改回 private
  PATCH  /api/packets/:id/publish  # 访问权限（publishMode: private | free | code_gated）；可带 name 顺便改标题（分享弹窗给副本改名用）。改成免费公开或凭码解锁后 2 小时内不能再改成另一种公开方式（返回 429 { code: 'SHARE_MODE_COOLDOWN', retryAt }，整个请求不生效）；改回私密随时可以，但不重置冷却；访问方式不变时简介等照常保存
  GET    /api/credits/me                 # 积分余额和记录；testPackUsed 表示这个账号已经付过 0.01 元测试支付（临时）
  POST   /api/credits/checkout         # 购买积分包（body: { packId, locale: zh | en, quantity? }，quantity 是份数，不传为 1，超出 1–maxPacksPerOrder 返回 400）：locale 是 zh 且配了虎皮椒时走支付宝（人民币，订单号 ALI-），否则走 Creem（美元，订单号 CRD-）。返回 provider: alipay | creem 和 url；支付宝另有 qrcodeUrl（电脑扫码用，url 只给手机用）。packId 是 test_pack 时（临时）：不能走支付宝返回 400 TEST_PACK_ALIPAY_ONLY，已付过返回 409 TEST_PACK_USED；/orders/:id/resume 同样
  POST   /api/credits/creem-checkout     # 旧接口，只走 Creem（body: { packId, locale }），预填买家邮箱，结账页语言跟随 locale
  POST   /api/credits/orders/:id/resume  # 继续支付本人待支付的积分订单（body: { locale }）：按同一积分包和份数、按 locale 选渠道新建订单，返回同 /credits/checkout，旧订单标为 cancelled
  POST   /api/credits/orders/:id/sync    # 本人支付宝订单向虎皮椒查询一次，已付款就发放积分；返回 { orderId, status }（扫码弹窗轮询、付款跳回时调用，兜底异步通知）
  DELETE /api/credits/orders/:id         # 删除本人待支付的积分订单：标为 cancelled（不物理删除），活动列表不再返回；之后若仍付款，webhook 照常发放积分
  GET    /api/creator/dashboard          # 解锁码管理页数据
  GET    /api/creator/guides/:id/codes   # 路线的解锁码
  POST   /api/creator/guides/:id/codes   # 批量开通 7 天权限码 1–200 个（body: { passType: "7day", count, note }；旧前端传的 "1day" 按 7day 处理），permanent 等已下架码型返回 410 PASS_TYPE_RETIRED，积分不足返回 402
  GET    /api/creator/subscription-codes # 阅读订阅码
  POST   /api/creator/subscription-codes # 已下架，一律返回 410 PASS_TYPE_RETIRED；已生成的阅读订阅码照常可兑换
  GET    /api/creator/profile            # 创作者名片
  GET    /api/marketplace/my/subscriptions # 我订阅的创作者和到期时间
  POST   /api/redeem                     # 兑换解锁码（单事务）
  GET    /api/me/activity                # 积分订单与兑换记录
  GET    /api/me/account                 # { uid, username, displayName, providerName }：用户 ID、用户名（没有就自动分配）、可编辑的昵称（= creator_profiles.display_name，没设为空）、登录方式给的名字（像邮箱时为空）；另有 signIns：能登录这个账号的方式（auth0 / phone / password / wechat_mp）
  PUT    /api/me/account                 # body 可带 username 和 / 或 displayName，返回同 GET。username 2–20 位字母/数字/下划线/中文，重名返回 409；displayName 0–40 字，空 = 清除（和创作者中心「昵称」是同一字段）
  PUT    /api/me/password                # body: { password }（8–72 个字符），设置或更换小程序登录密码，不问旧密码；只接受网站登录（Auth0 或手机号），否则 403 WEBSITE_ONLY；返回同 GET /me/account
  DELETE /api/me/wechat                  # 解除微信绑定：小程序里调用只解除当前微信，网站上调用解除全部；没有手机号或 Auth0 登录的账号返回 409 NOT_BOUND
  GET    /api/users/lookup?username=     # 按用户名精确查找
  GET    /api/friends                    # 我的好友（单向联系人，对方不需要同意）
  POST   /api/friends                    # 加好友（body: { username }）
  DELETE /api/friends/:username          # 删除好友
  GET    /api/creator/grants             # 授权记录 + 余卡（每条路线、每种类型的未使用卡密数）
  POST   /api/creator/grants             # 直接授权（body: { username, passType, packetId? }），消耗一张未使用的卡密（7day，或存量的 1day / permanent / creator_month），没有余卡返回 409 NO_CODES_LEFT
  POST   /api/ai/chat                    # AI 对话（SSE）；额度用完返回 error 事件 402 AI_QUOTA_EXHAUSTED，成功时 done 前有 usage 事件
  GET    /api/ai/quota                   # 今日免费剩余次数、AI 点数、积分余额
  POST   /api/ai/exchange                # 积分兑换 AI 点数（body: { credits }，1 积分 = 1000 点）
  GET    /api/places/search?keywords=&lng=&lat=  # 编辑器地点搜索（高德输入提示，最多 8 条），返回 WGS-84 坐标、地址和高德 typecode；lng/lat 用来优先附近结果
  GET    /api/feedback/mine              # 我的反馈（最新 50 条）；hasPending = 是否有未解决（open / accepted）的反馈
  POST   /api/feedback                   # 提交反馈（body: { content, pagePath? }）：content 5–1000 字；pagePath 只存站内路径（去掉查询串）；已有未解决的反馈返回 409 FEEDBACK_PENDING
  GET    /api/referrals/me              # { uid, invitedCount, rewardedCount, earnedCredits, rewardCredits, monthlyCap, minStopsPerDay, newAccount, invited }：邀请链接用 uid；newAccount = 账号创建不到 24 小时
  POST   /api/referrals/claim           # body: { inviterUid }，把当前账号绑定到邀请人，返回 { bound }；已绑定过返回 bound: false；账号创建超过 24 小时 409 NOT_NEW_ACCOUNT，邀请人不存在 404 INVITER_NOT_FOUND，邀请自己 400 SELF_INVITE
  POST   /api/announcements/read        # body: { version }，把当前账号标为已读到该版本（只增不减）；版本不存在返回 404 ANNOUNCEMENT_NOT_FOUND
  GET    /api/stamps/:packetId          # { stopIds }：我在这条路线盖过「到过」章的站点（marker.id）；前端每次打开路线只读一次
  POST   /api/stamps/:packetId          # body: { add?, remove? }（marker.id 数组，各最多 1000 个），只传变化、可重复发送，返回合并后的 { stopIds }；路线里没有的站点会被忽略
  # 两个「到过」章接口都先过 resolveRouteAccess：凭码未解锁返回 403 ROUTE_LOCKED，不存在或私密返回 404 ROUTE_NOT_FOUND，都不带站数或站点信息
  GET    /api/uploads/config             # 照片存储是否已开通（missingConfig 列出缺少的变量）
  POST   /api/uploads/photos             # 上传一张地点照片（body: { image: dataURL }），返回公开地址
  GET    /user/profile             # 当前用户信息

管理后台（apps/admin），注册在 checkJwt 之前：
  POST   /api/admin/session        # 带 Auth0 token；后端向 Auth0 /userinfo 取已验证邮箱，按 sub 或邮箱查 admin_users，通过后返回 { token, expiresAt, admin: { email, role } }；ADMIN_SUPER_EMAILS 里的邮箱自动登记为超级管理员；没配环境变量（或 `ADMIN_TOKEN_SECRET` 不足 32 个字符）返回 503 ADMIN_NOT_CONFIGURED，message 写明缺哪个、并提示在后端 Vercel 项目的 Production 环境设置后重新部署，不是管理员返回 403 NOT_ADMIN
  以下都带后台 token（Bearer），每次请求重新查 admin_users：
  GET    /api/admin/me
  GET    /api/admin/users?q=&page=           # 本站数据库里的账号（user_accounts、积分账户、路线作者的并集），每页 50；带 uid、昵称、镜像的邮箱和登录方式，q 匹配用户名、Auth0 ID、uid、昵称、邮箱
  GET    /api/admin/users/:userId            # :userId 是 Auth0 sub。uid、昵称、邮箱、登录方式、最近登录，余额、全部积分流水（含 admin_adjust）、路线
  POST   /api/admin/users/:userId/credits    # { mode: add | subtract | set, amount, reason }，reason 必填；不能扣成负数（409）；记 credit_transactions（tx_type = admin_adjust）和 admin_audit_log
  POST   /api/admin/account-migration/preview # { fromUserId, toUserId }（Auth0 sub），仅超级管理员；不改数据，返回两个账号的 uid / 用户名 / 邮箱、每张表会改多少行（counts）、total、targetReady（新账号已有 user_accounts 行）
  POST   /api/admin/account-migration         # { fromUserId, toUserId, reason }，仅超级管理员；一个事务里把旧 sub 的数据改到新 sub（见「管理后台」的账号迁移），记 admin_audit_log（action = account_migrate）；新账号没登录过返回 409 TARGET_NOT_READY；旧 sub 已没有数据时返回 total = 0、不写日志
  GET    /api/admin/routes?q=&status=all|public|private|disabled&page=
  POST   /api/admin/routes/:id/disable       # { reason } 强制下架
  POST   /api/admin/routes/:id/enable        # { reason } 解除下架，路线保持私密
  GET    /api/admin/feedback?status=all|unresolved|open|accepted|resolved&q=&page=  # 反馈列表（未解决的排前面），带用户 ID、用户名、昵称、邮箱；q 匹配内容、用户名、Auth0 ID、uid、邮箱
  POST   /api/admin/feedback/:id/status      # { status: accepted | resolved }，只能往前走（open → accepted → resolved，也可直接解决），已解决不能改回；记 admin_audit_log
  GET    /api/admin/announcements?page=       # 公告的全部版本，新的在前；latestVersion 是最新版本号
  POST   /api/admin/announcements             # { titleZh, contentZh, titleEn?, contentEn? } 发布新版本；标题最多 60 字、内容最多 2000 字，英文要么都填要么都不填；记 admin_audit_log（announcement_publish）
  POST   /api/admin/announcements/:version/withdraw # 撤下当前公告；不是正在展示的版本返回 409 NOT_CURRENT；记 admin_audit_log（announcement_withdraw）
  GET    /api/admin/admins
  POST   /api/admin/admins                   # { email, role }，仅超级管理员
  DELETE /api/admin/admins/:id               # 仅超级管理员；不能删自己和环境变量里的超级管理员
  GET    /api/admin/audit-log?page=
```

**通用约定**
- 返回外层统一是 `{ success, data, message }`，列表多一个 `count`。
- DTO 校验失败返回 400：`{ success: false, message: "验证失败", errors: "字段路径: 信息; ..." }`。
- 路线的请求体：`itineraryDays[{ sortOrder, id?, day, dayText, description, markers[{ id?, type, title, description, location: { lng, lat } }] }]`，坐标是 WGS-84 的字符串；Marker 的坐标列叫 `lng`（不是 `lon`）。新建时 `cost` 固定 `"0.00"`、币种默认 CNY，更新时不可写。
- 分享码：8 位，字符集去掉易混的 0/O/1/I，用 `crypto.randomInt` 生成，撞码最多重试 10 次。每次打开免费分享，`share_views` 原子加 1，并在 `packet_share_access` 记一条（IP 不合法时存 null）。
- `POST/GET /api/packets/with-itinerary`、`GET /api/packets/:id/share/stats` 还在，但前端已不调用（按路径搜索确认，未排除动态拼接的 URL）。

---

## 认证

- 中间件顺序：`checkSignedIn` → `extractUser` → `handleAuthError`
- `checkSignedIn` 认两种 token：Auth0 的 JWT（交给 `checkJwt`），和自己签发的会话 `ppgs.<随机串>`（`lib/user-sessions.ts`；`login_sessions` 表只存它的 SHA-256，所以不需要签名密钥，数据库泄露也伪造不了登录；小程序 7 天、网站手机号登录 30 天过期，删掉那一行就立即失效，但目前退出登录只删本机的）。会话只记 `user_identities.id`，每次请求查出它现在属于哪个账号，所以换绑、账号迁移立即生效。用会话登录时没有 `req.auth`，不会去问 Auth0 `/userinfo`。
- 管理后台登录只用 `checkJwt`，不认自己签发的会话。
- 手机号登录的账号，`user_id` 是 `phone|随机串`。号码原文不入库、不写日志，只存带密钥的哈希。密钥由程序第一次用到时自动生成，存在 `app_secrets` 表（`phone_hash`），不用配环境变量（需求方 2026-12-24 决定，travel-plan#234；代价是数据库泄露时号码容易被还原）。这一行不能改也不能删，迁移数据库时必须一起带走；手机号账号还在而这一行没了时，发码和登录会报错，不会另生成一个，否则老用户会登录成新账号。
- 短信防刷（`lib/phone-limits.ts`）：同一号码每小时 5 条、24 小时 10 条，1 小时内第 1、2 条后分别等 60、120 秒，之后每次等 300 秒；同一 IP 10 分钟 10 条、24 小时 60 条；全站 10 分钟 30 条、24 小时 300 条；网站的请求经过 Vercel rewrite，后端拿到的可能不是访客真实 IP（没有验证过），所以 IP 的限制不要调得太紧；同一号码 10 分钟内最多核对 5 次。阿里云明确拒绝的发送不计次数。
- 在小程序里新建的账号，`user_id` 是 `wxmp|随机串`，不含 openid。这类用户没有邮箱，邀请奖励要求的「邮箱已验证」对他们不成立。读者在小程序用手机号或用户名密码登录后，微信就绑定到那个账号（travel-plan#239）。
- 微信绑定（`lib/account-binding.ts`）：先用验证码或密码登录证明账号是本人的，再用新的 `wx.login` code 绑定。微信原来的账号只有微信能登录时，数据并入目标账号（保留目标账号的用户名和用户 ID，同一条路线的剩余解锁时间相加，记一条 `admin_audit_log`，`action = account_bind`、`admin_email = 'wechat-bind'`）；微信原来已绑在另一个完整账号上时，只改绑定，不合并。一个账号可以绑定多个微信。
- 小程序登录密码（`lib/passwords.ts`）只用于小程序。同一用户名 10 分钟最多试 5 次，同一 IP 10 分钟 30 次，记录和短信的共用 `phone_code_events`。换密码会让用旧密码登录的会话失效，已绑定的微信不受影响，要在网站上另外解除。
- 路由中取用户：`req.user?.sub`（Auth0 用户 ID，或 `wxmp|…`、`phone|…`）、`req.user?.email`
- `extractUser` 直接从 JWT payload 取用户信息，不请求 Auth0 的 `/userinfo`；access token 里通常没有邮箱和名字。
- Auth0 资料镜像：`trackUserAccount`（全局中间件）在每个 serverless 实例第一次见到某个用户时，若 `user_identities.synced_at` 超过 24 小时或为空，就用用户自己的 token 调一次 `/userinfo`（3 秒超时，同一用户并发只调一次），写进 `user_identities`；新用户的默认用户名也用这次拿到的名字。失败不影响请求。只镜像登录过的人，不从 Auth0 管理接口批量导出。
- `optionalAuth`：带了有效 token 就挂上 `req.user`，无效或没带也放行。用在精选路线列表、详情、创作者主页和 extras 这些公开接口上，用来决定是否返回联系方式、是否已解锁。
- 管理后台不直接用 Auth0 token：`POST /api/admin/session` 换出的后台 token 是 HS256（Node 自带 crypto 签名，密钥 `ADMIN_TOKEN_SECRET`），8 小时过期，只被 `/api/admin/*` 接受。后台判断身份只信 Auth0 `/userinfo` 返回的已验证邮箱，不信前端传的邮箱。
- `checkJwt` 的 audience（`https://travel-plan-api`）和 issuer 是**写死在 `api/middleware/auth.ts` 里的**，不读 `AUTH0_AUDIENCE` / `AUTH0_ISSUER_BASE_URL`；换 Auth0 租户时要改代码。
- 公开路由（`/api/shared`、`/api/marketplace` 的公开部分、积分包和 webhook、`/api/route`）在认证中间件之前注册，无需 token；新增公开接口必须注册在 `app.use(checkSignedIn)` 之前

---

## 环境变量（`.env`）

```env
PORT=3331              # 只在本地用，默认 3331（前端本地是 3330）
AUTH0_AUDIENCE=        # 注意：checkJwt 实际用的是代码里写死的值，见「认证」
AUTH0_ISSUER_BASE_URL= # 同上，代码里没有读取
AUTH0_DOMAIN=          # Auth0 租户域名；没设时用代码里的默认租户
DATABASE_URL=          # PostgreSQL 连接串，必填，没有默认值（缺了启动即报错）
OPENAI_API_KEY=        # AI 对话的模型服务 key（OpenAI 兼容接口）
OPENAI_BASE_URL=       # 可选，OpenAI 兼容服务的地址
AI_MODEL=              # 对话模型名，默认 gpt-4o-mini
AMAP_MAPS_API_KEY=     # 高德 Web 服务 key：地点搜索、公交路线、AI 找真实地点都靠它
AI_VISION_MODEL=       # 识别聊天图片的模型，必须支持图片；留空用 AI_MODEL
AI_VISION_API_KEY=     # 留空用 OPENAI_API_KEY
AI_VISION_BASE_URL=    # 留空用 OPENAI_BASE_URL
QINIU_ACCESS_KEY=      # 七牛云 AccessKey；四个 QINIU_ 变量缺任何一个，前端都会隐藏照片上传
QINIU_SECRET_KEY=      # 七牛云 SecretKey
QINIU_BUCKET=          # 新加坡区域的公开空间名称
QINIU_DOMAIN=          # 空间绑定的访问域名，必须支持 HTTPS
CREEM_API_KEY=         # 与 CREEM_WEBHOOK_SECRET 都配置后才开放购买
CREEM_WEBHOOK_SECRET=  # webhook 验签密钥，积分由 webhook 发放
CREEM_API_BASE_URL=    # 可选，覆盖 Creem 接口地址；默认按 key 前缀选 test-api / api
CREEM_PRODUCT_PACK_5=   # 可选，四个积分包（5/10/20/50，变量 CREEM_PRODUCT_PACK_5/10/20/50）固定的 Creem 产品 ID；留空时首次结账自动创建。旧的 CREEM_PRODUCT_CREDITS_* 不再读取
XUNHUPAY_APPID=        # 虎皮椒 APPID；与 XUNHUPAY_APPSECRET 都配置后，中文页面买积分走支付宝
XUNHUPAY_APPSECRET=    # 虎皮椒 APPSECRET，签名和验签用
XUNHUPAY_API_BASE_URL= # 可选，默认 https://api.xunhupay.com（备用 https://api.dpweixin.com）
XUNHUPAY_NOTIFY_URL=   # 可选，异步通知地址；默认按请求的 host 拼 /api/payments/xunhupay/notify
CNY_TO_USD_RATE=7.2    # 只用于折算改价前旧订单的美元金额；积分包的人民币和美元价格都在 CREDIT_PACKS 里写死
AI_PRICE_INPUT_PER_M=2        # AI 计费：模型高峰时段每百万 token 价格（元），默认是当前对话模型的官方价
AI_PRICE_CACHE_HIT_PER_M=0.04 # 缓存命中的输入
AI_PRICE_OUTPUT_PER_M=8       # 输出
AI_VISION_PRICE_INPUT_PER_M=     # 识图模型的价格，三项都留空时沿用对话模型
AI_VISION_PRICE_CACHE_HIT_PER_M=
AI_VISION_PRICE_OUTPUT_PER_M=
AI_POINTS_PER_INPUT_TOKEN=0.01        # AI 扣点：未命中缓存的输入每 token 多少点
AI_POINTS_PER_CACHED_INPUT_TOKEN=0.001 # 命中缓存的输入
AI_POINTS_PER_OUTPUT_TOKEN=0.04       # 输出
AI_BILLING_MARKUP=1           # 成本保底的加价比例：每轮至少扣 成本 ×（1 + 它），只在后端，不能返回给前端
AI_CNY_PER_CREDIT=2.7         # 换算成本保底时 1 积分算多少元；取最便宜积分包的单价（50 积分 ¥135）
WECHAT_MP_APPID=       # 微信小程序 AppID；两个变量缺任何一个，小程序登录和分享码都关闭，免费路线照常可看
WECHAT_MP_SECRET=      # 微信小程序 AppSecret
# 网站手机号登录（阿里云号码认证服务 → 短信认证）；下面前三个缺任何一个，发码和登录都返回 503
ALIYUN_ACCESS_KEY_ID=     # 只授权 dypns:SendSmsVerifyCode 和 dypns:CheckSmsVerifyCode 的 RAM 用户
ALIYUN_ACCESS_KEY_SECRET=
ALIYUN_SMS_SIGN_NAME=     # 控制台「赠送签名配置」里的签名
ALIYUN_SMS_TEMPLATE_CODE= # 可选，默认 100001（阿里云赠送的「登录/注册模板」）；换别的模板时变量须是 code 和 min
ADMIN_TOKEN_SECRET=    # 管理后台 token 的签名密钥，至少 32 个字符；没配时管理后台不可用。这两个变量都设在后端 Vercel 项目（不是 apps/admin 的项目），设完要 Redeploy
ADMIN_SUPER_EMAILS=    # 超级管理员邮箱，逗号分隔；只放在 Vercel 环境变量里，不写进代码
```

---

## 开发命令

平时不在本地运行（见根目录 `AGENTS.md`「本地开发」），以下仅供参考：

```bash
pnpm dev    # ts-node api/index.ts，端口 3331（可用 PORT 覆盖）
pnpm build  # tsc 编译到 dist/
pnpm start  # node dist/api/index.js
```

---

## 注意事项

- 使用 **pnpm**，不要用 npm/yarn
- 新增实体后需在 `lib/data-source.ts` 的 `entities` 数组中注册
- DTO 校验通过 `api/middleware/validation.ts` 中的 `validateDto` 工具函数触发
- 积分只有一种，锚定 1 积分 = 1 次 7 天权限 ≈ ¥3 / $3：积分包 5/¥15、10/¥29（推荐）、20/¥56、50/¥135，美元价 $15/$29/$56/$135（单独定，不按汇率换算），见 `CREDIT_PACKS`。旧积分包 id（credits_5/20/60/150 等）在 `LEGACY_PACK_CREDITS`，改价前的待支付订单付款后仍按原积分数发放。老用户已有的积分不折算，同样 1 积分 = 1 次 7 天权限
- 码型：只能新生成 `7day`（1 积分，`MINTABLE_PASS_TYPES`），读者兑换（激活）时起算 7 天，再兑换一个在剩余时间上顺延，只能查看和导航。`1day`、`permanent`、`creator_month` 已下架：生码接口返回 410，但存量码照常兑换、已获得的访问照常有效，`CODE_CREDIT_COST` 里仍保留它们的消耗（旧前端读取、旧余额折算用）。余额存在 `day_credits` 列，旧的 `perm_credits` 在首次读取时按 1:6 折算
- 虎皮椒下单的商品标题固定为「PlanPinGo 行程规划工具服务」（`lib/xunhupay.ts` 的 `XUNHUPAY_ORDER_TITLE`，调用方不能传标题）；发给虎皮椒的参数里不能出现积分、点数、充值、码、卡等字眼
- 平台只售卖积分；路线没有价格，不做分成、提现和收款码
- 积分发放统一走 `grantCreditPackOrder`（Creem webhook、虎皮椒通知、订单同步共用，按订单加锁，只发一次）。虎皮椒退款暂无入口，在虎皮椒后台人工处理，积分不自动扣回
- 一单可以买多份同一个积分包（最多 `MAX_PACKS_PER_ORDER` 份，单价不打折，travel-plan#245）：`orders.quantity` 存总积分（单包积分 × 份数），`total_price` 存总价；份数用 `getOrderPackCount` 从 `quantity` 反推，发放、订单列表和继续支付都用它。Creem 用 `units` 传份数。测试支付固定 1 份
- 0.01 元测试支付（`test_pack`，travel-plan#242）是临时功能：所有账号可买、只走支付宝、给 1 积分。每个账号只发一次积分，下单时查一次，`grantCreditPackOrder` 里加账号锁再查一次；多付的测试订单只标为已支付、不给积分。需求方测通后删除，步骤写在 `lib/test-payment.ts` 开头
- 凭码路线（`code_gated`）不能有免费分享链接；返回内容前先用 `lib/access.ts` 判断权限
- 阅读订阅存在 `creator_subscriptions`，只覆盖该创作者的公开路线；订阅码的 `guide_redeem_codes.packet_id` 为空
- 公开接口不要返回 Auth0 用户 ID，用 `getCreatorPublicId` 生成的 ID 代替
- 直接授权不另扣积分，而是消耗创作者一张未使用的同类卡密，走和兑换完全相同的 `redeemCode`；所以对方的「已兑换路线」和阅读订阅照常出现
- AI 对话：每人每天（北京时间）3 次免费，不累计；之后每轮按 token 扣点（`pointsForRound`）：`ceil(未命中缓存输入 × 0.01 + 命中缓存输入 × 0.001 + 输出 × 0.04)`，最少 10 点、最多 600 点（一份完整攻略多轮查地点和路线，按 600 封顶）；另有成本保底，每轮至少扣 实际成本 ×（1 + `AI_BILLING_MARKUP`）换算的点数（空闲时段成本按官方半价），保底高于 600 时按保底扣。系统提示词固定放在最前、不含时间等动态内容，画布行程和最近路线单独放在历史消息之后，方便命中上下文缓存。付费轮开始时先预扣最多 600 点，结束时多退少补（余额扣到 0 为止），防止并发请求绕过余额检查。出错且用户什么都没收到（回复、路线、识图文字都没有）的一轮不计次、不扣点。成本明细记在 `ai_usage_logs`
- 不要在任何返回给前端的内容里出现模型名、厂商、token 单价或加价比例；系统提示词也要求模型不透露身份

## 邀请好友

- 规则（需求方在 #208 定的）：通过邀请链接（`/invite/<邀请人 uid>`，旧的 `/?invite=` 会跳过去）首次注册的账号，完成并分享自己的第一条攻略后，邀请人得 2 积分（`REFERRAL_REWARD_CREDITS`）；被邀请人没有奖励。奖励的积分和购买的是同一个余额，流水 `tx_type = 'referral_reward'`。
- 「新注册」：`user_accounts.created_at` 不到 24 小时（`REFERRAL_BIND_WINDOW_MS`）才能绑定，一个账号只绑定一次，不能邀请自己。
- 「完成攻略」：被邀请人自己的路线（不算保存的副本，即 `guide_clone_logs.cloned_packet_id`）里有一天至少 2 个站点（`REFERRAL_MIN_STOPS_PER_DAY`），访问方式是免费公开或凭码解锁，且没被下架。
- 防刷：被邀请人必须用手机号登录（`user_identities` 里有 `phone`），或邮箱在 Auth0 已验证（镜像里不是 true 时，用用户自己的 token 再问一次 `/userinfo`）；每位邀请人每个北京时间自然月最多 10 次有积分的奖励（`REFERRAL_MONTHLY_CAP`），超出的记 `reward_credits = 0`、不再补发。
- 检查时机：`rewardReferralIfQualified` 在新建 / 保存路线、改访问权限、开启分享成功后各调一次，失败只记日志、不影响保存；按邀请人加 advisory lock，同一个被邀请人只发一次。

## 管理后台

- 积分调整：改 `user_code_credits.day_credits`，记一条 `credit_transactions`（`tx_type = 'admin_adjust'`，note 是「管理员邮箱: 原因」）和一条 `admin_audit_log`。用户自己的 `GET /api/credits/me` 过滤掉 `admin_adjust`，用户看不到这条（需求方的决定：紧急修 bug 时不打扰用户）。
- 强制下架：`is_public = false`、`share_type = 'private'`，并写 `admin_disabled_*`。效果：精选路线、创作者主页、免费分享链接都不再出现；`resolveRouteAccess` 对非作者一律锁定（已兑换的码、阅读订阅都不行）；「我的路线」的已兑换列表不列出；兑换、生码、直接授权、评价、改访问权限（`PATCH /publish`）、开启分享都返回 403 `ROUTE_DISABLED`；作者编辑保存时 `isPublic` 被忽略。作者仍能查看、编辑、删除自己的路线。只有管理员能解除，解除后路线保持私密。
- 账号迁移（`lib/account-merge.ts` 的 `PLAIN_USER_COLUMNS` / `MERGED_USER_COLUMNS`）：业务表的 `user_id` 是 Auth0 sub，换 Auth0 租户或登录方式后新登录是空账号，超级管理员在后台把旧 sub 的数据改到新 sub。普通引用直接改；有唯一约束的合并：保留旧账号的 `user_accounts`（用户名和 uid，删掉新账号自动生成的那行，新账号的所有登录身份的 `user_identities.uid` 改成旧 uid）、旧的创作者名片优先、积分余额和 AI 点数相加、阅读订阅取较晚到期、好友去重、每日免费 AI 次数取较大值、两边都有未解决反馈时旧的先标为已解决、公告已读取较新版本、同一条路线的「到过」章取并集。不动 `admin_users`（超级管理员按已验证邮箱自动改绑）和已停用的 `user` / `payment_log` / `seller_payout`。**新加带用户 ID 的表或列时，要同时加进这两个列表。**
- 登不进管理后台时的账号迁移：`scripts/account-migration.sql`，由需求方自己在 Neon 控制台的 SQL Editor 里执行（先跑只读的预览，再跑迁移；迁移是一个 `DO` 块、一个事务，规则与后台完全相同，用同一把 advisory lock，写一条 `admin_audit_log`，`admin_id = 0`、`admin_email = 'sql-console'`）。agent 不执行它。改迁移规则或上面两个列表时，这个脚本要一起改。文件里只留占位符，不写真实 ID 或邮箱。
- 公告：所有管理员都能发布和撤下。没有「原地修改」：改错字也要发新版本，所有人会重新看到。内容是纯文本，前端和后台都不解析 HTML。
- 后台登录被拒（403 `NOT_ADMIN`）时，message 里带 Auth0 返回给登录者本人的邮箱和是否已验证，方便对照 `ADMIN_SUPER_EMAILS`；判断规则不变（必须已验证邮箱）。
- 读者通过「保存副本」或永久卡得到的副本是他们自己的路线，不随原路线下架；需要时在后台单独下架。
