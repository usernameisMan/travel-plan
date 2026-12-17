# Ticket 统一放在前端仓库的 GitHub Issues，验收后手动关闭

需求原先通过 Teams 消息传递，没有记录。我们决定用 GitHub Issues 记录 Ticket，以及 agent 的计划、实施结果和测试结果，因为 PR、代码和 Vercel 构建都在 GitHub 上，issue 和 PR 能直接互相关联，agent 用 `gh` 即可读写。所有 Ticket 都放在前端仓库 `travel-plan`：它是私有仓库（后端仓库是公开的，计划和测试记录不该公开），而且跨前后端的需求只需一个 Ticket，后端 PR 用 `usernameisMan/travel-plan#N` 全名引用。PR 正文不用 `Closes`：线上测试只能在合并后的 Production 上做，所以由需求方验收后手动关闭 Ticket。

## Considered Options

- Notion / Linear / Jira：Ticket 与 PR 关联不上，或需要另外的账号和集成，对两个人的协作偏重。
- 每个仓库各自放 Ticket：跨前后端的需求要拆开或重复，后端仓库的记录会公开。
- 新建专门的 Ticket 仓库：多维护一个仓库，收益不大。
