# PlanPinGo — 微信小程序（apps/miniprogram）

给读者用的微信小程序：输入分享码解锁路线、搜索免费路线、在路上看地图和站点，另有收藏、到过章、行前清单等。仓库级说明见根目录 `AGENTS.md`，先读它；接口在 `../api`。

## 技术栈

微信原生小程序（WXML / WXSS / JavaScript），没有 npm 依赖、没有 `package.json`，不参与 pnpm workspace 和 Vercel 构建。用微信开发者工具打开 `apps/miniprogram` 目录。

## 文件

```
project.config.json                  # 公开的工程配置，appid 是占位的 touristappid
project.private.config.example.json  # 复制成 project.private.config.json 后填真实 AppID（已被 git 忽略）
miniprogram/
├── config.js             # 后端地址 API_ORIGIN（开发者工具的模拟器直接连后端域名，其余连网站域名）
├── utils/
│   ├── api.js            # 请求封装、微信登录、会话续期、兑换分享码
│   ├── recognize.js      # 识别输入框里的内容：分享码 / 路线或创作者链接 / 搜索词
│   ├── route.js          # 接口数据 → 页面和地图用的数据
│   ├── text.js           # 全部文案，只有中文
│   ├── storage.js        # 读写本机存储，失败时不报错
│   ├── copies.js         # 看过的路线存在本机：断网可看、最近看过
│   ├── stamps.js         # 「到过」章：先存本机，再同步到账号
│   ├── departure.js      # 出发日期和每天的实际日期
│   ├── gcj.js            # WGS-84 → GCJ-02（微信地图用 GCJ-02）
│   └── placeTypes.js     # 地点类型的名称
├── templates/card.*      # 路线列表的一行
└── pages/
    ├── index/            # 查攻略：公告、输入框、最近看过、免费路线（最新 / 热门）
    ├── mine/             # 我的路线：已解锁的、收藏的、自己的、阅读订阅；小工具入口
    ├── route/            # 路线详情：地图、按天切换、站点；没解锁时是输入分享码的页面
    ├── creator/          # 创作者主页：简介和路线
    ├── checklist/        # 行前清单，只存本机
    └── feedback/         # 意见反馈，进管理后台
```

## 登录

`wx.login` 的 code 交给 `POST /api/wechat/session`，换回 7 天有效的会话，存在本机。剩余不到 1 天或后端返回 401 时自动重新登录。只看免费路线不会触发登录；用分享码、收藏、存副本、反馈，或在「我的路线」点「登录」时才登录。按钮只写「登录」，不写「微信登录」（运营规范 2.5.14 不许登录界面用「微信」字样造成误认）。

## 约定

- AppID 只写在 `project.private.config.json`，AppSecret 只放后端的 Vercel 环境变量，都不提交。
- 提交审核的版本和线上版本必须一样，不按版本或审核状态隐藏功能；输入框要写明可以输入分享码（微信小程序运营规范 2.5.19，讨论见 travel-plan#230）。
- 文案只写中文，加在 `utils/text.js`。
- 不要按 `envVersion` 切换后端地址：微信审核用的就是 `develop` 版本，审核员会连到没加白名单的域名。
- 凭码路线只有解锁后才存到本机（`copies.js`），到期或重新锁上就删掉；断网时也不能看过期的。锁定的路线在列表里只写「需要分享码」。
- 不做公开评论、不在小程序里发布路线（要接内容安全检测，2.5.18）、不做 AI 规划（深度合成类目要算法备案）。意见反馈只有管理员能看到。
- 小程序里不出现买码、积分、付款的入口，不显示创作者联系方式，也不引导去网站付款（虚拟商品只能走微信的虚拟支付）。搜索和创作者主页只列免费路线，创作者主页另外列出读者已解锁的。
- 没解锁的路线不显示站数、天数、地点类型和地图。凭码路线不开放微信转发，因为转发卡片默认是页面截图。从朋友圈打开的是单页模式（场景值 1154），不能登录、跳转和导航，页面上不显示这些按钮。
- 不读剪贴板、不取定位、不要手机号，目前不需要用户授权。要加这些能力时，先在微信后台更新《用户隐私保护指引》。
- 颜色取自 `DESIGN.md`；只用系统字体（加载网页字体要另配下载域名）。
- 地图上的虚线只表示先后顺序，没有接路线规划。

## 预览和发布

1. 复制 `project.private.config.example.json` 为 `project.private.config.json`，填 AppID；里面的 `urlCheck: false` 让开发者工具不检查域名。
2. 正式版要在微信后台「服务器域名」的 request 合法域名里加上 `config.js` 的域名。微信要求这个域名已备案。
3. 后端要配好 `WECHAT_MP_APPID`、`WECHAT_MP_SECRET`、`SESSION_TOKEN_SECRET`。
4. 上传和提交审核由需求方在微信开发者工具和微信后台完成。
