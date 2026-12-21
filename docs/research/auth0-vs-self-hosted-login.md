# 继续用 Auth0，还是自建账号登录系统

- 日期：2026-12-21（第一版）；2026-12-21 补充中国大陆用户一章（第二版）；2026-12-21 按「无企业主体、未备案」改写建议，补充日本 / 新加坡区域分析（第三版）
- 来源：Ticket usernameisMan/travel-plan#201（需求方问：不用 Auth0、自己维护一套登录系统是否也不复杂；随后补充：关键问题是 Auth0 对中国用户体验不友好，国际用户很顺；再补充：问能否换成日本或新加坡的服务，项目没有企业主体，`planpingo.site` 没有备案）
- 性质：分析，不包含代码改动
- 用词按 `GLOSSARY.md`：User ID（`user_accounts.uid`）、登录身份（`user_identities` 里的一行）、Auth0 ID（Auth0 的 `sub`）

## 结论

**第三版（需求方确认：没有企业主体、`planpingo.site` 没有 ICP 备案）：第二版推荐的「中国轨用手机短信 + 微信登录」撤回——这两样都绑定企业资质，做不了。在这个前提下，把登录（和后端）挪到离大陆更近的日本 / 新加坡区域，是能做、成本也可控的改进方向，但它只能把「慢」改善一些，改变不了「跨境访问、时好时坏」这个性质。** 具体建议：

1. **先不迁移，先实测**（第 0 步不变）：确认卡住的是「整站慢」「Auth0 登录页慢 / 打不开」还是「Google 按钮没用」。
2. **零成本的几步先做**：中文界面隐藏或后置 Google 按钮、把邮箱登录放前面；清理 Universal Login 里在大陆打不开的外部资源；配 Auth0 自定义域名。
3. **如果实测确认是 Auth0 登录页慢**：在 Auth0 新建一个**日本区（`*.jp.auth0.com`）**租户替换现在的美国区租户。Auth0 不能原地改区域，要新建租户并迁用户；Google 用户重新登录即可对上，邮箱密码用户要么走「旧租户当自定义数据库」的惰性迁移，要么让他们重置密码（见下文「换到日本 / 新加坡」）。
4. **整站同步挪近**：后端 Vercel Functions 的区域现在没配置（默认在美国东部），可以改到东京 `hnd1` 或新加坡 `sin1`，但要和 Neon 数据库放在同一区域，否则每次查询都跨太平洋，反而更慢。这一步与登录无关，但对大陆用户整体体验的影响可能更大。
5. **不推荐**：为了「换区域」把 Auth0 整体换成另一家托管服务（Logto Cloud 日本区、Clerk、Supabase 等）或完全自建。它们同样只能放在境外，对大陆用户的速度和 Auth0 日本区处于同一量级，却要多付一次全量迁移的代价。唯一的例外：如果以后要做微信登录，Logto 有现成的微信连接器——但微信同样要企业资质，眼下用不上。

**更新（需求方补充了痛点之后）：问题只出在中国大陆用户身上，所以不必把 Auth0 整个换掉。建议走「双轨」：国际用户继续用 Auth0；给中国大陆用户加一套我们自己的登录（手机号短信验证码为主，微信扫码为辅），用开源库 Better Auth 接在我们自己的 Neon 上，后端同时认两种 token，两边账号都落到同一个 User ID（`uid`）。** 动手之前先做两件事：一是在大陆实测，确认慢或失败的到底是哪一步；二是确认项目有没有企业主体——短信签名和微信开放平台都基本绑定企业资质，这决定了中国这条轨能不能做、能做多少。

和第一版结论的关系：第一版说「先不自建、等出现触发条件再迁移」，其中一条触发条件就是「国内访问 Auth0 登录页明显慢或失败，自定义域名也解决不了」。需求方确认这个问题已经存在，所以现在进入「该动手」的阶段；但只针对中国用户动手，国际用户那条路不动。

几条依据（详见下文「中国大陆用户的问题」）：

1. **Auth0 在大陆没有节点，也不承诺可用。** Auth0 租户只有美国、欧盟、澳洲等区域，我们的租户在美国区（`*.us.auth0.com`）。Auth0 社区里多年有大陆用户反馈登录页慢（北京访问一次 authorize 约 2.5–7 秒）、`cdn.auth0.com` 在部分地区被阻断、时好时坏；社区回复的口径是 Auth0 在中国不提供保证。
2. **Auth0 自定义域名只解决「地址栏看起来是我们的」，基本解决不了速度。** 流量最终还是到美国的 Auth0。
3. **Auth0 缺的是中国用户习惯的登录方式。** Google 登录在大陆打不开；Auth0 没有内置微信连接，用通用 OAuth2 自定义连接接微信会卡在参数名（微信要 `appid`，Auth0 发 `client_id`）上；Auth0 的短信验证码可以接自定义短信网关，但我们的登录页本身仍在美国。
4. **完全自建替换 Auth0 不划算。** 国际用户现在用得很顺，全量迁移要把邮箱密码用户、Google 用户一起搬走，风险和工作量都大（见下文「已有用户怎么迁移」），收益只落在中国用户身上。
5. **我们的整站也部署在 Vercel，同样在大陆没有节点。** 只修登录，中国用户打开站点本身可能仍然慢；中国这条轨能把「登录额外绕到 Auth0 美国、Google 打不开、没有手机号/微信」这几处去掉，但做不到「像国内网站一样快」。要做到那一步得在大陆部署并办 ICP 备案，那是另一个量级的事。

## 换到日本 / 新加坡（第三版）

### 无企业主体、无备案，能做什么、不能做什么

| 事项 | 能否做 | 说明 |
|------|--------|------|
| 大陆服务器、大陆 CDN | 不能 | 大陆云厂商要求域名先备案；个人备案也不适用于经营性站点（我们卖积分），**是否能以个人名义备案未确认，按「不能」处理** |
| 国内短信验证码登录 | 基本不能 | 阿里云：个人认证账号的「自用」签名过不了实名报备，需企业认证（第二版已引） |
| 微信扫码登录 | 基本不能 | 微信开放平台网站应用通常需要企业开发者认证（第二版已列为未核实） |
| 香港 / 日本 / 新加坡 节点 | 能 | 不需要备案；对大陆用户仍是跨境访问，速度和稳定性随线路、运营商、时段波动 |
| 邮箱 + 密码 / 邮箱验证码登录 | 能 | 不需要任何国内资质；验证邮件进 QQ / 163 的情况仍要实测 |

结论：没有资质时，能改的只有「离得更近」和「少依赖在大陆打不开的东西」。

### 各方案能不能放在日本 / 新加坡

| 方案 | 可选的亚洲区域 | 改动和代价 |
|------|--------------|-----------|
| **Auth0 换日本区租户** | 日本（`*.jp.auth0.com`，Auth0 公有云 2023 年起提供）。没有新加坡区 | 已有租户不能改区域，只能新建日本区租户，再迁移应用、连接配置和用户。Auth0 不支持导出密码哈希（付费工单途径另说，第一版已列为未核实），邮箱密码用户需惰性迁移或重置密码；Google 用户按邮箱 / Google `sub` 对上即可，但 Auth0 ID（`sub`）会变，业务表按 Auth0 ID 关联的数据要一起改映射——这正是第一版说的「先把业务表改为按 `uid` 关联」，要先做。前端只改 Auth0 的 domain / clientId，后端改 issuer。 |
| **Logto Cloud（日本区）** | 日本（Japan East）；公开列出的区域里没有新加坡 | 等于换一家供应商，全量迁移；优点是有微信连接器，但微信资质问题不变 |
| **Clerk / Supabase Auth** | Supabase 项目可选新加坡、东京等 AWS 区域；Clerk 的数据区域选择**未确认** | 同样是换供应商 + 全量迁移；Supabase 还会多出一套用户表，和 Neon 并存 |
| **自建（Better Auth）部署在东京 / 新加坡** | 跟着我们自己的后端和 Neon 放 | 登录页直接在 `planpingo.site` 上，不再跳外站；但见第一版：开发 2–4 周、迁移和长期安全维护都在自己身上 |

补充三点（2026-12-21 核对）：

- **免费版只有一个租户**：Auth0 员工在社区的答复是 Free 订阅限一个租户，已有租户锁定在创建时的区域。所以在免费版上「换日本区」要么先删掉线上正在用的美国租户再建日本租户（切换期间无法登录，必须一次切好），要么先升级付费再并行两个租户。另开一个 Auth0 账号建日本区的测试租户用于实测是否允许，**未确认**。
- **在香港 / 日本自建反向代理挡在 Auth0 前面不可行**：Auth0 文档写明自定义域名的「自管证书」（Cloudflare 等反向代理方案）只对 Enterprise 订阅开放。
- **换区域、配自定义域名都不改变登录页静态资源的来源**：社区和文档的说法是 New Universal Login 的默认资源从 `cdn.auth0.com`（2020 年 6 月后建的租户按区域用 `cdn.<区域>.auth0.com`）加载，自定义域名只改登录页本身的域名。这些 CDN 域名在大陆的可达性**未确认**。

这几种方案对大陆用户的网络距离差不多（都在日本或新加坡），区别主要在迁移成本和维护成本。在「只改善速度」这个目标下，Auth0 换日本区的改动最小。**换到日本区后大陆的实际耗时会改善多少，没有实测，不给数字。**

### 站点本身的区域

- `apps/api/vercel.json`、`apps/web/vercel.json` 都没有配置 `regions`，Vercel Functions 用的是项目默认区域（Vercel 的默认是美国东部 `iad1`，**本项目控制台里是否改过未确认**）。
- Neon 数据库所在区域**未确认**（连接串在 Vercel 环境变量里，没有查看）。
- 照片存储已经在七牛新加坡区（见 `apps/api/.env.example`）。
- Vercel 的静态资源和页面走它的全球边缘网络，在大陆没有节点（第二版已引）；把 Functions 挪到东京 / 新加坡只影响接口，不影响静态页。
- Vercel 在亚洲可选的 Functions 区域有 `hkg1`（香港）、`hnd1`（东京）、`kix1`（大阪）、`icn1`（首尔）、`sin1`（新加坡）（Vercel 区域文档，2026-12-09 版）。函数要和数据库同区域，所以实际选哪个取决于 Neon 在哪些区域可用（Neon 区域页面这次没能打开，**未确认** Neon 是否有东京 / 香港区）。
- 想挪：Neon 新建 `ap-southeast-1`（新加坡）项目并迁移数据，Vercel Functions 区域设为 `sin1`；两者必须同区域。这是单独的 Ticket，影响所有用户（国际用户里在欧美的会变慢一些），要权衡。

> 下面「现在 Auth0 是怎么用的」到「中间路线」几节是第一版的内容，仍然有效，是「为什么不整体替换 Auth0」的依据。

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

## 中国大陆用户的问题

### 「不友好」可能出在哪几步

我没有在大陆实测，下面按 Auth0 登录流程拆开，每一步可能出的问题和依据如下。哪一步是我们用户真正卡住的，需要实测确认（见下文「第 0 步」）。

| 环节 | 现象 | 依据 / 确认程度 |
|------|------|----------------|
| 跳转到 Universal Login（`*.us.auth0.com/authorize`） | 慢，偶尔打不开 | Auth0 社区帖：北京访问 authorize 约 2.5–7 秒（2018 年，视租户区域）；多帖反映大陆登录时好时坏。没有 Auth0 官方声明，帖子大多是 2018–2022 年的，**现状未确认** |
| 登录页的静态资源（`cdn.auth0.com` 等） | 页面白屏或按钮不出来 | 社区帖称 `cdn.auth0.com` 在部分地区被阻断、与解析到的 AWS IP 有关；2025 年还有人反映自定义登录页引用的 `maxcdn.bootstrapcdn.com` 在大陆打不开。**我们的登录页现在引用了哪些外部资源、在大陆是否可达，未确认** |
| 「用 Google 登录」 | 打不开 | Google 服务在大陆普遍无法访问，这是公认情况；没有在本项目上实测 |
| 邮箱密码 / 邮件验证码 | 能用，但验证邮件可能进垃圾箱或延迟；注册要多一步收邮件 | QQ / 163 邮箱对 Auth0 默认发信服务的投递情况**未确认** |
| 没有手机号 / 微信登录 | 国内用户最习惯的两种方式都没有 | Auth0 无内置微信连接（见下文） |
| 站点本身（`planpingo.site` 在 Vercel） | 首屏可能慢 | Vercel 官方说明：在大陆没有区域和节点，不保证可用和性能，大陆托管需要 ICP 备案。**我们站点在大陆的实际速度未实测** |

### 可选方案

| 方案 | 能解决 | 解决不了 / 代价 | 粗估工作量 |
|------|--------|----------------|-----------|
| **A. Auth0 自定义域名**（如 `login.planpingo.site`） | 地址栏不再出现 auth0.com，观感更可信；Vercel 和 Auth0 社区都提到自定义域名比服务商默认域名更不容易被阻断 | 流量仍到美国的 Auth0，延迟基本不变；Auth0 文档写明认证延迟取决于租户所在区域，与自定义域名无关；登录页的静态资源是否也走自定义域名**未确认**。免费版含 1 个，需绑卡验证 | 半天，主要是 DNS 和 Auth0 控制台配置 |
| **B. 在 Auth0 里补本地登录方式** | 短信验证码：Auth0 支持用 Action 把短信转给任意自定义短信网关（可接阿里云/腾讯云）。微信：可以试 Custom Social Connection | 登录页本身仍在美国，A 的问题都还在。微信：Auth0 发的是 `client_id`，微信要 `appid`，社区答复是改不了，需要自己搭一个参数转换的中间层；且扫码方式在手机浏览器里不好用。按 Auth0 文档，旧版自定义短信网关只适用于 2025 年 3 月前创建的租户，新租户走 Custom Phone Provider，免费版是否可用**未确认** | 短信 2–4 天（不含资质）；微信 1–2 周且体验一般 |
| **C. 国内 IDaaS（如 Authing）** | 服务在国内，内置手机号、微信等登录方式 | 又多一家供应商，和 Auth0 并存或整体替换都要做账号打通；免费额度、短信计费、对海外用户的速度在官网定价页上没查到，**未确认**；我们的站点和后端仍在 Vercel | 1–2 周接入（双轨），整体替换则同「完全自建」的迁移量 |
| **D. 双轨：国际 Auth0 + 中国自建登录**（推荐） | 中国用户不再经过 Auth0 和 Google；可以提供手机号验证码和微信扫码；国际用户完全不受影响 | 两套登录要同时维护；账号合并规则要想清楚（同一个人先用邮箱、后用手机号）；登录接口跑在 Vercel 上，和站点一样在大陆没有节点 | 2–3 周（Better Auth 的手机号插件 + 我们的 Neon + 后端认两种 token），不含资质申请 |
| **E. 全量换成自建（Better Auth），国际国内都用它** | 一套系统；可同时提供 Google、邮箱、手机号、微信 | 要迁走全部已有用户（密码哈希导出或惰性迁移，见上文），国际用户体验有被改坏的风险；收益和 D 在中国用户这边一样 | 4–6 周 + 迁移期并行 |
| **F. 大陆单独部署 + ICP 备案** | 唯一能让中国用户「像国内网站一样快」的做法 | 要有企业主体办备案、在国内云上再部署一套前后端（还涉及数据库、地图服务），维护两套部署 | 远超本 Ticket 范围 |

### 双轨（方案 D）大致怎么做

1. **前端**：登录入口按语言或用户选择分流——「手机号 / 微信登录」走我们自己的登录页（就在 `planpingo.site` 上，不跳外站），「邮箱 / Google 登录」走 Auth0。先把 33 处 `useAuth0()` 收拢成自己的 `useAuth()`（第一版建议里本来就有这一步），里面根据当前会话来自哪一边，返回对应的 token。
2. **后端**：`api/middleware/auth.ts` 同时接受两个签发方的 token：Auth0 的 RS256 token 照旧校验；我们自己签发的 token 用自己的密钥校验。两者都先映射到 `user_accounts.uid` 再进业务逻辑。前提是业务表从「按 Auth0 ID」改为「按 `uid`」关联（第一版建议里同样有这一步），否则自建登录的用户在业务表里没有 Auth0 ID 可用。
3. **账号**：自建登录的每个身份（手机号、微信 unionid）写进 `user_identities`，provider 记为自己的值。已有用户可以在设置页里「绑定手机号」，把手机号身份挂到现有 `uid` 上；新用户直接建新 `uid`。不按「邮箱相同就自动合并」做，避免账号被抢占。
4. **短信**：用阿里云或腾讯云短信。Better Auth 的手机号插件只负责验证码逻辑，发送由我们自己实现（`sendOTP` 回调），插件默认每个验证码最多试 3 次；另外要按手机号和 IP 限流，防止被刷短信费——这需要 Redis / KV。
5. **微信**（可以第二期做）：Better Auth 有微信登录 provider，目前支持「网站应用」扫码登录；手机浏览器里扫码不方便，微信内打开要走公众号网页授权，那是另一套资质。

### 做中国这条轨的前提

- **企业主体（关键）**：阿里云短信的官方说明是，个人认证账号申请「自用」签名通不过实名报备，需要升级为企业认证，或申请「他用」资质并提供主体授权书；签名要用发送方的全称、简称或注册商标。微信开放平台「网站应用」通常需要企业开发者认证，社区普遍说认证费 300 元/年（**未在微信官方页面核实**）。如果项目目前没有企业主体，短信和微信都很难做，中国轨就只剩「邮箱验证码 + 自己的登录页」这种弱一些的形式。
- **备案**：微信网站应用是否要求回调域名已备案，搜索结果里没有可靠说法，**未确认**；`planpingo.site` 是否已备案，**未确认**。
- **短信费用**：按条计费，需要限流和人机验证防刷；具体单价未查。
- **隐私合规**：收集手机号要在隐私政策里写明用途和保存期限。

### 第 0 步：先实测

在决定之前，花半天到一天确认「不友好」具体是哪一步：

1. 找一两位在大陆的用户（不开代理），分别用电脑和手机打开 `planpingo.site`、点登录，记录：站点首屏多久出来、跳到登录页多久、登录页是否完整、Google 按钮能否用、邮箱验证信多久到、进没进垃圾箱。
2. 用国内的网站测速 / 拨测工具测 `planpingo.site` 和 `dev-…us.auth0.com`（我们的租户域名）在各省的可达性和耗时。
3. 如果结果是「站点本身就很慢」，那问题主要在 Vercel 而不只是 Auth0，只改登录收益有限，需要另开 Ticket 讨论方案 F 之类的部署问题；如果「站点还行、就是登录慢 / 失败 / 没有想用的登录方式」，按方案 D 做。

## 建议

**第三版**：见文首「结论 · 第三版」。第二版建议里的第 3 条（企业主体 → 短信、微信）和方案 D 的短信 / 微信部分在当前前提下不成立；有了企业主体后再回到第二版。

**（第二版，针对中国大陆用户的体验问题）**

1. **第 0 步，实测（半天到一天）**：按上一节的方法在大陆实测，确认卡在哪一步。
2. **马上能做、几乎零成本**：
   - 配 Auth0 自定义域名（方案 A），并检查 Universal Login 有没有引用 Google 字体、bootstrapcdn 之类在大陆打不开的外部资源，有就去掉；
   - 中文界面下，把邮箱登录放在 Google 按钮前面，或者对中文用户隐藏 Google 按钮，减少「点了没反应」；
   - 前端收拢成自己的 `useAuth()`，业务表改为按 `uid` 关联——这两步是双轨的前置条件，单独上线也不影响用户。
3. **确认企业主体**：有企业主体，就按方案 D 做中国轨：第一期手机号短信验证码登录，第二期微信扫码登录。没有企业主体，短信和微信基本做不了，先只做第 2 条，再看实测结果决定。
4. **不建议**：整体替换 Auth0（方案 E），国际用户那条路没坏，不值得冒迁移风险；也不建议在 Auth0 里硬接微信（方案 B 的微信部分），工作量不小、体验还差。
5. **国内 IDaaS（方案 C）作为备选**：如果不想自己维护中国轨的验证码、限流和账号逻辑，可以拿 Authing 等做对比，但要先拿到它的价格和海外访问情况。

每一步建议单独开 Ticket（实测、自定义域名与登录页清理、`useAuth()` 与 `uid` 改造、手机号登录、微信登录）。

**第一版建议（仍然有效的部分）**：如果将来月活接近 25,000 或需要 MFA，再评估整体迁移；迁移时用 Better Auth 或 Auth.js 接 Neon，按「已有用户怎么迁移」的顺序做，密码用户优先惰性迁移。

## 没能确认的

- **当前月活用户数**：没有查生产数据库，也没有看 Auth0 控制台。
- **Auth0 里开了哪些登录方式**（邮箱密码、Google、其他）：只能在 Auth0 控制台看到，代码里只能从 `sub` 前缀推断。
- **Auth0 导出密码哈希的条件**：印象是需要付费套餐并提交工单，价格页上没有写，未核实。
- **微信开放平台网站应用的资质和费用**：未核实。
- **Supabase Auth、Clerk 的免费额度**：未核实。
- 工作量估算是经验值，没有拿实际排期验证。
- **Auth0 在大陆的现状**：依据只有 Auth0 社区的用户帖子（多为 2018–2022 年，另有一条 2025 年的），没有 Auth0 官方说明，也没有在大陆实测我们的租户域名和 `cdn.auth0.com`。查过：community.auth0.com 的 china 标签下多个帖子、Auth0 自定义域名文档。
- **Auth0 自定义域名后，登录页静态资源是否也走自定义域名**：未确认。
- **Auth0 新租户的 Custom Phone Provider 在免费版是否可用**：未确认，查过 Auth0 短信 / 自定义短信提供商文档。
- **Authing 的免费额度、短信与微信登录计费、海外访问速度**：官网定价页没有公开数字，未确认。
- **微信开放平台网站应用的资质、认证费（社区普遍说 300 元/年）、回调域名是否需备案**：只查到论坛和旧新闻，没有找到微信官方页面，未确认。
- ~~项目是否有企业主体、`planpingo.site` 是否已备案~~：需求方 2026-12-21 确认两者都没有。
- **QQ / 163 邮箱对 Auth0 发信的投递情况、`planpingo.site` 在大陆的打开速度**：未实测。

- **Auth0 日本区租户能否在免费版创建、新建流程是否正常**：查到 Auth0 公有云服务端点文档列出了 jp 区域；Auth0 社区 2026 年 9 月有人反映新建日本区租户卡在 onboarding，没有答复。未亲自尝试。
- **Clerk 是否能选亚洲数据区域**：未确认，没有查到官方说明。
- **Vercel 项目默认 Functions 区域、Neon 数据库区域**：仓库里没有配置，需在控制台确认。
- **能否以个人名义为本站办理 ICP 备案**：未确认，按「不能」处理。

## 参考

- Auth0 公有云服务端点（含 jp 区域）：https://auth0.com/docs/troubleshoot/customer-support/operational-policies/public-cloud-service-endpoints
- Auth0 社区「Change the Location of Existing Tenant」：https://community.auth0.com/t/change-the-location-of-existing-tenant/117242
- Auth0 支持文章「Migrating Database Users from One Tenant to Another Tenant」：https://support.auth0.com/center/s/article/Migrating-Database-users-from-one-tenant-to-another-tenant
- Auth0 社区「Initial onboarding stuck … need Japan-region tenant」：https://community.auth0.com/t/initial-onboarding-stuck-at-profile-404-need-japan-region-tenant/203678
- Classmethod「Auth0 東京リージョン開設」：https://dev.classmethod.jp/articles/opened-auth0-tokyo-region/
- Auth0「Create Tenants」（区域列表 AU / CA / EU / JP / UK / US）：https://auth0.com/docs/get-started/auth0-overview/create-tenants
- Auth0 社区「Replacing my only Free tenant (US) with an EU tenant」（免费版一个租户）：https://community.auth0.com/t/replacing-my-only-free-tenant-us-with-an-eu-tenant/205538
- Auth0 自定义域名（自管证书需 Enterprise）：https://auth0.com/docs/customize/custom-domains
- Vercel 区域列表：https://vercel.com/docs/regions
- Supabase 区域列表：https://supabase.com/docs/guides/platform/regions
- Logto Cloud 日本区公告：https://blog.logto.io/announcing-japan-region
- Auth0 社区 china 相关帖子：https://community.auth0.com/tag/china
- Auth0 社区「Problem with latency in China」：https://community.auth0.com/t/problem-with-latency-in-china/9319
- Auth0 社区「Cdn.auth0.com not working in China」：https://community.auth0.com/t/cdn-auth0-com-not-working-in-china/10964
- Auth0 社区「Support For Users in China」：https://community.auth0.com/t/support-for-users-in-china/88611
- Auth0 社区「Universal login maxcdn.bootstrapcdn.com blocked in china?」：https://community.auth0.com/t/universal-login-maxcdn-bootstrapcdn-com-blocked-in-china/184193
- Auth0 社区（微信 `appid` 参数）：https://community.auth0.com/t/rename-auth-param-client-id-to-appid-in-url/27451
- Auth0 自定义短信提供商：https://auth0.com/docs/customize/phone-messages/configure-phone-messaging-providers/configure-a-custom-phone-provider
- Vercel「Accessing Vercel hosted sites from mainland China」：https://vercel.com/kb/guide/accessing-vercel-hosted-sites-from-mainland-china
- Better Auth 手机号插件：https://better-auth.com/docs/plugins/phone-number
- Better Auth 微信登录：https://better-auth.com/docs/authentication/wechat
- 阿里云短信资质说明：https://help.aliyun.com/zh/sms/user-guide/qualification-application-description
