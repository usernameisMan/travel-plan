# PlanPinGo

A travel planner where people pin places on a map, arrange them into day-by-day routes, and share the result.

## Language

**Route（路线）**:
A creator's work (`Packet` in code): named, day-by-day stops on a map, kept in 我的路线 (`/packets`) and shared as private, free public or code-gated (link-only sharing was removed in #185: only free public routes have a share link). Readers see the same route in 精选路线 or through a share link; a permanent code saves the reader a private copy of it.
_Avoid_: 旅行计划, 计划, 行程 (for the whole route), 攻略包; English: travel plan, plan, trip

**Place Type（地点类型）**:
The category a pinned place belongs to, chosen from a fixed list of thirteen (e.g. 热门景点, 美食餐厅, 酒店住宿); it decides how the place's marker looks on the map.
_Avoid_: marker type, icon, fileName, category

**Place Type alias**:
Another vocabulary's name for a Place Type, such as the AI planner's `scenic` / `nature` / `hotel`; always translated into a Place Type before it is shown or stored.
_Avoid_: AI type

**Share Code（分享码）**:
A single-use code (e.g. `PPG-8K4M-9X2P`) a creator makes with credits and gives or sells to a reader; redeeming it opens a code-gated route. Its type is one of **1 日码** (one route, 24 hours, 1 credit), **永久卡** (a saved copy of the route, 6 credits) or **阅读订阅码** (all of one creator's public routes for 30 days, 6 credits).
_Avoid_: 解锁码, 短码, 卡密, 钥匙, 兑换码, 订阅码 (say 阅读订阅码); English: unlock code, key

**Code-Gated（凭码解锁）**:
A sharing mode where a route is listed in 精选路线 but its stops are hidden until the reader redeems a Share Code. Generating a code for a route switches it to this mode.
_Avoid_: 付费路线, 上锁, locked route (in UI copy)

**Stamp（到过章）**:
A reader's mark that they have visited one stop of a route; the route shows how many of its stops carry one (已走 5 / 12 站). Private to the reader, and kept with their account once they sign in.
_Avoid_: 打卡, 签到, 足迹; English: check-in

**Announcement（公告）**:
A message admins publish to everyone on the site. Each publish is a new version; a person stops seeing a version once they press 已读, and only the newest version is ever shown.
_Avoid_: 通知, 消息, 弹窗 (that is only how it is displayed); English: notice, notification

### 账号

**User ID（用户 ID）**:
Our own numeric ID for a person (`user_accounts.uid`, from 100001 up), shown on the profile page and in admin, never changes. Other tables still key on the Auth0 sub for now; `user_accounts` maps one to the other.
_Avoid_: 账号 ID; calling the Auth0 sub 用户 ID (say 登录身份 / Auth0 ID)

**Sign-in Identity（登录身份）**:
One way a person signs in (Auth0 or a phone number on the website; WeChat, a phone number or the username with a mini program password in the mini program), mirrored in `user_identities` with its provider, the provider's own ID, email and profile. One User ID can have several.
_Avoid_: 账户, 第三方账号

**Username（用户名）**:
The unique `@name` a person can change at any time; creators type it to add friends or grant access.
_Avoid_: 用户 ID, 账号

**Display Name（昵称）**:
The editable name shown big on the profile page, on routes and on the creator page (`creator_profiles.display_name`); until set, the profile page shows the sign-in name.
_Avoid_: 创作者名字, 真名

### 协作流程

**Requester（需求方）**:
The person who asks for changes and accepts them on Production (`usernameisMan`).
_Avoid_: 产品, 甲方, user

**Implementer（实施方）**:
The person who builds the requested changes, together with the agents they run.
_Avoid_: 开发, 乙方

**Ticket**:
One GitHub issue in the frontend repo `travel-plan`, covering one change that can be accepted on its own; a change touching both frontend and backend is still one Ticket.
_Avoid_: 任务, 工单, 需求 (需求 means only the content of a Ticket)

**Acceptance（验收）**:
The Requester confirming on Production that a change does what the Ticket asked, then closing the Ticket; merging a PR is not Acceptance.
_Avoid_: 测试, 上线

**待确认**:
Ticket status: the Implementer has open questions and waits for the Requester to reply in the issue.

**待验收**:
Ticket status: the change is merged and deployed, waiting for Acceptance.

**暂不处理**:
Ticket marker: automatic detection skips this issue until the label is removed.
