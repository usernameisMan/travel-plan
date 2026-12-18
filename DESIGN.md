---
name: PlanPinGo
description: AI 旅行地图攻略：创作者在地图上做逐日路线，读者凭码解锁、路上跟着走
colors:
  cutting-mat: "#DCEFE5"
  paper: "#FFFDF9"
  paper-warm: "#FFF9EC"
  ink: "#3A3532"
  ink-soft: "#5A524D"
  ink-muted: "#6E6560"
  peach-ink: "#F2836B"
  peach-ink-deep: "#B4452E"
  mint-ink: "#3FAF8F"
  mint-ink-deep: "#2A7D66"
  mint-button: "#4CB89A"
  butter: "#F2C14E"
  butter-ink: "#D99A1E"
  sky-ink: "#5B9BD5"
  sky-ink-deep: "#356FA6"
typography:
  display:
    fontFamily: "ZCOOL KuaiLe, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "58px"
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: "0.01em"
  headline:
    fontFamily: "ZCOOL KuaiLe, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "42px"
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: "0.01em"
  title:
    fontFamily: "ZCOOL KuaiLe, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "28px"
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: "0.03em"
  lead:
    fontFamily: "Onest, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.85
  body:
    fontFamily: "Onest, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.8
  label:
    fontFamily: "Onest, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "18px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.04em"
  small:
    fontFamily: "Onest, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 1.7
  numeral:
    fontFamily: "Fredoka, Onest, PingFang SC, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.2
    fontFeature: "\"tnum\""
  hand:
    fontFamily: "LXGW WenKai GB Screen, Kaiti SC, STKaiti, KaiTi, serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  cover: "4px"
  sheet: "8px"
  code: "10px"
  card: "12px"
  control: "14px"
  field: "18px"
  pill: "999px"
spacing:
  sheet-x: "56px"
  sheet-y: "60px"
  section: "104px"
  control-gap: "14px"
  mobile-gutter: "12px"
components:
  button-primary:
    backgroundColor: "{colors.peach-ink}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.field}"
    padding: "0 26px"
    height: "60px"
  button-primary-hover:
    backgroundColor: "#F49079"
  button-redeem:
    backgroundColor: "{colors.mint-button}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 24px"
  input-entry:
    backgroundColor: "#FFFFFF"
    textColor: "{colors.ink}"
    typography: "{typography.lead}"
    rounded: "{rounded.field}"
    padding: "0 20px"
    height: "60px"
  input-code:
    backgroundColor: "#FFFFFF"
    textColor: "{colors.ink}"
    typography: "{typography.numeral}"
    rounded: "{rounded.control}"
    padding: "0 16px"
  chip-example:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 15px"
    height: "36px"
  chip-example-hover:
    backgroundColor: "#F2C14E38"
  button-login:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 22px"
    height: "38px"
  paper-sheet:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.sheet}"
    padding: "60px 56px"
  postcard:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.sheet}"
    padding: "12px 12px 18px"
  make-strip:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.sheet}"
    padding: "52px 56px 44px"
  code-ticket:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.numeral}"
    rounded: "{rounded.control}"
    padding: "30px 26px 24px"
  code-tag:
    backgroundColor: "#F2836B12"
    textColor: "{colors.peach-ink-deep}"
    typography: "{typography.numeral}"
    rounded: "{rounded.code}"
    padding: "5px 12px"
---

# Design System: PlanPinGo

> 视觉世界正在迁移（进度见 usernameisMan/travel-plan#157）：首页 `/`、全站外壳（顶栏、整站切割垫底色、加载 / 错误 / 登录门、`/login`）和 shadcn 基础组件已换成下面的「橡皮章手账」，其余页面的内容仍按旧的路牌蓝体系，见文末「尚未迁移的页面」。改哪个页面，就按那个页面所在的世界做；不要把两套混在一页里。唯一的临时例外：外壳和基础组件先于各页面迁移，迁移期间未迁移页面会是「手账顶栏 + 切割垫 + 旧内容」，其中的 shadcn 按钮、输入框、弹窗已是手账样式。

## Overview

**Creative North Star: "橡皮章手账"（The Rubber-Stamp Travel Journal）**

页面是一块薄荷绿切割垫上的几张手账纸：每条路线的每一站是一枚手刻的橡皮章，做路线就是把章一枚枚按进旅行手账。纸张带细微纸纹和柔和投影，四角用和纸胶带贴住；章面边缘粗糙、带漏墨，像真的按出来的。颜色来自四盒印泥（蜜桃、薄荷、天空、黄油），压在暖墨色的字和描边上。

这个世界的温度来自材料本身：切割垫的格线、纸纹、胶带、虚线、印泥。控件是「文具」：2px 墨色描边、主按钮下方一道按键式的压痕，按下去会沉。界面上真正热闹的只有章面和印泥色，正文和说明保持安静、好读。

明确拒绝：深色 SaaS 首屏配产品截图和一颗蓝按钮的品类默认样子；促销型 OTA 的大红、倒计时和弹窗；emoji 图标、闪烁和发光；黑底霓虹、毛玻璃。

**Key Characteristics:**
- 切割垫做底，纸张做面：内容永远在纸上，纸放在垫上。
- 四种印泥色各管一站或一步，暖墨色写字和描边。
- 章面用 SVG 画，过一遍「刻痕 + 漏墨」滤镜，不用位图或 emoji。
- 三种字各司其职：ZCOOL 快乐体做标题，Fredoka 写数字和码，霞鹜文楷写手写旁注。
- 动效都是「按章」：落下、压扁、回弹、墨迹晕开。

## Colors

暖白纸、暖墨色和四盒低饱和印泥，铺在一块薄荷切割垫上。全部 token 在 `apps/web/src/components/home/home.module.css` 的 `.home` 上（`--mat`、`--paper`、`--ink` 等），只在首页作用域内有效。

### 底与纸
- **切割垫 Cutting Mat** (#DCEFE5, `--mat`)：整页底色，叠两层格线：120px 大格 `rgba(42,125,102,.15)`（`--mat-line`）、24px 小格 `rgba(42,125,102,.075)`（`--mat-line-2`）。
- **纸 Paper** (#FFFDF9, `--paper`)：所有纸张、标签按钮、码输入卡的底色，带 180px 的 SVG 噪点纸纹。
- **暖纸 Paper Warm** (#FFF9EC)：价格纸专用，和普通纸区分开。
- 输入框内部用纯白 #FFFFFF，让可输入区在纸上跳出来。

### 墨
- **墨 Ink** (#3A3532, `--ink`)：标题、正文、2px 控件描边、按钮文字。在切割垫上 10.1:1。
- **淡墨 Ink Soft** (#5A524D, `--ink-2`)：副标题、说明、导航链接，在纸上 7.5:1。
- **灰墨 Ink Muted** (#6E6560, `--ink-3`)：元信息、小字、页脚说明，在纸上 5.6:1。

### 印泥
- **蜜桃 Peach Ink** (#F2836B, `--peach`)：主按钮底色、Logo 图钉、导航下划线；**深蜜桃** (#B4452E, `--peach-deep`) 用于错误提示、分享码文字、输入框聚焦描边、光标。
- **薄荷 Mint Ink** (#3FAF8F, `--mint`)：空封面插图；兑换按钮用略浅的 #4CB89A（`--mint-btn`），让墨色文字对比度达到 4.97:1；**深薄荷** (#2A7D66, `--mint-deep`) 用于文字链接、成功提示、码输入聚焦。
- **黄油 Butter** (#F2C14E, `--butter`)：只做半透明的荧光笔底（标题重点词 62%、选中文字 45%）、条纹胶带、例子按钮悬停底；**黄油印泥** (#D99A1E, `--butter-deep`) 是第四枚章的墨色。
- **天空 Sky Ink** (#5B9BD5, `--sky`)：第三枚章、圆点胶带；**深天空** (#356FA6, `--sky-deep`) 是键盘焦点框颜色。

章的墨色顺序固定：薄荷、蜜桃、天空、黄油印泥（`DaySample.tsx`、`SellingSteps.tsx` 的 `INKS`）。

### Named Rules
**The Ink Pad Rule.** 饱和的印泥色只出现在章面、胶带、主按钮和荧光笔底；文字一律用墨色三档或深色印泥（`-deep`），浅印泥色不直接写字。

**The Mat-and-Paper Rule.** 分区标题和一两行说明可以直接写在切割垫上；表单、卡片、长段文字必须在纸上。垫上另外只放页头、页脚和贴着胶带的明信片。

## Typography

**字体（首页）：** 全部在 `apps/web/src/app/layout.tsx` 用 `next/font` 自托管，都不预加载，只有用到这些字的页面才下载。
- **标题：ZCOOL 快乐体**（`--font-zcool`，CSS 里是 `--display`）：圆润、手刻感的中文字，只有 400 一个字重，层级全靠字号；按 unicode-range 分片加载。
- **数字、码、字标：Fredoka**（`--font-fredoka`，CSS 里是 `--round`，500 / 600）：圆头字，配合 `.num` 用等宽数字。
- **手写旁注：霞鹜文楷 GB 屏幕版**（`--font-wenkai`，CSS 里是 `--hand`）：子集化到首页用到的字（`src/app/fonts/lxgw-wenkai-gb-screen-home.woff2`，重切方法见 `fonts/README.md`）。改首页手写文案后要重切子集，否则新字会回落到楷体。
- **正文：** 继承全站的 Onest + 苹方 / 思源黑体（`font-sans`），不另设。

### Hierarchy
- **Display**（ZCOOL 400，58px，行高 1.3，字距 0.01em，`text-wrap: balance`；手机 `clamp(30px, 8.6vw, 38px)`）：首屏两行标题，重点词用黄油荧光笔底。
- **Headline**（ZCOOL 400，38–44px，行高 1.3）：每张纸的大标题（卖路线 42px、真实路线 38px、收尾 44px）。
- **Title**（ZCOOL 400，26–32px，字距 0.03–0.04em）：卡片标题（价格 28px、兑换 26px）、示例日「成都 第 1 天」32px。
- **Lead**（400，17px，行高 1.85，最宽 30em）：首屏副标题；手机 15.5px。
- **Body**（400，14.5–16px，行高 1.8）：步骤说明、分区导语，`text-wrap: pretty`。条目名和按钮用 700。
- **Small**（400，12.5–13.5px，行高 1.7–1.9）：元信息、小字说明、图例。
- **Numeral**（Fredoka 600，14–18px，等宽数字）：积分、价格、分享码、站点序号。
- **Hand**（文楷 400，15–17px，行高 1.45–1.6）：输入框上方的手写标签、章旁的小贴士、静物旁注。

### 两个世界共用的规则
- 苹方最粗只到 600：中文层级不能只靠 700 和 600 的差别。不用 `font-black`。
- 中英文、数字相邻处由浏览器自动加细空格（`text-autospace`）。
- 手机和触屏上输入框字号至少 16px，避免 iPhone Safari 聚焦缩放（首页输入框是 17px）。
- 未迁移页面的字体栈、字距 token 和字号层级见「尚未迁移的页面 › 字体」。

### Named Rules
**The Three Hands Rule.** 一种字只做一件事：快乐体只写标题，Fredoka 只写数字和码，文楷只写旁注。不要用快乐体写正文，也不要用文楷写按钮。

## Layout

- **纸张宽度**：大纸 1360px，两侧至少留 24px（`max-width: calc(100% - 48px)`）；手机两侧各 12px。首屏纸高 800px，左栏 612px，右栏放示例日。
- **纸内边距**：一般 60px 56px；首屏左栏 78px 40px 36px 72px；收尾纸 68px 88px 60px；手机首屏 34px 20px。
- **分区节奏**：纸与纸之间上下 96–120px。首页按顺序分七段，相邻两段不用同一种版式：
  1. 首屏大纸（输入框 + 示例日）；
  2. 「从一句话到能跟着走的地图」：标题在垫上，下面一张横向长纸，三枚章用虚线小路串成一条路；
  3. 卖路线四步：左边标题和说明直接放在垫上、滚动时固定不动，右边 880px 的纸上是盖章小路；
  4. 码型和价格：整宽暖纸，三种码做成三张票并排；
  5. 兑换分享码：1080px 宽的一条横向纸，左边文字、右边输入框；
  6. 真实路线明信片；
  7. 收尾大纸。
- **页头**：放在切割垫上，高 72px（手机 64px），Logo 字标在左，导航链接间距 30px。
- **断点**：1199px（首屏和卖路线改单栏）、1023px、900px（三步长纸改竖排、小路改成向下走，票和兑换纸改单列，明信片两列）、760px（手机）；`hover: none` 时把「点一下」类提示换成触屏版。
- **触控区**：链接、语言切换、Logo 至少 44px 高。

## Elevation & Depth

纸张抬起：每张纸像真的放在垫上，有一道长而柔的落影和一道贴地的短影，影子带一点切割垫的绿。控件不浮，靠描边和压痕表达「可按」。

### Shadow Vocabulary
- **纸张 Sheet Rest**（`0 22px 40px -22px rgba(36,80,64,.42), 0 2px 5px rgba(36,80,64,.12)`）：所有 `.paper`。
- **明信片抬起 Postcard Lift**（`0 28px 40px -24px rgba(36,80,64,.5), 0 2px 5px rgba(36,80,64,.12)`）：真实路线卡片悬停 / 聚焦，同时上移 6px、转正。
- **按键压痕 Key Press**（`0 4px 0 -1px rgba(58,53,50,.85)`，主按钮再叠 `0 12px 18px -10px rgba(180,69,46,.55)`）：只用在主按钮和兑换按钮；按下时压痕收到 1px，按钮下沉 3px。
- **便签 Tag Float**（`0 12px 22px -12px rgba(58,53,50,.45)`）：章上弹出的站点便签。
- **登录胶囊 Pill Lift**（`0 6px 12px -6px rgba(40,60,50,.45)`）：登录按钮悬停。
- **章抬起 Stamp Lift**（`drop-shadow(0 10px 8px rgba(58,53,50,.16))`）：章面悬停上移 7px、转 -2°。

### Named Rules
**The Press Not Float Rule.** 硬边压痕只属于「按下去就会发生事」的两颗按钮；卡片、纸、标签都用柔影，不加硬边偏移阴影。

## Shapes

- **纸张 8px**：大纸、三步长纸、价格纸、兑换纸、明信片；纸可以轻微转角（三步长纸 -0.3°、价格纸 0.3°、兑换纸 -0.5°、明信片 -1.2° / 0.8° / -0.4° 轮换）。
- **票 14px**：码型票，2px 墨色描边，顶部 10px 印泥色条，下面一道虚线齿孔。
- **输入和主按钮 18px**：首屏 60px 高的输入框和「开始做路线」；手机菜单纸也用 18px。
- **控件 14px**：码输入框、兑换按钮、导航提示条、菜单按钮。
- **12px**：积分包格子、章旁便签底。**10px**：分享码标签。**4px**：明信片封面图。
- **胶囊 999px**：例子按钮、登录按钮。**圆形**：站点序号、步骤圈。
- **描边**：控件 2px 墨色实线；次要控件和卡片内条目 1.5px 墨色；占位、示意、分隔用 1.5px 虚线（墨色 20–55% 透明度）。码输入框未聚焦时是 2px 虚线，聚焦变实线。
- **和纸胶带**：34px 高、两端锯齿撕口（SVG mask），`mix-blend-mode: multiply`；四种花纹：黄油斜条纹、天空圆点、蜜桃方格、薄荷竖条纹。斜贴在纸角（约 ±36°）或纸顶居中（约 -3°）。

## Components

### Buttons
- **主按钮「开始做路线」**：蜜桃底、2px 墨色描边、墨色 700 18px 字、字距 0.04em、60px 高、18px 圆角，下方按键压痕。悬停变 #F49079 并上移 1px；按下下沉 3px、压痕收起；提交中 `cursor: progress`。成功时在按钮旁按下一枚深蜜桃的「收到」章（2.6s 后淡出）。
- **兑换按钮**：薄荷底、2px 墨色描边、700 17px、字距 0.1em、14px 圆角，压痕和按下同主按钮。
- **登录胶囊**：纸底、1.5px 墨色描边、500 15px、38px 高（手机菜单里 44px），悬停上移 1px 加胶囊阴影。
- **例子按钮**：纸底、1.5px 墨色 50% 虚线、500 14px、36px 高胶囊；悬停变实线墨色描边、黄油 22% 底、上移 1px。
- **焦点**：除输入框外，键盘焦点是 2.5px 深天空实线、偏移 3px、8px 圆角。

### Inputs
- **想法输入框**：白底、2px 墨色描边、18px 圆角、60px 高、17px 字、左右 20px；占位符 #857B75。聚焦描边变深蜜桃、外圈 4px 蜜桃 22% 光环；出错时描边深蜜桃并左右轻晃一次（`nudge` 360ms）。上方是文楷手写标签，下方是提示行（错误深蜜桃、成功深薄荷）。
- **分享码输入框**：白底、2px 墨色虚线、14px 圆角、Fredoka 600 17px、字距 0.06em、自动大写。聚焦变深薄荷实线、外圈 4px 薄荷 20% 光环。

### Navigation
页头在切割垫上：Logo 是蜜桃色「圈中图钉」加 Fredoka 600 23px 的「PlanPinGo」字标；导航链接 15px 淡墨，悬停 / 当前页由左到右长出 2px 蜜桃下划线并变墨色（当前页 700）。手机折叠为 44px 菜单按钮，菜单是一张从顶部落下的纸（18px 圆角、顶端贴一条胶带），菜单项 52px 高、17px、虚线分隔。

两份实现、同一个样子：首页用 `components/home/HomeHeader.tsx`（样式在 `home.module.css`），其他页面用 `app/layout.tsx` 的 `NavigationBar`（Tailwind + `.j-navlink` / `.j-pill`），代码各自独立，改一处要对照另一处。站内顶栏的差别：
- 桌面（≥1024px）高 72px，链接、语言切换（地球 + 当前语言，点一下切到另一种）、账户在一行；1024px 以下高 64px，账户（登录胶囊或头像胶囊）留在顶栏，链接和语言切换收进菜单纸，当前页前面一枚蜜桃小圆点。
- 编辑器 `/createTravelPlan` 是 48px 的紧凑顶栏，只有字标和账户，底边一道 10% 墨色细线。`/login` 和首页不显示站内顶栏。
- 账户菜单：头像胶囊（纸底、1.5px 墨线，无头像时是蜜桃圆片上的 Fredoka 首字母），点开是一张 1.5px 墨线、12px 圆角的纸，条目 44px 高、淡墨，悬停黄油底；「退出登录」是深蜜桃。Esc 和点外面都能关。
- 菜单纸打开时焦点进关闭按钮，关上回到菜单按钮；Esc、点遮罩、换页都会关。顶栏带 `data-nav-hide`（导航模式下手机隐藏）和 `safe-top`。

### Stamp（标志性组件）
一枚手刻橡皮章：150px 见方的 SVG，形状随地点（圆章文字沿弧线排、方章、椭圆章），填充单一印泥色，过 `#ppg-ink` / `#ppg-ink2` 滤镜（轻微位移做刻痕、颗粒蒙版做漏墨，定义在 `InkDefs.tsx`，每页只渲染一次）。左上角 26px 墨色圆形序号（Fredoka）。章下是站名（700 15px）、地点类型（12.5px 灰墨 + 7px 色点）和文楷小贴士。悬停 / 聚焦弹出纸便签：白底、1.5px 墨色描边、`6px 16px 16px 16px` 圆角、左侧打孔圆点。示例内容必须带「示意」虚线标签。

### Paper Sheet & Postcard
- **纸张**：纸色 + 纸纹 + Sheet Rest 阴影 + 8px 圆角，角上贴两条胶带；纸内容在胶带和纸面印痕之上。
- **明信片**（真实路线）：12px 12px 18px 内边距，顶部 600:260 封面图（4px 圆角，无图时薄荷插图），下面 700 17px 两行截断标题和 13.5px 灰墨元信息，顶部一条胶带；三张一组轮换小角度，悬停转正上浮。

### Make-a-Route Strip（怎么做一条路线）
一张横向长纸（52px 56px 内边距，两角胶带），分三栏，每栏一枚 120px 的刻章插图（说一句话的气泡、带虚线路线的地图、显示路线的手机，分别用深蜜桃、深薄荷、深天空），章与章之间用和首屏同款的墨色圆点虚线连起来；下面是带圆圈序号的 ZCOOL 26px 标题和 15.5px 灰墨说明。纸落到垫上时三枚章依次按下（`inkpress`，间隔 250ms）。纸下方是一条回到首屏输入框的链接。900px 以下改成「插图在左、文字在右」的竖排，小路转成向下走。不要拆成三张独立的同尺寸卡片。

### Price & Redeem
- **价格纸**：整宽暖纸，ZCOOL 42px 标题和说明并排；三种码是三张票（1 日码天空、永久卡蜜桃、阅读订阅码薄荷）：ZCOOL 24px 码名、Fredoka 600 44px 积分数、深蜜桃价格区间、虚线下面写读者得到什么。积分包是 1.5px 墨色描边、12px 圆角的小格子，和文楷说明排一行；加载中用虚线骨架块。
- **兑换纸**：1080px 宽的横条，ZCOOL 34px 标题和说明在左，分享码输入 + 薄荷兑换按钮在右，提示行同想法输入框。
- **分享码标签**：深蜜桃 1.5px 虚线、10px 圆角、Fredoka 600 14px、蜜桃 7% 底。

### Paper Stamp（纸面小彩蛋）
在空白纸面点一下（触屏是轻点，滑动不算），会按下一个 64px 的印泥图案，几秒后淡掉，页面上最多留 8 个（`PaperStamp.tsx`）；文字、表单、链接、按钮、插图上不盖（`data-nostamp` 可显式排除）。鼠标指针始终是系统默认的样子：不要把指针换成印章或别的图形，用户会觉得奇怪。

## 全站 token 与组件

所有页面迁移时都从这里取，不要再在页面或 CSS module 里另写一份色值。

- **CSS 变量**：`src/app/globals.css` 的 `:root` 里 `--j-*`。颜色是 RGB 三元组（`rgb(var(--j-ink))`、`rgb(var(--j-peach) / .2)`），另有 `--j-font-display` / `--j-font-round` / `--j-font-hand`、`--j-shadow-sheet` / `--j-shadow-card` / `--j-shadow-lift`、纸纹 `--j-paper-grain`、胶带撕边 `--j-washi-mask`。首页 `.home` 上的变量也引用它们。
- **Tailwind**：颜色 `mat`、`paper`（`paper-warm`）、`ink`（`ink-soft`、`ink-muted`）、`peach`、`mint`（`mint-button`）、`butter`、`sky`，各带 `-deep`；字体 `font-display`（快乐体，只写标题）、`font-round`（Fredoka，只写数字和码）、`font-hand`（文楷，只写固定旁注，用前确认字在子集里）；阴影 `shadow-sheet` / `shadow-card` / `shadow-lift`；圆角 `rounded-cover` 4、`rounded-sheet` 8、`rounded-code` 10、`rounded-card` 12、`rounded-control` 14、`rounded-field` 18。
- **基础类**（`globals.css` 的 `@layer components`）：`.j-mat` 切割垫底、`.j-paper` 纸、`.j-washi` + `.j-washi-stripe|dots|grid|mint` 胶带、`.j-btn` + `.j-btn-primary|redeem|paper|ghost|danger` 与 `.j-btn-sm|lg`、`.j-field` 输入框（input / textarea / select 通用）、`.j-chip` 虚线胶囊（`aria-pressed` / `aria-selected` 为选中态）、`.j-code` 码标签、`.j-mark` 荧光笔底。
- **React 组件**（`src/components/journal/`）：`Paper`、`Washi`、`JournalButton`（`variant` / `size` / `loading`；Link 上用 `journalButtonClass()`）、`CodeTag`、`InkDefs`（章面滤镜，每页渲染一次）、`PinMark`（字标的图钉圈）。
- 顶栏用的 `.j-navlink`（淡墨链接 + 蜜桃下划线）、`.j-pill`（纸面胶囊，登录和账户按钮）；阴影 `shadow-press` / `shadow-press-mint` / `shadow-pressed`（按键压痕和按下）、`shadow-pill`（胶囊悬停）。`ShellStamp`（`components/ShellStamp.tsx`）是加载、错误、登录门卡片上那枚 72px 的小圆章，里面放一个图标，纯装饰。
- **整站底色**：`body` 就是切割垫（`--j-mat-image` 两层格线），所以页面根节点不用再铺底色；`.j-mat` 仍可用在需要自己撑满的区块上。`::selection` 是黄油荧光笔，没有自带焦点样式的元素用 2.5px 深天空 `:focus-visible` 轮廓，滚动条是 30% 墨色。
- **shadcn 基础组件**（`components/ui/*`）已是手账样式，API 和 variant 名不变：`Button` 的 `default` 是蜜桃主按钮（带压痕，所以一个视图只放一个 default），`outline` 是纸面墨线按钮，`secondary` 是暖纸按钮，`ghost` 是淡墨幽灵按钮，`destructive` 是深蜜桃描边、不填色，`link` 是深薄荷文字链接；`Input` / `Textarea` / `Select` 同 `.j-field`（白底、2px 墨线、14px 圆角、深蜜桃聚焦）；`Dialog` 是纸面弹窗（12px 圆角、`shadow-lift`、带绿的半透明遮罩）；`Card` 是纸；`Toaster` 是纸条，左边 5px 色边（成功深薄荷、出错深蜜桃、提示深天空）。shadcn 的语义色变量（`--foreground`、`--popover`、`--border`、`--ring` 等）也指向墨和纸。它们都是 Tailwind 工具类，调用方的 className 仍能覆盖（`lib/utils.ts` 的 `cn` 认识 `rounded-control`、`shadow-press` 这些自定义 token）。
- `primary`（蜜桃）和 `redeem`（薄荷）带按键压痕，一个视图里只给那一个「按下去就会发生事」的操作；其余按钮用 `paper` 或 `ghost`。危险操作用 `danger`（深蜜桃描边，不填色）。

## Motion

动效的主题是「按章」：章从上方落下、压扁、回弹，墨迹晕开。首页动效 token 在 `home.module.css`：缓动 `--ease`（`cubic-bezier(0.16, 1, 0.3, 1)`，和全站 `ease-out-expo` 同一条曲线）。

- **时长**：按下 150ms；颜色和描边 200ms；悬停抬起、卡片转正 300ms；章面抬起 350ms；纸张落到垫上 700ms；按章 550–800ms。
- **首屏**：四枚章依次按下（`pressin` 800ms，间隔 200ms，从 150ms 开始）；点章会重按一次（`restamp` 700ms）。
- **卖路线四步**：滚动时一枚手持章沿虚线小路走过四步，落到哪一步就按下那一步的章（`inkpress` 550ms）并晕开一圈墨（`spread` 800ms），章面换成下一步的墨色（`SellingSteps.tsx`）。
- **纸张入场**：带 `data-rv` 和 `.rv` 的纸从放大 1.04、下移 18px 落回原位（700ms），只在进入视口时触发一次（`useHomeMotion.ts`）。
- **反馈**：输入出错左右轻晃；提交成功按「收到」章；菜单纸从上方滑入（350ms）。
- **入场门控**：所有入场状态都挂在 `.armed` 下，挂载后且未开启减少动态效果才加；服务端渲染、无 JS 和减少动态效果时直接看到最终状态。
- **减少动态效果**：首页内所有 `animation` 和 `transition` 关闭，卖路线四步的手持章不出现、四步直接盖好，「收到」章直接显示。

未迁移页面的动效 token、工具函数和规则见「尚未迁移的页面 › 动效」。

## 地图

编辑器、路线查看器、分享页共用同一套地图外观，迁移期间未迁移页面里的地图也已经是这一套。地图上读不到 CSS 变量，色值在 `src/lib/dayColors.ts` 和 `src/lib/placeTypes.ts`，和 `--j-*` 保持一致。

- **站点标记是橡皮章**（`placeTypes.ts` 的 `markerSvg` / `createMarkerIconElement`）：48×48 的 SVG，印泥色章圈加一条短尾，尾尖 (24, 46) 就是地点位置（Marker 用 `anchor: "bottom"`）；中间是纸色章面，上面是墨色线条图标；外轮廓 2px 墨色。刻痕感直接画进静态路径：轮廓带固定的轻微起伏、章圈上一圈点状刻线和几处漏墨。**不给标记跑 SVG filter**（`#ppg-ink` 只用于首页那几枚静态大章），上百个标记拖动地图也不卡；同一类型、同一尺寸的 SVG 字符串会缓存。
- **选中的站点**：章面换成章圈的印泥浅色（`setMarkerSelected`），同时「按下」一次（`pressMarker`：落下、压扁、回弹，约 460ms）。减少动态效果时只换章面颜色。按下动画加在 `createMarkerIconElement` 返回的元素上，不要加在负责悬停或布局的外层。
- **序号徽章**：当天的深色（`DAY_COLORS`）底、纸色 Fredoka 数字、1.5px 墨色描边。**站名标签**：纸底、墨字、1.5px 墨色描边、6px 圆角，浅色底图和卫星图上都看得清。
- **地点类型印泥色板**（13 种，key 不改名）：热门景点蜜桃 #F2836B、美食黄油 #EDB43F、住宿紫藤 #9B84C9、自然薄荷 #3FAF8F、购物赭石 #C98A4B、交通天空 #5B9BD5、心愿玫瑰 #E58FAE、普通地点灰墨 #A39A93、机场靛蓝 #7D8FD9、港口海青 #4DB1B5、停车石板 #7F93AD、加油苔绿 #9CB35A、医疗朱红 #E06459。类型之间主要靠图标区分，颜色只是辅助；图标是 Lucide 线条图标，统一墨色、圆头、同一描边粗细，不用 emoji。印泥色是浅色，不直接写字（The Ink Pad Rule）；图标画在纸色章面上（墨对纸 11:1，选中后的浅色章面上仍超过 7:1）。
- **逐日颜色**（`dayColors.ts`）：第 1 天蜜桃、第 2 天薄荷、第 3 天天空、第 4 天黄油，然后紫藤、赭石、玫瑰、灰墨，8 色轮换。每天两档：`DAY_INKS` 是亮的印泥色，只画轨迹主线；`DAY_COLORS` 是同色相的深色，和白字 / 纸色字至少 4.5:1，用于徽章、天数标签等带字的地方。按天取色用 `dayInk(i)` / `dayColor(i)`。`BRAND_HEX` 现在是深蜜桃（第 1 天的深色），名字保留给静态地图图钉等旧调用方。
- **轨迹**：墨色描边（`MAP_INK`，88% 不透明，随缩放 5.5–7.5px）上压一条印泥色主线（3–4.5px），像先用彩色笔描、再用墨线勾边；方向箭头纸色、墨色描边。公交不可用时的步行参考线是印泥色虚线压在实线墨色描边上。白色描边在浅色底图上会消失，不要再用。
- **底图**（`components/mapbox/basemap.ts` 的 `tuneBasemap`）：不建 Mapbox Studio 样式，每次样式加载后用 `setPaintProperty` 把 Mapbox 自带的标准 / 地形样式调成手账色：陆地纸色 #F7F3EA、公园绿地薄荷 #D6EBDD、水面 #BFDDD6、建筑 #EBE4D8、主干道浅黄油 #FBEBC7、其他道路纸色、POI 标签和图标调淡。图层或属性不存在就跳过，不抛错；卫星图（有 raster 图层）不调。
- **地图上的浮动控件**：纸底、1.5px 墨色描边、`rounded-control`、`shadow-card`，悬停黄油浅底，焦点框 2.5px 深天空；下拉和搜索结果是纸（`j-paper`）加墨色描边。

## Do's and Don'ts

### Do:
- **Do** 把内容放在纸（#FFFDF9）上，纸放在切割垫（#DCEFE5）上，纸角用和纸胶带。
- **Do** 章面用 SVG 加 `#ppg-ink` 滤镜画，墨色按薄荷、蜜桃、天空、黄油印泥（#D99A1E）的顺序。
- **Do** 文字用墨色三档（#3A3532 / #5A524D / #6E6560）或深色印泥（#B4452E、#2A7D66）。
- **Do** 控件用 2px 墨色描边；按键压痕只给主按钮和兑换按钮。
- **Do** 示例数据标「示意」，价格和积分包从 `GET /api/credits/packs` 读。
- **Do** 新的入场动效挂在 `.armed` 下，并让 `prefers-reduced-motion` 看到最终状态。
- **Do** 改首页手写文案后重切文楷子集。

### Don't:
- **Don't** 在已迁移页面用 `brand-*` 路牌蓝、旧的 `shadow-*` 蓝调阴影或 `rounded-xl` 卡片；也不要在未迁移页面零星混入 `--j-*` token 或 `j-*` 类，一个页面迁移时整页一起换。
- **Don't** 用浅印泥色（#F2836B、#3FAF8F、#F2C14E、#5B9BD5）直接写文字。
- **Don't** 用 emoji 或图标字体当章面或图标；章和图标都是内联 SVG。
- **Don't** 给卡片、纸张、标签加硬边偏移阴影。
- **Don't** 用 ZCOOL 快乐体写正文或按钮，用文楷写按钮或数字。
- **Don't** 编造用户数、评价或成交数据；示例只能是标了「示意」的样例。
- **Don't** 在界面上显示 AI 模型名、厂商或 token 单价。

## 尚未迁移的页面

除首页 `/` 外的所有页面（路线详情、分享页、创建 / 编辑路线、AI 对话、个人页、积分、兑换等）的页面内容，仍按旧的「创作者的地图手账」体系（全站外壳和 shadcn 基础组件已迁移，见上文「全站 token 与组件」）。改这些页面时继续用下面的规则，直到该页面迁移；迁移一个页面就把它从这里移出。

### 颜色
- **品牌色**用 Tailwind `brand-*`（`tailwind.config.ts`）：`brand-50` #EFF8FF（选中导航、浮动按钮悬停）、`brand-100` #DBF0FF（细边框、阴影色源）、`brand-200` #B8E1FD（强调描边）、`brand-500` #1D87CC（精选强调边框）、`brand-600` #0465A0 路牌蓝（主按钮、选中、链接、焦点环，白字 6.2:1）、`brand-700` #025285（悬停、Logo、选中文字）、`brand-950` #061D33（无封面占位）。路牌蓝是唯一品牌强调色，不写 `purple-*`。
- **中性色**：墨 `gray-900` #111827、淡墨 `gray-600` #4B5563、灰墨 `gray-500` #6B7280、发丝线 `gray-200` #E5E7EB（`--border`）、薄雾 `gray-100` #F3F4F6、纸 #FFFFFF。页面底已经是切割垫（见「全站 token 与组件」），旧的白卡片直接放在垫上。
- **语义色**：已解锁 `emerald-700` #047857、提示 `amber-700` #B45309 配 `amber-50`、危险 `red-600` #DC2626。
- **地图内容色**：地图已经换成手账外观（橡皮章标记、印泥色板、逐日印泥色轨迹），规则见上文「地图」一节；未迁移页面里画在地图外的天数色块也用 `DAY_COLORS`。最饱和的颜色留给地图标记、轨迹和照片。

### 字体
- 字体栈只在 `tailwind.config.ts` 的 `fontFamily.sans` 定义一次：Onest（英文数字）+ 苹方（苹果设备）/ 自托管思源黑体 Noto Sans SC（分片按需加载）；组件里不另写 `font-family`，真正的码用 `font-mono`。
- 字距按页面语言切换：`globals.css` 的 `--tracking-display` / `--tracking-heading`，Tailwind 用 `tracking-display` / `tracking-heading`；英文标题略收紧，中文不收紧。标题不用 `tracking-tight`。
- 12px / 14px 默认行高 18px / 22px；标题 `text-wrap: balance`，正文 `text-wrap: pretty`；表格和 `<time>` 用等宽数字。
- 层级：Display 800 3.75rem（手机 2.25rem）行高 1.12；Headline 700 1.5rem；Title 700 1rem 单行截断；Body 400 0.875rem 行高 1.6；Label 600 0.75rem（最常用）；Micro 600 11px（`text-micro`）。手机上层级靠字重拉开。

### 形状、阴影、组件
- 圆角：胶囊（标签、徽章、地图浮动按钮）、12px `rounded-xl`（主按钮、导航项、小卡片）、16px `rounded-2xl`（路线卡片、弹窗）、24px（大面板）。边框 1px 发丝线灰，品牌卡片和浮动按钮用 `brand-100`。
- 阴影：卡片静止 `shadow-sm`，悬停 `shadow-md shadow-brand-500/10`；地图浮层 `shadow-md`；弹窗和下拉 `shadow-lg`；地点标记 `drop-shadow(0 2px 3px rgba(15,23,42,.28))`。常规卡片不超过 `shadow-xl`，不用彩色光晕。
- 主按钮：路牌蓝底白字、12px 圆角、手机 44px 高，悬停 `brand-700`，按下 `active:scale-95`，焦点 2px `brand-600` 焦点环偏移 2px。
- 地图浮动按钮：白底、`brand-100` 边框、`shadow-md`、11–12px 字，手机 40px / 桌面 32px 高。
- 路线卡片 `RouteCard`：白底、16px 圆角、160px 封面（无图时 `brand-950` 加图钉）、已解锁徽章、收藏按钮，悬停边框 `brand-200`、标题变路牌蓝。
- 手写的输入框：白底、发丝线边框、40px 高、聚焦 2px 路牌蓝环；触屏上至少 16px 字号。shadcn 的 `Input` 和 `Dialog` 已是手账样式。
- `tap-area` 把小控件可点区扩到 44px；固定元素用 `safe-top` / `safe-bottom`；导航模式下 `data-nav-hide` 的元素隐藏。

### 动效
- token 在 `src/app/globals.css`：`--ease-out`（`cubic-bezier(0.16, 1, 0.3, 1)`，Tailwind `ease-out-expo`）、`--ease-in`、`--dur-quick` 200ms、`--dur-move` 320ms；退出约 150ms。JS 侧在 `src/lib/motion.ts`。不用弹跳缓动。
- 标志性时刻：路线查看器打开路线、切换天数或出行方式时，图钉依次落下、路线一段段描上地图、站点列表同步出现，一整天约 1.5 秒；重画同一场景不重播。
- 标签选中块滑动（`useSlidingIndicator`）；按钮按下用 `scale` 轻微缩小；收藏点亮心形跳一下；编辑器新图钉 `dropPin`；列表用 `stagger-in`，只动新插入的项，第 8 项后不再加延迟；不要给页面区块逐个加淡入。
- 减少动态效果：位移关闭或换成淡入，选中块直接到位，状态颜色照常变化；加载指示可以继续转。
