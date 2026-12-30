# PlanPinGo — 前端项目总览

旅行计划 Web 应用 **PlanPinGo** 的 Next.js 前端。用户可在交互式地图上规划行程、管理地点标记，并生成可分享链接。

monorepo 的 `apps/web`；后端在 `../api/`。仓库级说明（项目概况、前后端契约、开发工作流、浏览器验证）见根目录 `AGENTS.md`，先读它。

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
├── page.tsx                    # 首页：橡皮章手账风格，组件和样式在 components/home/；全站顶栏在首页让位给 HomeHeader
├── login/page.tsx              # 登录页：中文界面是手机号登录（下方有老用户的 Auth0 入口），英文界面直接转去 Auth0
├── packets/
│   ├── page.tsx                # 我的路线列表（CRUD + 分享管理 + 凭码解锁的他人路线，后者只能查看）
│   └── [id]/view/page.tsx      # 查看单个计划详情
├── createTravelPlan/page.tsx   # 地图编辑器（?packetId=xxx 则为编辑已有计划）
├── travelPlans/page.tsx        # 精选路线（免费 + 凭码解锁，可看评价）
├── travelPlans/[id]/page.tsx   # 路线详情（未解锁时隐藏地图和站点）
├── creators/[id]/page.tsx      # 创作者公开主页：名片 + 全部公开路线（免费的排前面），无需登录；联系方式只给登录用户看
├── invite/[uid]/page.tsx       # 被邀请页面：接受邀请后去注册（见「邀请好友」）
├── redeem/page.tsx             # 旧兑换地址，跳转到 /travelPlans 并打开兑换弹窗（创作者已把它发给读者，不能删）
├── creator/page.tsx            # 分享码管理（买额度、生码、导出）+ 授权用户（按用户名直接授权、好友）
├── credits/page.tsx            # 购买积分；「积分可以用来」列出生码、授权、AI 点数，并可兑换 AI 点数
├── profile/page.tsx            # 额度订单 & 兑换记录；待支付的积分订单可继续支付或删除；底部「我的反馈」（锚点 #my-feedback）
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
├── ContactLoginPrompt.tsx     # 未登录时代替创作者联系方式的「登录后查看」链接（后端不给未登录请求返回联系方式）
├── RouteCard.tsx              # 路线卡片，用在精选路线和创作者主页
├── MySubscriptions.tsx        # 我的阅读订阅，用在我的路线和个人中心
├── SpotPhotos.tsx             # 地点照片（点击放大）和照片数量标记
├── PlaceTypeIcon.tsx          # 地点类型的标记图标，用在类型选择器和列表；地图上用 lib/placeTypes.ts 的 createMarkerIconElement
├── RedeemCodeButton.tsx        # 兑换分享码（按钮 + 弹窗），用在我的路线和精选路线
├── RedeemForm.tsx              # 所有输入分享码的地方共用的表单和码型说明（CodeTypeList）；不要再手写输码框
├── PassTypePicker.tsx          # 选码型的统一卡片单选，用在生码和直接授权；现在只列 7 天权限（`MINTABLE_PASS_TYPES`）；不要再手写码型选择
├── CreatorProtectionNote.tsx   # 「为什么凭码解锁能保护创作、为什么要付费」便签，用在购买积分和分享码管理；文案在 i18n.ts 的 protect*，首页和分享弹窗也用这几条
├── PageGuide.tsx               # 我的路线 / 分享码管理 / 购买积分 顶部的首次进入小教程（三页关系 + 步骤），关闭后记在 localStorage
├── GrantAccessPanel.tsx        # 创作者页的授权用户：输入用户名授权、显示余卡、好友列表、最近授权
├── MyUsername.tsx              # 个人中心头部：可编辑的名字（同创作者昵称）、「@用户名」（可复制、可改）、只读的数字用户 ID；useMyAccount 读 /api/me/account（旧后端只回 username 时，名字不可编辑、不显示用户 ID）
├── FavoriteHeart.tsx           # 收藏心形，点亮时跳一下；所有收藏按钮都用它
├── CheckoutProgress.tsx        # 打开支付页（Creem 或支付宝）前的分步进度弹窗（useCheckoutStage），用在购买积分和个人中心「继续支付」；所有跳转支付页的地方都用它
├── PackQuantityDialog.tsx      # 购买积分前选份数的弹窗，实时算总积分和总价；上限读后端的 maxPacksPerOrder，旧后端没有这个字段时不弹、直接买 1 份；测试支付不弹
├── AlipayQrDialog.tsx          # 电脑上的支付宝（虎皮椒）扫码弹窗，每 5 秒同步一次订单直到到账；手机直接跳支付宝，不用它
├── FeedbackDialog.tsx          # 意见反馈弹窗（FeedbackDialogHost 挂在 layout 里，全站只有一个）；入口一律调 lib/feedback.ts 的 openFeedback()：桌面顶栏「意见反馈」、手机菜单、账户菜单、个人中心
├── InviteFriends.tsx           # 邀请好友：InviteHost（挂在 layout 里：登录后绑定已接受的邀请、新账号首次进入弹一次、账户菜单 openInvite() 打开）和积分页的 InviteCard
├── MiniProgramLogin.tsx       # 个人中心「在微信小程序里用这个账号」：设置小程序登录密码、解除微信绑定；后端没返回 signIns 时不显示
├── RouteQr.tsx                # 给小程序扫的二维码图片（可保存），用在分享弹窗和分享码管理；内容是普通网址，小程序的 utils/recognize.js 能识别
├── MyFeedback.tsx              # 个人中心「我的反馈」：自己提交的反馈和管理员标的状态（待处理 / 已受理 / 已解决）；后端还没有反馈接口（404）时不显示
├── route-viewer/               # 路线查看器，三个看路线的页面共用；「到过」章在 useStopStamps.ts 和 StopStamp.tsx，见「到过章」
├── AnnouncementDialog.tsx      # 公告弹窗（AnnouncementHost 挂在 layout 里），见「公告」
├── journal/                    # 「橡皮章手账」公共组件（Paper、Washi、JournalButton、CodeTag、InkDefs、PinMark），所有页面都用它
├── AiPlanner/                  # AI 对话面板；额度显示和兑换用 lib/aiQuota.ts
├── TokenGuard.tsx              # 把登录 token 注入 Zustand store 的守卫
└── ui/                         # shadcn/ui 组件库
```

---

## 状态管理（Zustand）

- `src/store/authStore.ts` — 存储登录 token（Auth0 JWT，或手机号登录的会话）；后续 API 请求从 `useAuthStore.getState().token` 取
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

## 字体与排版

- 英文 Onest，中文苹方（苹果设备）/ 自托管思源黑体 Noto Sans SC（其他设备），都在 `src/app/layout.tsx` 从 Fontsource 字体包（npm）引入，字体变量在 `globals.css`；不要用 `next/font/google`，它每次构建都去 Google 下载，取不到就发布失败。字体栈在 `tailwind.config.ts` 的 `fontFamily.sans`；不要在组件里写 `font-family` 或再引入字体
- 标题字距用 `tracking-display` / `tracking-heading`（按页面语言切换），不要用 `tracking-tight`；11px 角标用 `text-micro`
- 规则见根目录 `DESIGN.md` 的 Typography 一节
- 「橡皮章手账」另有三款字体，也在 `layout.tsx` 加载；CSS 里用 `--j-font-display` / `--j-font-round` / `--j-font-hand`，Tailwind 里用 `font-display` / `font-round` / `font-hand`：
  - 标题：ZCOOL KuaiLe；
  - 数字：Fredoka；
  - 手写注释：霞鹜文楷 GB Screen。它是只含站内固定旁注用字的子集文件，增改旁注文案要按 `src/app/fonts/README.md` 重新裁一次；用户输入的内容不用它。

---

## 动效

- 规则见根目录 `DESIGN.md` 的 Motion 一节；时长和缓动 token 在 `src/app/globals.css`，Tailwind 用 `ease-out-expo`
- 标签选中块滑动用 `lib/motion.ts` 的 `useSlidingIndicator`，地图新图钉落下用 `dropPin`，卡片列表加 `stagger-in`；不要再各写一套
- 每个动画都要有 `prefers-reduced-motion` 的处理
- 例外：首页（`components/home/`）的盖章、滚动入场和胶带视差是自己的一套，规则见 `DESIGN.md` 的 Motion 一节：
  - 入场状态只在根节点加上 `.armed` 后生效，开启减少动态效果时不加；
  - 页面在 `<main>` 里滚动，所以监听滚动要在 document 上用 capture 阶段，不要用 `window.scrollY`。

---

## 主题色

- 全站只有「橡皮章手账」一套视觉：CSS 变量 `--j-*`（`src/app/globals.css`）、Tailwind 的 `ink` / `paper` / `mat` / `peach` / `mint` / `butter` / `sky`（带 `-deep`）、圆角 `rounded-sheet|card|control|field`、阴影 `shadow-sheet|card|lift`、基础类 `.j-*`，以及 `components/journal/` 的 `Paper`、`JournalButton` 等组件；清单见根目录 `DESIGN.md` 的「全站 token 与组件」
- 不用 Tailwind 默认色板（`gray-*`、`blue-*` 等）、`rounded-xl` / `rounded-2xl`，也不另写色值；旧的路牌蓝 `brand-*` 和 `BRAND_HEX` 已删除
- 地图图层等读不到 CSS 变量的地方用 `lib/dayColors.ts`：按天取色 `dayColor(i)`（深色，可以写字）/ `dayInk(i)`（亮印泥色，只画轨迹），墨和纸用 `MAP_INK` / `MAP_PAPER`
- 地点类型（13 种，key 存在数据库里，不能改名）的名称、颜色、图标和 AI 别名都在 `lib/placeTypes.ts`；术语见根目录 `GLOSSARY.md`

---

## 核心业务流程

1. 用户登录（手机号或 Auth0） → `TokenGuard` 把 token 写入 Zustand store
2. `/createTravelPlan` — Mapbox 地图上添加标记、安排天数 → 保存为 Packet（调 `POST /api/packets`）
3. `/packets` — 列表页：查看 / 编辑 / 分享 / 删除
4. 分享：生成 `shareCode` → `/shared/:shareCode` 无需登录可查看

---

## 分享功能

- `shareType: 'free'` — 已上线，任何人可通过链接查看
- `shareType: 'code_gated'` — 凭码解锁；没有免费分享链接，旧链接会跳到 `/travelPlans/:id`
- 被管理员强制下架的路线（`GET /api/packets` 返回的 `adminDisabledAt` 不为空）：「我的路线」卡片和 `/packets/[id]/view` 显示「已被官方停用，请联系客服」（`i18n.ts` 的 `routeDisabledBadge` / `routeDisabledNotice`），不给分享入口；后端也会拒绝改访问权限和开启分享（403 `ROUTE_DISABLED`）
- 分享方式和分享链接统一在 `components/ShareManagerDialog.tsx`（仅自己可见 / 免费公开 / 凭码解锁；「链接分享」已取消，只有免费公开的路线有分享链接），判断用 `lib/access.ts` 的 `getShareMode`；不要只看 `shareCode`，私密路线（含旧的「链接分享」）也可能带着它，但链接已失效
- 分享方式冷却：改成免费公开或凭码解锁后 2 小时内不能再改成另一种公开方式，改回仅自己可见随时可以；时间来自路线的 `shareModeChangedAt`，用 `lib/access.ts` 的 `getShareModeCooldownEnd`（后端拒绝时返回 429 `SHARE_MODE_COOLDOWN`）
- 码型：只能新开通「7 天私密访问权限」（`7day`，1 积分 / 人，读者激活后 7 天内可查看并导航，重复兑换顺延）。1 日码、永久卡、阅读订阅码（`creator_month`）已下架，前端不再提供生成入口；已生成的码仍能在分享码管理里看到、发出和兑换，已获得的访问照常有效
- 买积分的渠道由后端按页面语言选：中文页面且后端配了虎皮椒时走支付宝（按人民币实付），否则走 Creem（美元）；下单、继续支付、同步订单都用 `lib/credits.ts` 的 `startCreditCheckout` / `resumeCreditCheckout` / `syncCreditOrder`
- 0.01 元测试支付（travel-plan#242）是临时功能：后端在 `testPack` 里单独返回，首页价格区和购买积分页只在 `getTestPack` 有值时显示（中文页面且支付宝可用），不要并进 `packs`（会拉低每积分价格）。需求方测通后删除，删的时候搜 `testPack`
- 平台只售卖积分（积分包 5 / 10 / 20 / 50，¥2.7–¥3.0 / 次，美元价格单独定，见后端 `CREDIT_PACKS`；1 积分 = 1 次 7 天权限），路线本身没有价格，不做分成、提现和收款码。定价页、分享弹窗不写「卖码赚钱 / 平台不抽成」之类的表述
- 已分享的计划卡片显示分享方式徽章，浏览次数在分享管理里
- 创作者联系方式是自由文本，用来让读者联系创作者购买码（不取代阅读订阅码）；只对登录用户可见，一律按纯文本渲染，不要用 `dangerouslySetInnerHTML` 或自动转成链接
- 不提供导出行程单，计划只能在站内看
- 直接授权：创作者输入对方用户名授权，不需要加好友；每次消耗一个同类型的未使用分享码（余卡为 0 时引导去生码）。好友只是创作者自己的联系人列表

## 意见反馈

- 只有登录用户能反馈；每人同时只能有一条未解决（待处理 / 已受理）的反馈，被管理员标为「已解决」后才能再提交（后端 409 `FEEDBACK_PENDING`）。弹窗里已有未解决的反馈时不显示输入框，改为引导去「我的反馈」
- 接口和类型在 `lib/feedback.ts`；提交后派发 `feedback-changed` 事件，个人中心的列表会刷新
- 反馈内容是用户输入，一律按纯文本渲染

## 公告

- 管理员在管理后台发布；进入网站时弹出当前公告，登录和未登录都弹，`/login` 除外。只有点「已读」才不再弹这个版本；点 × 或弹窗外只关掉这一次。发布新版本后所有人会重新看到。
- 已读：登录用户记在账号上（`POST /api/announcements/read`），所有人另在 localStorage 记一份（`ppg-announcement-read`，存版本号）。接口和类型在 `lib/announcement.ts`；后端还没有接口时不弹。
- 公告正文按语言取中文或英文，没有英文时显示中文；一律按纯文本渲染（保留换行），不要用 `dangerouslySetInnerHTML`。
- 其他会自动弹出的弹窗要等公告关闭：读 `useAnnouncementOpen`（邀请弹窗已这样做）。

## 到过章

- 路线查看器里读者给站点盖「到过」章，显示「已走 5 / 12 站」（按整条路线算）；站内导航到达时提示盖章。查看器只在路线已解锁时渲染，所以未解锁的凭码路线没有盖章和进度，不要把它们加到锁定页。
- 章先写本机（`lib/stopStamps.ts`，localStorage，按账号和路线分开），再同步到账号。数据库和 Vercel 是免费个人版，要省读写：打开路线只请求一次，盖章停手 3 秒后合并成一次写入（离开页面时立即发），只传变化；不要改成每盖一次就请求。
- 没登录时只存本机；登录后打开同一条路线时并入账号（取并集）并清掉本机的未登录记录。
- 同步失败（断网、后端还没有接口）不提示，章留在本机，下次打开或联网时补传。

## 邀请好友

- 规则在后端（`apps/api/AGENTS.md` 的「邀请好友」）：通过邀请链接首次注册的新账号分享第一条攻略后，邀请人得积分；被邀请人没有奖励。积分数、每月上限、站点数从 `GET /api/referrals/me` 读，不要在前端写死。
- 邀请链接是 `/invite/<uid>`：被邀请页面，点「接受邀请」才把邀请人记在 localStorage（7 天）并去注册（中文是 `/login` 的手机号登录，英文是 Auth0 注册页），登录后由 `InviteHost` 调 `POST /api/referrals/claim` 绑定，接口和类型在 `lib/referral.ts`。旧链接 `/?invite=<uid>` 由 `next.config.js` 跳到新页面，已经发出去了，不能删。页面不显示邀请人名字：uid 是连续数字，公开按 uid 查名字会让人批量抓取用户名字。
- 复制和发送的是推广文案 + 链接（`i18n.ts` 的 `inviteMessage`）；文案不要写被邀请人有奖励。
- 入口：新账号（注册不到 24 小时）登录后第一次进入任意页面弹一次邀请弹窗；账户菜单「邀请好友」（只有这里显示已邀请人数）；购买积分页的邀请卡片（只有链接和规则）。后端还没有接口（404）时都不显示。

## AI 对话额度

- 每人每天 3 次免费对话，不累计；用完后用 AI 点数，1 积分 = 1000 AI 点数，每轮按实际用量扣点
- 前端只显示「免费剩余次数」「AI 点数」「本次消耗 N 点」，不要出现模型名、厂商、token 单价或加价比例
- 额度接口和兑换在 `lib/aiQuota.ts`；兑换后派发 `ai-quota-changed` 事件，打开的 AI 面板和积分页会刷新

---

## 环境变量

| 变量 | 说明 |
|------|------|
| `NEXT_PUBLIC_AUTH0_DOMAIN` / `NEXT_PUBLIC_AUTH0_CLIENT_ID` | Auth0 应用 |
| `NEXT_PUBLIC_MAPBOX_TOKEN` | Mapbox 地图 |
| `NEXT_PUBLIC_API_BASE_URL` | 可选，直连某个后端；不设时生产走同域 `/api`（由 `vercel.json` rewrite），本地开发走线上后端 |
| `NEXT_PUBLIC_USE_LOCAL_API` | 设为 `true` 时连本地后端 `http://localhost:3331` |

只在 Vercel 上配置；本地需要时写进 `apps/web/.env.local`（已被 git 忽略）。

---

## 开发命令

平时不在本地运行（见根目录 `AGENTS.md`「本地开发」），以下仅供参考：

```bash
pnpm dev    # http://localhost:3330
pnpm build
pnpm start  # http://localhost:3330
pnpm lint
```

---

## 注意事项

- 使用 **pnpm**，不要用 npm/yarn
- 登录一律用 `src/lib/auth.ts` 的 `useAuth()`（`login` / `logout` / `getToken` / `user`）。只有它和 `src/app/AuthProvider.tsx` 能引用 `@auth0/auth0-react`，其他文件引用会被 ESLint 拦下，构建失败；要加新的登录方式也加在这里
- 手机号登录：`lib/phoneSession.ts`（会话存在 localStorage 的 `ppg-phone-session`，30 天有效，用着的时候每天续期一次）和 `components/PhoneLoginForm.tsx`。`login()` 在中文界面打开 `/login`，英文界面去 Auth0；只有 `/login` 传 `auth0: true`。不看环境变量：后端没配好短信时表单照样显示，点「获取验证码」才提示还没开通，缺哪些变量写在浏览器控制台（travel-plan#234）
- 登录 token 由 `TokenGuard` 注入 store，请求从 store 取；组件里只在 store 还没有 token 时用 `getToken()` 补上
- Mapbox 相关代码集中在 `src/components/mapbox/`
- 请求一律走 `lib/http.ts`，路径以 `/api/` 开头；接口清单和返回字段以 `apps/api/AGENTS.md` 的「API 路由」为准
