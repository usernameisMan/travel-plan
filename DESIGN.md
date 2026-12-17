---
name: PlanPinGo
description: AI 旅行地图攻略：创作者在地图上做逐日路线，读者凭码解锁、路上跟着走
colors:
  road-sign-blue: "#0465A0"
  road-sign-blue-deep: "#025285"
  road-sign-blue-bright: "#1D87CC"
  sky-wash: "#EFF8FF"
  sky-tint: "#DBF0FF"
  sky-edge: "#B8E1FD"
  harbor-night: "#061D33"
  ink: "#111827"
  ink-soft: "#4B5563"
  ink-muted: "#6B7280"
  hairline: "#E5E7EB"
  mist: "#F3F4F6"
  page: "#F8FAFC"
  paper: "#FFFFFF"
  landing-night: "#070812"
  verified-green: "#047857"
  notice-amber: "#B45309"
  notice-amber-wash: "#FFFBEB"
  alert-red: "#DC2626"
typography:
  display:
    fontFamily: "Onest, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "3.75rem"
    fontWeight: 800
    lineHeight: 1.12
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Onest, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Onest, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Onest, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Onest, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.5
  micro:
    fontFamily: "Onest, PingFang SC, Noto Sans SC, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.45
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  2xl: "16px"
  3xl: "24px"
  full: "9999px"
spacing:
  "1": "4px"
  "1.5": "6px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "6": "24px"
components:
  button-primary:
    backgroundColor: "{colors.road-sign-blue}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.xl}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.road-sign-blue-deep}"
  button-map-chip:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.road-sign-blue-deep}"
    typography: "{typography.micro}"
    rounded: "{rounded.full}"
    padding: "0 12px"
    height: "40px"
  button-map-chip-hover:
    backgroundColor: "{colors.sky-wash}"
  route-card:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.2xl}"
    padding: "16px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
  dialog:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.2xl}"
    padding: "24px"
  nav-link-active:
    backgroundColor: "{colors.sky-wash}"
    textColor: "{colors.road-sign-blue-deep}"
    rounded: "{rounded.xl}"
  badge-verified:
    backgroundColor: "{colors.verified-green}"
    textColor: "{colors.paper}"
    typography: "{typography.micro}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
---

# Design System: PlanPinGo

## Overview

**Creative North Star: "创作者的地图手账"（The Creator's Map Journal）**

一条 PlanPinGo 路线是一位创作者亲自走过、整理过的作品：地图是纸面，彩色的地点标记像手账里的贴标，照片和站点说明是旁注，逐日的轨迹线把它们串成一本可以带上路的册子。界面的工作是把这本手账呈现好，自己退到后面：白纸般的底色、路牌蓝的少量强调、清楚的字，让路线、照片和地点颜色成为页面上最鲜明的东西。

手账的温度来自内容，而不是装饰。照片、地点类型颜色、创作者的名字和文字，是唯一允许「热闹」的部分；按钮、导航、表单保持安静、统一、可预期，在户外强光、单手操作时也一眼能找到。卡片轻微抬起，像一页页叠在桌上的纸，而不是嵌在后台表格里的格子。

明确拒绝四种样子：灰白卡片堆叠、处处一样的**通用 SaaS 后台**；大红促销、弹窗和倒计时的**促销型 OTA**；到处 emoji、渐变、贴纸和闪烁动画的**花哨贴纸风**；黑底霓虹、毛玻璃、发光边框的**赛博暗黑科技风**。

**Key Characteristics:**
- 路线是主角：地图、照片和地点颜色最鲜明，界面元素克制。
- 路牌蓝是唯一的品牌强调色，只用在主操作、选中态和链接上。
- 白纸底色，卡片轻微抬起，悬停时带一点蓝色调的阴影。
- 字号小而密：手机上以 12–14px 为主，层级靠字重区分。
- 圆润但不幼稚：卡片和按钮 12–16px 圆角，标签和地图浮动按钮用胶囊形。

## Colors

一种冷静的路牌蓝，配白纸和中性灰，把颜色留给地图上的地点和每一天的轨迹。

### Primary
- **路牌蓝 Road-Sign Blue** (#0465A0, `brand-600`)：主按钮、选中态、链接、焦点环。白字在它上面对比度 6.2:1。
- **深路牌蓝 Road-Sign Blue Deep** (#025285, `brand-700`)：主按钮悬停、Logo 字标、选中的导航文字和标签文字。
- **亮路牌蓝 Road-Sign Blue Bright** (#1D87CC, `brand-500`)：精选积分包的强调边框等少量提示，不用作文字底色。
- **天空浅底 Sky Wash** (#EFF8FF, `brand-50`)：选中的导航项、地图浮动按钮悬停、提示区底色。
- **天空淡蓝 Sky Tint** (#DBF0FF, `brand-100`)：卡片和浮动按钮的细边框、蓝色调阴影的颜色来源。
- **天空描边 Sky Edge** (#B8E1FD, `brand-200`)：强调一点的描边、选中轨迹的外圈、文字选中背景。
- **港湾夜色 Harbor Night** (#061D33, `brand-950`)：路线卡片无封面时的占位底色、选中文字颜色。

### Neutral
- **墨色 Ink** (#111827, `gray-900`)：标题和正文主色。
- **淡墨 Ink Soft** (#4B5563, `gray-600`)：次要正文、未选中的导航。
- **灰墨 Ink Muted** (#6B7280, `gray-500`)：说明文字、元信息、占位符。
- **发丝线 Hairline** (#E5E7EB, `gray-200` / `--border`)：通用分隔线和输入框边框。
- **薄雾 Mist** (#F3F4F6, `gray-100`)：悬停底色、次要区块底色。
- **页面底 Page** (#F8FAFC)：`body` 背景，比纸面稍冷一点，衬出白色卡片。
- **纸 Paper** (#FFFFFF)：卡片、弹窗、导航栏、地图浮动控件。
- **落地页夜幕 Landing Night** (#070812)：只用在落地页的首屏和 AI 介绍区，衬托地图和路线动画。

### Semantic
- **认证绿 Verified Green** (#047857, `emerald-700`)：「已解锁 / 已购」徽章，白字。
- **提示琥珀 Notice Amber** (#B45309, `amber-700`) 配 **琥珀浅底** (#FFFBEB, `amber-50`)：积分、余额不足等需要注意的提示。
- **警示红 Alert Red** (#DC2626, `red-600`)：错误、删除等危险操作。

### 地点与日程颜色
地图上的颜色不属于界面色板，而是内容的一部分，定义在代码里，不在这里重复色值：
- **地点类型**：13 种固定颜色，见 `src/lib/placeTypes.ts`，key 存在数据库里，不能改名。
- **逐日轨迹**：8 种颜色轮换，第一天是路牌蓝，见 `src/lib/dayColors.ts`，每种与白字对比度至少 4.5:1。

### Named Rules
**The One Blue Rule.** 界面上只有路牌蓝一种品牌强调色；其他颜色要么是语义（绿、琥珀、红），要么属于地图内容（地点类型、日程颜色）。不再出现 `purple-*`。

**The Ink Belongs to the Map Rule.** 最饱和、最多彩的颜色留给地图标记、日程轨迹和照片；界面控件不和它们抢颜色。

## Typography

**字体：**
- 英文和数字用 **Onest**（可变字重，构建时自托管）。人文无衬线，略带圆润，延续胶囊按钮和圆角卡片的亲和感；字宽和 x 高度与中文黑体相当，中英混排时两边一样大。
- 中文在苹果设备上用**苹方**（本地字体，不下载），其他设备用自托管的**思源黑体（Noto Sans SC）**，按 Google 的分片按需加载，页面只下载用到的字。微软雅黑只在字体加载失败时出现。
- 字体栈只在 `tailwind.config.ts` 的 `fontFamily.sans` 定义一次，组件里不要再写 `font-family` 或引入别的字体；分享码这类真正的码用 `font-mono`。

**中英文分开调：**
- 字距按页面语言切换（`globals.css` 的 `--tracking-display` / `--tracking-heading`，Tailwind 用 `tracking-display` / `tracking-heading`）：英文标题略收紧，中文标题不收紧。不要在标题上用 `tracking-tight`，它会把中文挤在一起。
- 苹方只有到中粗（600）的字重，700 和 800 在苹果设备上显示为 600；中文的层级要同时靠字号和颜色，不能只靠 700 和 600 的差别。
- 12px 和 14px 的默认行高是 18px 和 22px（比 Tailwind 默认高），两行中文描述才不挤。
- 中文和英文、数字相邻处由浏览器自动加细空格（`text-autospace`）；文案里已经手写的空格照旧。
- 标题 `text-wrap: balance`，正文 `text-wrap: pretty`；表格和 `<time>` 用等宽数字。

### Hierarchy
- **Display**（800，3.75rem 桌面 / 2.25rem 手机，行高 1.12，`tracking-display`，`text-balance`）：只用在落地页首屏和分区大标题。
- **Headline**（700，1.5rem，行高 1.2）：页面标题、弹窗标题。
- **Title**（700，1rem，行高 1.4）：路线卡片标题、列表项标题，单行截断。
- **Body**（400，0.875rem，行高 1.6）：正文、描述；卡片描述用 0.75rem 并截断两行。
- **Label**（600，0.75rem）：按钮、表单标签、元信息，是全站用得最多的字号。
- **Micro**（600，11px，`text-micro`）：地图浮动按钮、封面上的徽章、站点计数。10px 只用于极少数角标。

### Named Rules
**The Weight Not Size Rule.** 手机上同一屏里字号差别小，层级靠字重（400 / 500 / 600 / 700）拉开，而不是不断加大字号。

## Layout

- **移动优先**：手机竖屏是首要场景。桌面内容区最大宽度 1280px（`max-w-7xl`），表单和弹窗类内容用 448px（`max-w-md`）。
- **断点**：Tailwind 默认（sm 640 / md 768 / lg 1024 / xl 1280）；`md`（768px）是手机与桌面的主要分界，导航在此切换。
- **间距节奏**：以 4px 为基础，最常用 8px（`gap-2`）、4–6px（`gap-1` / `gap-1.5`）和 12px；卡片内边距 16px，弹窗 24px；页面左右边距手机 16px、平板 24px、桌面 32px。落地页分区上下 64–112px。
- **导航栏**：高 64px，白底，Logo 字标在左，桌面链接居中右侧。
- **安全区**：底部和顶部的固定元素用 `safe-top` / `safe-bottom` 避开刘海和手势条。
- **导航模式**：手机导航时只保留地图和路线指引，其余带 `data-nav-hide` 的元素隐藏。
- **触控区域**：小控件保持外观，但用 `tap-area` 把可点区域扩到 44px。

## Elevation & Depth

**轻微抬起。** 卡片像叠在桌面上的纸：静止时带柔和的环境阴影，悬停或选中时阴影加深一档，并带一点路牌蓝的色调。浮在地图上的控件阴影最明显，因为它们必须从复杂的地图上分离出来。

### Shadow Vocabulary
- **纸面 Paper Rest**（`0 1px 2px 0 rgb(0 0 0 / 0.05)`，`shadow-sm`）：卡片、列表项静止时。
- **蓝调悬停 Blue Lift**（`0 4px 6px -1px rgb(29 135 204 / 0.1), 0 2px 4px -2px rgb(29 135 204 / 0.1)`，`shadow-md shadow-brand-500/10`）：卡片悬停、轨迹项选中。
- **地图浮层 Map Float**（`0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`，`shadow-md`）：地图上的胶囊按钮和工具栏。
- **弹层 Overlay**（`0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`，`shadow-lg`）：弹窗、下拉菜单、精选积分包。
- **地图标记 Pin Drop**（`drop-shadow(0 2px 3px rgba(15, 23, 42, 0.28))`）：地点类型标记，悬停上浮 2px 并放大到 1.06。

### Named Rules
**The Paper Stack Rule.** 阴影只表达「这张纸在上面」，不制造发光或悬浮的科技感；不用彩色光晕、不用超过 `shadow-xl` 的阴影做常规卡片。

## Shapes

圆润、友好但不幼稚。圆角按物体大小分级：
- **胶囊**（9999px）：标签、徽章、地图浮动按钮、头像、图标按钮。
- **12px**（`rounded-xl`，全站最常用）：主按钮、导航项、输入框组、小卡片。
- **16px**（`rounded-2xl`）：路线卡片、弹窗、较大的面板。
- **24px**（`rounded-3xl`）：落地页的大面板和插图容器。
- **6–8px**（shadcn 默认 `rounded-md` / `rounded-lg`）：基础输入框、基础按钮、下拉菜单。

边框统一 1px，通用用发丝线灰，品牌相关的卡片和浮动按钮用天空淡蓝；强调时用 2px 亮路牌蓝（精选积分包）。照片在卡片顶部铺满并随卡片圆角裁切。

## Components

### Buttons
安静、结实、一眼能找到。
- **主按钮**：路牌蓝底、白字、600–700 字重、12px 圆角、高 44px（手机）/ 40px（基础组件），悬停换深路牌蓝，禁用时透明度 50–60%，按下 `active:scale-95`。大的行动按钮（落地页、空状态）可以用 48px 高、16px 圆角。
- **描边按钮**（shadcn `outline`）：白底、发丝线边框，悬停天空浅底。
- **次要按钮**（shadcn `secondary`）：浅灰蓝底、墨色字。
- **危险按钮**：警示红底、白字。
- 焦点：2px 路牌蓝焦点环，偏移 2px。

### Map Chips（标志性组件）
浮在地图上的胶囊按钮：白底、天空淡蓝边框、`shadow-md`、11px（手机）/ 12px 文字；手机高 40px，桌面 32px。悬停天空浅底、文字变深路牌蓝；强调款用深路牌蓝文字和天空描边。

### Route Card（标志性组件）
一张路线就是一页手账：白纸、16px 圆角、天空淡蓝细边框；顶部 160px 封面照片（无照片时港湾夜色底加地图钉图标），封面左下是黑色半透明的站点数胶囊，右下是认证绿「已解锁」徽章，右上是白色圆形收藏按钮。正文区 16px 内边距：Title 标题单行截断、12px 描述两行截断、创作者名。悬停时边框变天空描边、标题变路牌蓝、阴影抬起。未解锁时封面盖锁图标。

### Inputs
白底、发丝线边框、6px 圆角、高 40px、内边距 8px 12px；占位符灰墨色；聚焦时 2px 路牌蓝焦点环。手机和触屏设备上强制 16px 字号，避免 iPhone Safari 聚焦缩放。

### Dialogs
白纸、16px 圆角、24px 内边距、`shadow-lg`，遮罩黑色 50%；手机上左右各留 16px。打开时淡入加 95% 缩放，200ms。

### Navigation
白色顶栏 64px；Logo 是深路牌蓝的「PlanPinGo」字标（手机 18px、桌面 24px、700）。导航项 12px 圆角，选中为天空浅底加深路牌蓝文字，未选中淡墨色、悬停薄雾底。手机端折叠为菜单，菜单项 16px 字、上下 12px 内边距。

### Badges
胶囊形、11px、600：认证绿白字（已解锁）、黑色 60% 半透明白字（封面上的计数）、天空浅底深蓝字（分享方式）。

### Place Type Pins
地点类型标记：彩色水滴形图钉，白色 2.5px 描边，底部为锚点，带 Pin Drop 阴影；颜色和图标来自 `src/lib/placeTypes.ts`。

## Motion

动效只用来解释变化，不做装饰。主题是「路线被画上地图」：路线像笔一样描出，站点像图钉一枚枚按下。

- **标志性时刻**：路线查看器（精选路线详情、分享页、计划详情）打开路线、切换天数或出行方式时，图钉按顺序落下、路线一段段描上地图、站点列表同步依次出现，一整天约 1.5 秒；落地页示例地图切换城市时同样描一遍。重画同一场景（换地图样式）不重播。
- **时长与缓动**：常规状态 200ms，布局和浮层 320ms，退出比进入快（150ms）；缓动用 `ease-out-expo`（`cubic-bezier(0.16, 1, 0.3, 1)`），不用弹跳。token 在 `src/app/globals.css`（`--ease-out`、`--dur-*`），JS 侧在 `src/lib/motion.ts`。
- **连续**：标签的选中块滑过去（`useSlidingIndicator`），不瞬间跳。
- **反馈**：按钮按下轻微缩小（全局规则，用 `scale` 属性）；收藏点亮时心形跳一下；编辑器新加的图钉落下（`dropPin`）；提示条淡出后再移除。
- **列表到达**：卡片列表加 `stagger-in`，只有新插入的项会动，第 8 项之后不再加延迟。不要给页面区块逐个加淡入。
- **减少动态效果**：位移动画关闭或换成淡入，选中块直接跳到位，状态颜色照常变化。

## Do's and Don'ts

### Do:
- **Do** 用 `brand-50` 到 `brand-950` 表达品牌色，主操作用路牌蓝（#0465A0）、悬停用深路牌蓝（#025285）。
- **Do** 让卡片静止时带纸面阴影（`shadow-sm`），悬停时抬到蓝调阴影（`shadow-md shadow-brand-500/10`）。
- **Do** 把最饱和的颜色留给地点类型标记、日程轨迹和照片。
- **Do** 手机上用 `tap-area` 保证 44px 触控区，输入框保持 16px 字号。
- **Do** 主按钮和卡片用 12–16px 圆角，标签和地图浮动按钮用胶囊形。
- **Do** 装饰性动画遵守 `prefers-reduced-motion`；加载指示可以继续转。

### Don't:
- **Don't** 再写 `purple-*` 或引入第二种品牌强调色。
- **Don't** 用 `font-black`（900）：苹方最粗只到 600，900 只会让英文比中文粗一大截；最粗用 800。
- **Don't** 做成灰白卡片层层堆叠、处处一样的通用 SaaS 后台样子。
- **Don't** 用大红促销色、倒计时、促销弹窗（促销型 OTA 的样子）。
- **Don't** 用 emoji 当图标、加装饰性渐变、贴纸或闪烁动画。
- **Don't** 加黑底霓虹、毛玻璃、发光边框；落地页的夜幕区只是深色衬底，不加光晕。
- **Don't** 用超过 `shadow-xl` 的阴影做常规卡片，也不用彩色光晕阴影。
- **Don't** 在界面上显示 AI 模型名、厂商或 token 单价。
