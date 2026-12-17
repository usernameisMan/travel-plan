# PlanPinGo

A travel planner where people pin places on a map, arrange them into day-by-day routes, and share the result.

## Language

**Place Type（地点类型）**:
The category a pinned place belongs to, chosen from a fixed list of thirteen (e.g. 热门景点, 美食餐厅, 酒店住宿); it decides how the place's marker looks on the map.
_Avoid_: marker type, icon, fileName, category

**Place Type alias**:
Another vocabulary's name for a Place Type, such as the AI planner's `scenic` / `nature` / `hotel`; always translated into a Place Type before it is shown or stored.
_Avoid_: AI type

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
