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
├── creator/page.tsx            # 分享码管理（买额度、生码、导出）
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
├── RedeemCodeButton.tsx        # 兑换分享码（按钮 + 弹窗），用在我的旅行计划和精选路线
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
- 平台只售卖积分（约 ¥5 / 积分；1 日码 1、永久卡 6、阅读订阅码 6），路线本身没有价格，不做分成、提现和收款码
- 已分享的计划卡片显示分享方式徽章，浏览次数在分享管理里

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
