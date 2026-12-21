# 继续用 Auth0，还是自建账号登录系统

- 日期：2026-12-21
- 来源：Ticket usernameisMan/travel-plan#201（需求方问：不用 Auth0、自己维护一套登录系统是否也不复杂）
- 性质：分析，不包含代码改动
- 用词按 `GLOSSARY.md`：User ID（`user_accounts.uid`）、登录身份（`user_identities` 里的一行）、Auth0 ID（Auth0 的 `sub`）

## 结论

**现在不建议自建。继续用 Auth0，先花一点小成本把体验上的问题解决掉，等出现明确的触发条件再迁移。真要迁移时，用成熟的开源认证库，接在我们自己的数据库上，不要从零手写。**

原因有三条：

1. **「登录」只是最小的一块。** 一个能放心上线的账号系统还要做邮箱验证、找回密码、会话与令牌刷新、社交登录、防爆破、账号锁定、MFA、发信、安全审计、隐私合规。这些现在都由 Auth0 承担，而且是免费的。
2. **我们现在的用法几乎不花钱。** Auth0 免费版支持最多 25,000 月活用户（MAU）、不限数量的社交连接，还有 1 个自定义域名（需要绑定信用卡验证）。以项目目前所处的阶段，离这个额度很远（月活数据我没有查，见文末「没能确认的」）。
3. **迁移成本主要在已有用户身上，不在写代码上。** 现有用户的 Auth0 ID 散布在后端十几个文件、约 20 张表的 `user_id` 列里。密码用户还要么拿到 Auth0 导出的密码哈希，要么强制所有人重置密码。

## 现在 Auth0 是怎么用的

| 位置 | 做法 |
|------|------|
| 前端 `apps/web` | `@auth0/auth0-react`，`AuthProvider.tsx` 里配置 `Auth0Provider`：Universal Login 跳转到 `*.us.auth0.com`，`scope` 是 `openid profile email offline_access`，refresh token 存在 localStorage（`useRefreshTokens`、`cacheLocation="localstorage"`）。33 个文件直接调用 `useAuth0()`（`isAuthenticated`、`getAccessTokenSilently`、`loginWithRedirect`）。`TokenGuard.tsx` 负责续期和清理失效会话，`startLogin.ts` 负责带 `returnTo` 和 `ui_locales` 跳转登录。 |
| 管理后台 `apps/admin` | `@auth0/auth0-spa-js` 登录一次，拿 Auth0 token 调 `POST /api/admin/session` 换取我们自己签发的短期管理员 token。 |
| 后端 `apps/api` | `api/middleware/auth.ts` 用 `express-oauth2-jwt-bearer` 校验 RS256 签名的 access token（audience `https://travel-plan-api`），`sub` 作为用户身份；`optionalAuth` 给公开接口用。邮箱不在 access token 里，`lib/user-accounts.ts`、`api/creator.ts`、`api/admin.ts` 会用用户自己的 token 调 Auth0 `/userinfo`。管理员绑定要求 Auth0 验证过的邮箱。 |
| 数据库 | 业务表（路线、站点、收藏、购买、码、好友、反馈等）的 `user_id` 存的是 Auth0 ID。`user_accounts` 已经有我们自己的 User ID（`uid`，从 100001 起），`user_identities` 按「provider + provider_user_id」镜像每个登录身份（连接名、邮箱、昵称、头像）。 |

`user_identities` 是为「将来换掉登录服务商」提前做的准备，这让以后迁移容易不少。但其他表还没有改成用 `uid`，这一步是迁移的前置工作。

登录方式（邮箱密码 / Google 等）是在 Auth0 控制台里开的，代码里看不出来；后端从 `sub` 前缀（如 `auth0|`、`google-oauth2|`）解析出连接名存在 `user_identities.connection`。

## 自建要做的事

下面每一项都是「不做就会出安全问题或用户投诉」的。工作量按一个熟悉 Node / Next.js 的人估算，只是数量级。

| 事项 | 要点 | 工作量 |
|------|------|--------|
| 密码存储 | argon2id 或 bcrypt，加盐；密码强度规则、泄露密码库检查（可选） | 小 |
| 注册 + 邮箱验证 | 一次性 token、过期、重发、防止用注册接口探测邮箱是否存在 | 中 |
| 找回 / 重置密码 | 一次性链接、过期、使用后作废、重置后让其他会话下线 | 中 |
| 发信 | 接一个邮件服务（Resend、SES、阿里云邮件推送等），配置 SPF / DKIM，处理进垃圾箱；中英文两份模板 | 中 |
| 会话 / 令牌 | 短期 access token + 可吊销的 refresh token（轮换、复用检测），或服务端 session + HttpOnly cookie；前端 rewrite 到后端的跨域 cookie 要处理；登出、全部设备下线 | 中到大 |
| 防爆破 | 按 IP 和账号限流、失败锁定、可能还要人机验证。Vercel serverless 没有常驻内存，限流要靠 Redis / KV 之类的外部存储 | 中 |
| 社交登录 | Google：OAuth + PKCE + state 校验，不难。微信：要在微信开放平台申请「网站应用」，通常需要企业主体认证和已备案的域名（未核实具体要求和费用），这和用不用 Auth0 无关，Auth0 也没有内置微信连接 | Google 小；微信取决于资质 |
| 账号关联 | 同一邮箱用密码和 Google 各登一次，要不要合并、怎么防止用未验证邮箱抢占账号 | 中 |
| MFA | TOTP、恢复码；Auth0 免费版也不含 MFA，所以这一项两边差别不大 | 中 |
| 管理后台 | 现在靠 Auth0 验证邮箱来绑定管理员，自建后要自己保证这一点 | 小 |
| 安全审计与运维 | 登录日志、异常告警、依赖漏洞跟进、密钥轮换、事故响应；这是长期成本，不是一次性的 | 持续 |
| 合规 | 个人信息的存储、删除、导出请求；隐私政策里写明 | 小到中 |

粗估：一个人做到「邮箱密码 + Google + 邮箱验证 + 找回密码 + 限流」可以上线的程度，大约 2–4 周；再加上下面的迁移和前端替换，大约 4–6 周。之后每月都要留出时间维护。这个估计没有拿实际排期验证过。

## 已有用户怎么迁移

1. **先把业务表改为用 `uid`**：把 `user_id`（Auth0 ID）换成我们自己的 User ID，或者至少让认证层先把任何登录身份映射到 `uid`，再查业务表。这一步不管迁不迁都值得做，是迁移的前提。
2. **社交登录用户**：用 `user_identities` 里的邮箱或 Google 的 `sub` 对上原账号即可，基本无感。
3. **邮箱密码用户**，三选一：
   - 从 Auth0 导出密码哈希（bcrypt）导入新系统，用户无感。据我了解这需要付费套餐并提交支持工单（未核实，Auth0 价格页没有写这一项）。
   - 惰性迁移：新系统收到密码后，调 Auth0 的接口代为校验，成功就把密码用新算法存下来；跑一段时间后，剩下没登录过的用户强制重置。需要两套系统并行一段时间。
   - 所有密码用户第一次登录时走「找回密码」重设。最简单，但会流失一部分用户。
4. **前端**：替换 33 个文件里的 `useAuth0()`。比较稳的做法是先包一层自己的 `useAuth()` hook（只暴露 `isAuthenticated`、`getToken`、`login`、`logout`），把调用点都换过去，这一步可以在 Auth0 上单独上线；之后换实现时只改这一层。
5. **后端**：`checkJwt` 换成校验新签发方的 token；过渡期两种 token 都接受。`/userinfo` 的三个调用点改为读自己的用户表。

## 成本对比

| | 继续用 Auth0 | 完全自建 | 开源库 + 自己的数据库 |
|---|---|---|---|
| 现金成本 | 25,000 MAU 以内免费；超出后 Essentials 套餐 B2C 是 35 美元/月起（含 500 MAU，更多用户另算） | 发信服务、Redis/KV，每月几美元到几十美元 | 同自建 |
| 首次开发 | 0 | 大约 4–6 周（含迁移） | 大约 2–4 周（含迁移） |
| 持续维护 | 几乎为 0 | 高：安全补丁、事故响应全在自己 | 中：跟着库升级 |
| 安全风险 | 低（专业团队负责） | 高：认证是最容易出事的地方，出事就是全部账号 | 中 |
| 数据掌控 | 用户密码在 Auth0，有供应商锁定 | 完全自有 | 完全自有 |
| 体验 | 登录时地址会跳到 auth0.com；服务器在美国区（`us.auth0.com`），国内访问速度和稳定性没有实测 | 登录页完全自己控制 | 同自建 |

价格数据来自 2026-12-21 查看的 https://auth0.com/pricing ：免费版 25,000 MAU、社交连接不限、1 个自定义域名（需信用卡验证）、不含 MFA；Essentials B2C 35 美元/月含 500 MAU。

## 中间路线

| 方案 | 说明 | 适合我们吗 |
|------|------|-----------|
| **Better Auth** / **Auth.js（NextAuth）** | 开源库，数据存在我们自己的 Postgres（Neon），内置邮箱密码、OAuth、会话、部分限流。Better Auth 对 Express 和 MFA 支持更完整。仍要自己接发信、自己负责运维 | 真要迁移时首选这一类：数据在自己手里，又不用手写安全细节 |
| **Supabase Auth** | 托管服务，有免费额度（具体 MAU 数未核实），但会再引入一个外部服务和一套用户表，和现在的 Neon 并存 | 一般，等于从一家供应商换到另一家 |
| **Clerk** | 托管服务，UI 组件好，有免费额度（具体数字未核实） | 一般，同样是供应商锁定，而且国内访问情况未知 |
| **Logto / Keycloak 等自托管** | 开源、可自托管、Logto 支持微信连接器（未核实细节） | 要自己运维一台服务，和 Vercel serverless 的部署方式不太合 |

## 建议

**现在（不迁移，低成本改进）**

1. 在 Auth0 免费版配置自定义域名（例如 `login.planpingo.site`），登录时地址不再跳到 auth0.com；同时检查 Universal Login 的中文文案和品牌样式。
2. 把前端 33 处 `useAuth0()` 收拢到一个自己的 `useAuth()` hook，把业务表逐步改为按 `uid` 关联。这两步不改变用户体验，但会把以后迁移的工作量减掉一大半。

**出现下面任一情况时，再开 Ticket 做迁移**

- 月活接近 25,000，Auth0 开始收费且费用明显高于自建的维护成本；
- 需要微信登录（Auth0 没有内置，且国内用户为主时这几乎是刚需）；
- 实测国内用户打开 Auth0 登录页明显慢或失败，自定义域名也解决不了；
- 需要 MFA 等 Auth0 免费版不提供的功能。

迁移时用 Better Auth 或 Auth.js 接 Neon，按上文「已有用户怎么迁移」的顺序做，密码用户优先用惰性迁移。

## 没能确认的

- **当前月活用户数**：没有查生产数据库，也没有看 Auth0 控制台。
- **Auth0 里开了哪些登录方式**（邮箱密码、Google、其他）：只能在 Auth0 控制台看到，代码里只能从 `sub` 前缀推断。
- **Auth0 导出密码哈希的条件**：印象是需要付费套餐并提交工单，价格页上没有写，未核实。
- **微信开放平台网站应用的资质和费用**、`planpingo.site` 是否已备案：未核实。
- **Supabase Auth、Clerk 的免费额度**：未核实。
- **国内访问 `us.auth0.com` 的实际速度和成功率**：没有实测。
- 工作量估算是经验值，没有拿实际排期验证。
