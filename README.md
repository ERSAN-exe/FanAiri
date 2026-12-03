# 桃井爱莉  FanAiri

桃井爱莉（桃井 愛莉 / Momoi Airi）粉丝向展示与交流网站 零前端框架、零第三方依赖，使用原生 HTML / CSS / JavaScript 与一个轻量 Node.js 服务端 

## 功能

- **主页**：角色主视觉与应援按钮；点击应援会记录次数、播放全屏特效并为自己的爱莉增加好感度，房间内还可以给爱莉投喂食物 
- **小知识 / 角色资料**：展示角色基本资料、故事简介与性格关键词 
- **卡面一览**：花前 / 花后自动配对，按稀有度分组；1–2 星固定花前星星，3 星及以上随特训版本切换，生日卡使用生日卡标识；详情弹窗显示属性、上线时间、所属活动和满级技能 
- **音乐播放**：FLAC 内嵌封面、播放列表图标、随机、列表循环、单曲循环、进度拖动、音量与跨页面迷你播放器；爱莉箱曲按最新一箱到最早一箱排列，并显示「一箱曲」「二箱曲」等标识；迷你播放器封面上可跳转音乐页，叉号可关闭，窄屏滚动时自动收回按钮 
- **友情链接**：SekaiViewer、MoeSekai、Haruki工具箱、FanAiri QQ 群与春也Haruya绘制的爱莉动图下载墙；默认只显示动图首帧缩略图，不自动下载 GIF，支持单张下载和整包下载；所有站外链接跳转前会弹出提示 
- **页脚与联系**：页脚提供 GitHub、Bilibili、邮箱与爱发电按钮，站长邮箱 `zero23_feedback@outlook.com` 
- **插画**：用户投稿作品墙（原创 / 转载、待审核 / 已通过 / 未通过、点赞、删除）与转载作品收录；悬停作者可查看个人资料卡 
- **聊天室**：聊天室形式，登录后即时发言，支持删除自己发送后 2 分钟内的消息、插入与显示表情包；可展开聊天工具菜单按文本 / 时间 / 用户 / 房间号搜索聊天记录，并按全部 / 房间号卡片 / 普通聊天筛选；在线人数只在聊天室显示；悬停作者可查看头像、昵称、@用户名与简介
- **公告**：独立公告页展示站长发布的公告，支持 Markdown（标题、列表、链接、图片等）、站内表情包、图片上传与置顶
- **帖子**：登录用户可以发布标题（必填）与正文（选填）的 Markdown 帖子，帖子以卡片排列，点击卡片进入详情弹窗；支持站内表情包、图片插入、评论、点赞、分享与删除自己的帖子；可按最新、点赞最多或“我的帖子”筛选，并可按内容、标题或作者搜索；帖子图片与插画图片统一进入后台图片审核，帖子图片在审核通过前只显示“图片审核中”
- **消息通知与内容提醒**：头像菜单中的“消息通知”弹窗展示自己插画 / 帖子图片的审核状态（未通过时包含拒绝原因），以及其他人对自己帖子和插画的评论，点击可直达对应详情；插画 / 公告 / 聊天室 / 帖子有更新时，顶部导航显示 `#FFAACC` 小圆点，进入对应板块或点击后消失
- **分享链接**：插画与帖子的点赞按钮旁提供分享按钮，复制 `?work=...` 或 `?post=...` 链接；其他人打开链接会自动进入对应详情弹窗
- **活动列表**：按「爱莉箱活 / WorldLink 活动 / Ban主为爱莉的混活」分组，读取 `res/events`、`res/events/EXevents`、`res/events/Banevents`；卡片显示箱活 / WL / 混活徽章，距离最近的活动置顶展示并显示即将开始 / 进行中 / 已结束进度；详情展示活动背景、标志、资料、箱曲播放和 Sekai Viewer 链接
- **四格漫画**：读取 `res/comic` 中的四格漫画 PNG / PDF，按文件名顺序展示 
- **控制后台**：独立 `admin/` 页面，按功能拆分为概览、图片审核、插画管理、帖子管理、聊天管理、用户管理、公告发布、AI 审核、运行日志等独立页面；概览可查看访问量 / 内容统计 / 服务状态，以及 CPU、内存、网络上传下载趋势；拒绝插画或帖子图片时必须填写原因，审核结果与用户身份变化会发送邮件通知
- **账号系统**：注册 / 登录、邮箱验证码、忘记密码、个人设置（修改昵称 / 简介 / 邮箱 / 密码、上传头像）、二次确认密码、昵称 2–10 字、用户名仅英文数字、scrypt 加盐密码、HttpOnly 会话 Cookie、限流；修改邮箱需先验证当前邮箱，再验证新邮箱 
- **跨页音乐播放**：站内导航使用前端路由，切换页面时复用同一个 `audio` 元素，不中断正在播放的音乐 
- **卡面资料**：卡面一览按星级分组，组内按上线时间从新到旧排序，星级显示在分组标题上；详情中的卡牌类型按 master `cardSupplyType` 校准为常驻 / 期间限定 / CFES限定 / BFES限定 / WorldLink限定 / 联动限定 / 生日，并根据 `costume3ds` 的 `hair` 部件判断是否带发型 
- **AI 内容审核**：后台可配置 OpenAI / Anthropic 兼容 API 的 base_url（例如 OpenAI：`https://api.deepseek.com`；Anthropic：`https://api.deepseek.com/anthropic`）、API Key 和模型，系统自动补全接口路径；审核昵称、个人简介、聊天室、聊天及插画简介，拦截血腥暴力、涉政等违规内容；后台可查看最近审核内容摘要、通过 / 拦截 / 异常状态，并可测试 AI 连通性
- **响应式与无障碍**：移动端导航、键盘焦点、`prefers-reduced-motion`、纯文本渲染防 XSS 

## 快速开始

要求 Node.js `>= 18.17` 

```bash
npm start        # 启动服务，默认 http://localhost:3000
npm run dev      # 监听文件变化自动重启
npm run check    # 检查服务端、前台与后台 JS 语法
```

- 主页（主视觉、爱莉小屋与应援）：`http://localhost:3000/`
- 小知识 / 角色资料：`http://localhost:3000/trivia`
- 卡面：`http://localhost:3000/cards`
- 音乐：`http://localhost:3000/music`
- 插画：`http://localhost:3000/illustrations`
- 聊天室：`http://localhost:3000/forum`
- 公告：`http://localhost:3000/news`
- 活动列表：`http://localhost:3000/activities`
- 四格漫画：`http://localhost:3000/comic`
- 我的爱莉：`http://localhost:3000/chibi`
- 友情链接：`http://localhost:3000/friends`
- 控制后台：`http://localhost:3000/admin/`
- 用户文档与政策：`http://localhost:3000/docs/privacy`
<<<<<<< HEAD
- 「世界」小屋：`http://localhost:3000/sekai/home`
=======
- 「世界」小屋：`http://localhost:3000/home`
- 「世界」小屋 · 我的小屋：`http://localhost:3000/mychibi`
>>>>>>> c2aac65 (域名修复)

主页保留首屏主视觉、爱莉小人领养入口、下方小房间与应援按钮，其他资料与功能均为独立页面 

本地测试邮箱验证码且暂时没有 SMTP 时，可以这样启动：

```bash
EMAIL_DEV_MODE=1 npm start
```

开发模式不会发送真实邮件，验证码会显示在服务端日志中，并自动填入前端验证码输入框 公开部署时请配置 SMTP，并移除 `EMAIL_DEV_MODE` 

可通过环境变量调整：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `ADMIN_USER` | 空 | 可选：额外指定一个管理员用户名；站长账号已由种子数据内置 |
| `PUBLIC_SITE_URL` | 自动推断 | 审核邮件中的作品链接域名，例如 `https://fanairi.top`；未设置时使用请求域名，并从 `admin.` 子域名恢复主站域名 |
| `SMTP_HOST` | 空 | SMTP 服务器地址；配置后发送注册 / 重置验证码和通知邮件 |
| `SMTP_PORT` | `465` / `587` | SMTP 端口，配合 `SMTP_SECURE` 决定默认值 |
| `SMTP_SECURE` | 空 | 设为 `1` 使用 SSL；587 端口默认改用 STARTTLS，如需 587 隐式 TLS 请设置 `SMTP_TLS_MODE=ssl` |
| `SMTP_TLS_MODE` | 按端口 | `ssl` 或 `starttls`，用于覆盖端口推断 |
| `SMTP_AUTH_METHOD` | 自动 | `login` 或 `plain`，默认根据服务器能力自动选择 |
| `SMTP_TIMEOUT_MS` | `20000` | SMTP 连接与响应超时 |
| `SMTP_DEBUG` | 空 | 设为 `1` 在服务端日志输出 SMTP 连接与认证过程 |
| `SMTP_ALLOW_INSECURE` | 空 | 设为 `1` 才允许在未启用 STARTTLS 的连接上发送账号密码，不建议生产使用 |
| `SMTP_USER` | 空 | SMTP 登录用户名 |
| `SMTP_PASS` | 空 | SMTP 登录密码或授权码 |
| `SMTP_FROM` | `SMTP_USER` | 发件人，例如 `FanAiri <no-reply@example.com>` |
| `SMTP_HELO` | `localhost` | SMTP EHLO 名称 |
| `EMAIL_CODE_SECRET` | 内置本地值 | 验证码哈希密钥，公开部署时请改为随机长字符串 |
| `EMAIL_DEV_MODE` | 空 | 本地测试设为 `1`：不发送邮件，验证码写入服务端日志并返回前端自动填入；`NODE_ENV=production` 时自动忽略 |

## 素材放置指南

首次启动会自动创建 `res` 下的基础目录；卡面、音乐、插画等文件直接放入即可，刷新页面就会读取，无需修改代码 

```
res/
├─ items/                 主视觉 / 立绘（首张图或文件名含 hero、portrait、立绘 的图片会优先作为首屏立绘）
├─ Cards/                 按「稀有度 / 卡名 / 花前·花后」组织（推荐）
│  ├─ 4star/
│  │  └─ 甘いひととき/
│  │     ├─ 花前.png
│  │     └─ 花后.png
│  ├─ 3star/ …
│  ├─ 2star/ …            单张卡面可直接放图片
│  ├─ 1star/ …
│  └─ birthday/
├─ songs/                 音乐文件（FLAC 会自动读取完整元数据与内嵌封面）
├─ pictures/              站点图标 / 星星 / 生日标识等品牌资源
├─ events/                爱莉箱活素材（banner_event_story.png / bg.png / logo.png）
├─ comic/                 四格漫画图片（按文件名 / 目录顺序展示）
└─ videos/                站点视频资源（不参与作品墙）
```

也兼容旧版平铺结构 `res/Cards/untrained/` + `res/Cards/trained/`，两种布局可以同时存在 

### 卡面

- 支持格式：`PNG` / `JPG` / `JPEG` / `WebP` / `AVIF` / `GIF` / `SVG` 
- 推荐结构：`res/Cards/{稀有度}/{卡名}/花前.png` 与 `花后.png`，同目录下的两张图会自动配对成「特训前 / 特训后」 
- 兼容结构：`res/Cards/untrained/` 与 `res/Cards/trained/` 中「去掉扩展名后的文件名」相同即视为同一张卡的前后篇 
- 也可用后缀区分，例如 `airi_001_untrained.png` 与 `airi_001_trained.png`、`airi_001_u.jpg` 与 `airi_001_t.png`，会自动去掉 `_untrained` / `_trained` / `_u` / `_t` / `特训前` / `特训后` / `未觉醒` / `觉醒` / `花前` / `花后` 等后缀 
- 稀有度会尝试从目录名或文件名识别，例如 `4star`、`★4`、`rarity_4`、`r4`；生日卡、1★ / 2★ 等没有前后篇的图片会作为单张卡面独立展示 
- 卡面页默认按稀有度分组；特训前使用 `res/pictures/花前星星.png`，特训后使用 `res/pictures/花后星星.png`，生日卡使用 `res/pictures/生日卡标识.png` 
- 卡面列表只加载 `res/Cards/.thumbs/` 下自动生成的 WebP 缩略图，点击卡面打开详情后才加载完整卡面；活动、插画、帖子图片也会在服务端生成 `.thumbs/` 缩略图，列表和后台审核只加载缩略图，详情弹窗才下载原图
- 缩略图优先使用 Python 3 + Pillow 生成，也支持 ImageMagick；新增大量图片后可运行 `npm run thumbs` 预生成，缺少可用图片处理工具或生成失败时会自动回退原图
- 可选 `res/Cards/meta.json` 覆盖标题与稀有度：

```json
{
  "4star/甘いひととき/花前.png": { "title": "甜蜜时光", "rarity": 4 },
  "4star/甘いひととき": { "title": "甜蜜时光", "rarity": 4 },
  "3star/夢を応援！": { "title": "为梦想应援", "rarity": 3 }
}
```

键名可以是相对 `res/Cards` 的完整路径、去掉扩展名的路径、配对后的卡面 key，或完整文件名 

### 音乐

- 支持格式：`MP3` / `M4A` / `AAC` / `OGG` / `OGA` / `WAV` / `FLAC` / `WEBM` 
- 文件名即曲名；`01_`、`02.` 这类数字前缀会被去掉 
- 可选 `res/songs/meta.json` 覆盖曲名：

```json
{
  "01_More_More_Jump.mp3": { "title": "More More Jump!" },
  "Stella": { "title": "Stella（爱莉 Solo Ver.）" }
}
```

- FLAC 会自动读取 Vorbis Comment 标签、STREAMINFO 技术信息和内嵌封面；播放器展示标题、艺术家、专辑、日期、流派、音轨 / 碟号等摘要 
- 内嵌封面会缓存到 `UsrContent/covers/`，通过 `/cover-art/` 提供；没有内嵌封面时使用首屏立绘 / `res/items` 作为播放器封面 
- 服务端支持 Range 请求，可自由拖动进度条 

### 内容扩展模板：卡面 / 箱曲 / 活动 / 小知识

新增内容时建议按下面的顺序操作：**先放素材，再改数据文件，最后重启并逐项检查页面和跳转链接**

通用检查：

```bash
npm run check
npm start
```

修改 `lib/*.mjs`、`trivia.html`、`res/Cards/meta.json` 或 `res/songs/meta.json` 后需要重启服务；仅修改图片、音乐文件时通常刷新页面即可，若遇到缓存或索引未更新，也建议重启

---

#### A. 小知识 / 角色资料

小知识页面的内容分为两类：

1. **角色基本资料、故事、关键词**：在 `assets/js/config.js` 中维护
2. **「你知道吗？」卡片**：直接写在 `trivia.html` 的 `#knowledgeGrid` 中

##### A-1. 修改角色资料

编辑 `assets/js/config.js`：

```js
profile: [
  { label: '姓名', value: '桃井爱莉' },
  { label: '英文名', value: 'Momoi Airi' },
  { label: '团队', value: 'MORE MORE JUMP!' },
],

intro: [
  '第一段角色介绍 ',
  '第二段角色介绍 ',
],

keywords: ['自信满满', '偶像热爱', '很会照顾大家'],
```

- `profile` 渲染为基本资料表格
- `intro` 渲染为「关于爱莉」正文
- `keywords` 渲染为性格关键词标签
- 修改后刷新 `/trivia`

##### A-2. 新增小知识卡片

打开 `trivia.html`，找到：

```html
<div class="knowledge-grid" id="knowledgeGrid">
```

在 `#knowledgeGrid` **内部**追加卡片，示例：

```html
<article class="knowledge-card" data-reveal>
  <h3>小知识标题</h3>
  <p>这里填写关于爱莉、MORE MORE JUMP! 或 Project SEKAI 的小知识内容</p>
  <span class="knowledge-tag">爱莉小知识</span>
</article>
```

带站内跳转链接的示例：

```html
<article class="knowledge-card" data-reveal>
  <h3>爱莉的卡面</h3>
  <p>可以在卡面一览中看到爱莉的历代卡面</p>
  <p><a href="/cards">前往卡面一览 →</a></p>
</article>
```

站外链接必须加：

```html
<a href="https://example.com" target="_blank" rel="noopener noreferrer">外部资料</a>
```

注意事项：

- 卡片必须放在 `.knowledge-grid` 内，否则会失去两列布局和 `gap` 间距，移动端也可能挤压
- `data-reveal` 控制滚动出现动画，不要删除
- `knowledge-tag` 是可选标签；不需要标签时直接省略
- 卡片内容是 HTML 文本，不要放入未转义的 `<script>`
- 站内链接使用 `/cards`、`/music`、`/activities` 这类根路径，不要写成 `cards.html` 相对路径
- 新增后刷新 `/trivia`，检查桌面两列、移动端单列，以及卡片内链接是否可点击

#### B. 新卡面

##### B-1. 放图片

推荐一张卡一个目录，目录名使用 **Project SEKAI master 中的日文卡名**，方便自动关联详情和跳转链接：

```text
res/Cards/4star/新卡名/花前.png
res/Cards/4star/新卡名/花后.png
```

也可以使用：

- `res/Cards/3star/卡名/花前.png` 与 `花后.png`
- 旧版 `res/Cards/untrained/` + `res/Cards/trained/`
- `xxx_untrained.png` / `xxx_trained.png`、`xxx_u.png` / `xxx_t.png` 等后缀

##### B-2. 可选：覆盖显示标题和稀有度

编辑 `res/Cards/meta.json`：

```json
{
  "4star/新卡名": {
    "title": "中文显示标题",
    "rarity": 4
  }
}
```

##### B-3. 让详情信息和跳转链接正确显示

卡面页的详情弹窗会使用以下数据：

- `lib/sekai-data.mjs` 的 `SEKAI_CARD_IDS`：日文卡名 → 官方卡牌 ID
- `lib/sekai-card-details.mjs`：卡牌 ID → 属性、上线时间、活动 ID、活动名、技能
- `lib/sekai-card-cn.mjs`：卡牌 ID → 国服官方中文卡名、技能名、满级技能描述、活动中文名；国服未上线的卡牌回退到现有日文资料
- `lib/sekai-card-meta.mjs`：卡牌 ID → 卡牌类型、是否带发型

新增卡牌时，优先让 `res/Cards/.../卡名` 或图片基名与 `SEKAI_CARD_IDS` 中的日文卡名完全一致若新卡尚未收录，需要补：

```js
// lib/sekai-data.mjs
'日文卡名': 12345,
```

```js
// lib/sekai-card-details.mjs
"12345": {
  attr: "cute",
  releaseAt: "2027/01/01",
  eventId: 999,
  eventName: "活动名",
  skillName: "技能名",
  skillMax: "满级技能描述",
},
```

```js
// lib/sekai-card-meta.mjs
"12345": {
  name: "日文卡名",
  cardType: "常驻",
  hasHair: false,
},
```

生成链接规则：

- 卡面详情链接：`https://sekai.best/card/{卡牌 ID}`
- 所属活动链接：`https://sekai.best/event/{活动 ID}`

如果 `SEKAI_CARD_IDS` 没有命中，卡面和标题仍会显示，但详情属性、技能、Sekai Viewer 链接会缺失
如果 `sekai-card-details.mjs` 没有 `eventId`，「所属活动」链接也不会出现

##### B-4. 验证卡面

1. 重启服务
2. 打开 `/cards`
3. 检查卡面是否出现在正确星级分组
4. 点击卡面，检查：
   - 花前 / 花后切换
   - 属性
   - 上线时间
   - 卡牌类型
   - 技能
   - 「所属活动」链接
   - 「在 Sekai Viewer 查看此卡面」链接
5. 如果链接不对，检查 `SEKAI_CARD_IDS` 或 `sekai-card-details.mjs` 的 ID 是否填错

#### C. 新活动

##### C-1. 准备活动素材

活动素材按类型放在三个目录：

```text
res/events/<活动文件夹>/                  # 爱莉箱活，category: box
res/events/EXevents/<活动文件夹>/         # WorldLink 活动，category: wl
res/events/Banevents/<活动文件夹>/        # Ban主为爱莉的混活，category: mix
```

每个活动目录至少放一张缩略图；支持以下文件名自动识别：

```text
res/events/<活动文件夹>/
├─ banner_event_story.png             # 传统箱活缩略图
├─ event_<eventId>_event_story_banner.png  # 新版活动缩略图
├─ event_<eventId>_banner.png         # 新版活动大图
├─ WLbanner.png                       # WorldLink 大图
├─ banner.png                         # 通用大图
├─ bg.png                             # 可选，详情背景
└─ logo.png / event_<eventId>_logo.png  # 可选，活动标志
```

缩略图会优先使用 `banner_event_story.png`，其次使用 `event_<id>_event_story_banner.png` 等候选文件；详情背景会优先使用 `bg.png`，没有时自动使用活动大图

##### C-2. 添加活动数据

编辑 `lib/event-data.mjs` 的 `MORE_MORE_JUMP_EVENTS` 数组：

```js
{
  folder: 'EXevents/新活动文件夹',
  eventId: 999,
  nameZh: '官方中文活动名（没有则保留日文）',
  nameEn: 'Event Name',
  nameJp: 'イベント名',
  attribute: 'Cute',
  category: 'wl',
  period: '2027/01/01 15:00 - 2027/01/08 20:59',
  startAt: '2027-01-01T15:00:00+08:00',
  endAt: '2027-01-08T20:59:59+08:00',
  songFile: '新箱曲.flac',
  songTitle: '新箱曲',
  summary: '活动简介',
},
```

字段说明：

| 字段 | 要求 |
|---|---|
| `folder` | 必须与 `res/events/` 下的真实相对目录一致，例如 `EXevents/...` |
| `eventId` | 官方活动 ID；用于倒序排列、`EVENT ID` 和 Sekai Viewer 链接 |
| `nameZh` | 活动列表和详情显示名；优先官方中文名，没有官方中文名时保留日文 |
| `nameEn` / `nameJp` | 原始英文 / 日文名，仅作为数据备份，不再直接展示日文 |
| `attribute` | 活动属性，如 `Cute` / `Cool` / `Pure` / `Happy` / `Mysterious` |
| `category` | `box` = 爱莉箱活、`wl` = WorldLink、`mix` = Ban主为爱莉的混活 |
| `period` | 页面显示的活动日期与时间 |
| `startAt` / `endAt` | 国服精确开始 / 结束时间，使用带 `+08:00` 的 ISO 时间；用于置顶、徽章和进度条 |
| `songFile` | 必须与 `res/songs/` 中的文件名完全一致；没有箱曲可省略 |
| `songTitle` | 找不到音频时用于提示的标题 |
| `summary` | 活动详情简介 |

活动列表会按分组展示，并在组内按 `eventId` 从大到小排列若国服尚未公布活动时间，可把 `startAt` / `endAt` 留空，并把 `period` 写成 `国服时间待定`；该活动不会参与置顶和进度计算

##### C-3. 验证活动

1. 重启服务
2. 打开 `/activities`
3. 检查活动是否出现、排序是否正确
4. 点击活动卡片，检查：
   - 缩略图 `banner_event_story.png`
   - 背景 `bg.png`
   - 标志 `logo.png`
   - 活动日期和属性
   - 箱曲标题
   - 「播放箱曲」是否可点击
   - 「在 Sekai Viewer 查看活动」链接是否为正确 `eventId`
5. 若箱曲显示「箱曲准备中」，检查 `songFile` 与 `res/songs/` 中的实际文件名

#### D. 新箱曲

##### D-1. 放入音乐文件

把音频放入 `res/songs/`，支持：

```text
MP3 / M4A / AAC / OGG / OGA / WAV / FLAC / WEBM
```

文件名可以与 `title` 不完全相同，但为了稳定匹配，推荐文件名和 FLAC 内标题都使用正式曲名服务端会同时用以下值匹配：

- 去掉扩展名后的文件名
- `res/songs/meta.json` 中的标题
- FLAC 内嵌标题

匹配时会忽略空格、大小写、全角 / 半角、部分标点和符号

##### D-2. 添加箱曲映射

编辑 `lib/airi-box-songs.mjs` 的 `AIRI_BOX_SONGS`：

```js
{
  boxNumber: 8,
  label: '八箱曲',
  eventId: 999,
  eventName: '中文活动名',
  title: '新箱曲',
  releasedAt: '2027-01-01',
},
```

- `boxNumber` 必须递增；音乐页按箱数从新到旧排列
- `label` 会显示在音乐页，例如「八箱曲」
- `eventId` 应与 `lib/event-data.mjs` 中对应活动一致
- `title` 应与音频文件名或 FLAC 标题匹配
- `releasedAt` 用于记录上线日期

##### D-3. 让活动详情可以播放箱曲

在 `lib/event-data.mjs` 对应活动对象中，把 `songFile` 写成 **`res/songs/` 下的真实文件名**：

```js
songFile: '新箱曲.flac',
songTitle: '新箱曲',
```

活动详情点击「播放箱曲」时会跳转到：

```text
/music?song=新箱曲.flac
```

音乐播放器会按 `song.file`、`song.url` 或 `song.title` 查找歌曲；找不到时按钮不可用

##### D-4. 验证箱曲

1. 重启服务
2. 打开 `/music`
3. 检查歌曲是否出现、是否带正确的「八箱曲」标签
4. 打开 `/activities`，进入对应活动
5. 点击「播放箱曲」，确认跳转到 `/music?song=...` 并选中正确歌曲
6. 如果歌曲没有箱曲标签，检查 `title`、文件名、FLAC 标题和 `AIRI_BOX_SONGS` 是否一致
7. 如果活动详情没有箱曲，检查 `songFile` 是否与实际文件名完全一致（包括 `.flac`）

#### E. 一次新增一箱的推荐顺序

新增一箱活动时，建议按下面顺序一次完成：

1. 把箱曲文件放入 `res/songs/`
2. 在 `lib/airi-box-songs.mjs` 添加箱曲映射
3. 在 `res/events/<folder>/` 放入 `banner_event_story.png`，按需放 `bg.png` / `logo.png`
4. 在 `lib/event-data.mjs` 添加活动对象，填写同一个 `eventId` 和精确的 `songFile`
5. 放入本期新卡面到 `res/Cards/`
6. 如需卡面详情和跳转，补 `lib/sekai-data.mjs`、`lib/sekai-card-details.mjs`、`lib/sekai-card-meta.mjs`
7. 执行 `npm run check`
8. 重启服务
9. 按下方检查表逐项验证

#### F. 新增内容检查表

| 页面 | 检查项 |
|---|---|
| `/trivia` | 新小知识卡片是否在 `.knowledge-grid` 内、上下间距正常、站内/站外链接可点击 |
| `/cards` | 新卡面是否出现在正确星级、花前花后切换、详情属性 / 技能 / 活动链接 |
| `/music` | 新箱曲是否出现、箱曲标签是否正确、可播放 |
| `/activities` | 活动是否出现、banner / bg / logo、箱曲播放、Sekai Viewer 链接 |
| `/api/library` | 卡面、歌曲索引是否返回新内容 |
| `/api/events` | 活动对象是否包含新活动、`song`、`sekaiUrl` |
| 服务端 | `npm run check` 通过，重启后无报错 |

常用检查命令：

```bash
curl -fsS http://localhost:3000/api/library | head -c 500
curl -fsS http://localhost:3000/api/events | head -c 500
```

#### G. 常见问题

| 现象 | 检查 |
|---|---|
| 新活动不显示 | `res/events/<folder>/banner_event_story.png` 是否存在，`folder` 是否完全一致 |
| 活动没有背景 / 标志 | 是否放了 `bg.png` / `logo.png`；它们在详情页中是可选资源 |
| 活动箱曲显示「准备中」 | `event-data.mjs` 的 `songFile` 与 `res/songs/` 实际文件名是否完全一致 |
| 箱曲没有「八箱曲」标签 | `AIRI_BOX_SONGS.title` 是否与曲名 / FLAC 标题匹配，`boxNumber` 是否正确 |
| 卡面没有 Sekai Viewer 链接 | `lib/sekai-data.mjs` 是否收录日文卡名 → 卡牌 ID |
| 卡面详情没有活动链接 | `lib/sekai-card-details.mjs` 对应 ID 是否有 `eventId` |
| 卡面详情属性 / 技能为空 | `sekai-card-details.mjs` 是否补充该卡牌 ID |
| 小知识卡片上下挤在一起 | 卡片是否误放在 `#knowledgeGrid` 外面 |

### 站点图片与视频

- `res/pictures`：存放站点图标、logo、装饰图片等品牌资源 
- `res/items/reactions`：聊天室表情包图片；文件名保持 `reaction00001.png` – `reaction00013.png` 即可自动显示；Linux 服务器区分大小写，扩展名需与实际文件一致
- `res/items/airimojis`：友情链接页可下载的爱莉动图；服务端会自动列出所有 GIF
- `res/items/airimojis/thumbs`：动图首帧 WebP 缩略图，友情链接页默认只加载这里，不自动下载 GIF；新增 GIF 后运行 `python3 scripts/generate-airimojis-thumbs.py` 生成缩略图
- 卡面、活动、插画、帖子图片的 `.thumbs/` 缩略图会在首次读取或上传时自动生成；也可运行 `npm run thumbs` 批量预生成（需要 Pillow），未生成成功时页面自动回退原图
- `res/items/爱莉表情包.zip`：友情链接页「下载压缩包」按钮指向的整包文件
- `res/videos`：存放站点视频资源，支持 `MP4` / `WebM` / `OGV` / `MOV` / `M4V` / `MKV` 
- 这些目录都不会出现在插画作品墙 

插画作品仍然保存在 `UsrContent/illustrates`：

- 用户投稿：默认进入审核队列；可选择原创或转载，转载必须填写来源链接 
- 转载作品：原创 / 转载作品均可投稿，转载内容需要填写来源链接，并会集中展示在前台「转载作品」分类 

## 爱莉小屋 / Chibi

主页首屏下方是爱莉的小房间：

- 主页小房间是公共区域：所有在线且已领养的用户都会显示爱莉小人；未领养的用户不会出现在房间里，但可以查看其他人的爱莉 
- 领取后可以选择 **校服 / 私服 / 组合服装** 三种服装 
- 房间最多同时显示 10 只小人；在线人数超过 10 时，小人会从边缘走出并淡出，再由其他用户的小人从边缘淡入 
- 每个小人的影子下方显示领养人的昵称；小人会在房间内随机散步、待机和做动作 只有自己的小人可以点击对话和拖拽移动，其他用户的小人不可操作；悬停其他用户的小人可查看领养人的资料卡（头像、昵称、@用户名与简介） 
- 房间墙面相框使用 `res/pictures/MOREMOREJUMPlogo.png` 
- 夜间（本地时间 23:00–07:00）窗外会变成黑色星空，所有小人闭眼休息、停止随机移动，头顶会显示动态的蓝色 Zzz；点击自己的小人可以手动唤醒 1 分钟，之后再闭眼休息 
- 主页房间与 `/chibi` 页面共用同一份手动唤醒倒计时，在其中一个页面唤醒后，另一个页面也会同步保持清醒 
- 主页房间可「给爱莉投喂食物」，每次增加 2 点好感度，每分钟最多投喂 1 次（按账号计时）；点击应援也会为自己的爱莉增加 1 点好感度，每分钟最多应援 1 次（需登录，按账号计时）
- 主页应援按钮位于房间下方，点击应援会让房间里所有小人一起开心跳跃 
- `/chibi` 页面可以查看自己领养的爱莉：服装、好感度、互动次数、领养时间和最近互动时间，也可以更换服装；未领取时仍可通过主页房间的领取按钮领取 
- 小人模型来自 [pjsk-pet](https://github.com/eeeeto/pjsk-pet) 使用的 Project SEKAI SD Spine 资源；模型美术版权归原权利方所有，仅作同人展示用途 小人渲染需要浏览器支持 WebGL，并使用了 `@pixi/unsafe-eval` 以兼容站点的 CSP 
- 领养记录保存在 `UsrContent/chibi.json`，不含密码等账号敏感信息 

## 数据与安全

- 运行数据保存在 `UsrContent/`：`Users/`、`chat.json`、`work-comments.json`（插画评论）、`posts.json`（帖子）、`post-images.json`（帖子图片审核状态）、`post-images/`（帖子图片）、`post-comments.json`（帖子评论）、`chibi.json`（爱莉领养记录）、`comments/`（历史话题数据，仅保留）、`illustrates/`、`covers/`、`sessions.json`、`support.json`、`email-codes.json`、`metrics.json`、`system-history.json`（CPU / 内存 / 网络历史趋势）、`announcements/index.json`（公告元数据）、`announcements/*.md`（公告 Markdown 正文）、`announcements/img/`（公告图片）
- 注册时必须填写邮箱并验证 6 位验证码；密码需要二次确认 忘记密码通过注册邮箱验证码重置，并会清除该用户的旧会话；修改邮箱需要先验证当前邮箱，再验证新邮箱；修改密码和主动删除账号都需要通过当前绑定邮箱验证码验证，删除账号还会校验当前密码，删除后已发布内容保留并显示为「已注销用户」
- 内容审核：用户新投稿默认 `pending`，前台只公开 `approved`；聊天消息即时公开，站长可在后台删除不当消息；旧话题数据保留在 `comments/`，当前前台仅提供聊天室 
- 密码使用 `scrypt` 加盐哈希；会话令牌仅以 SHA-256 摘要形式落盘，Cookie 为 `HttpOnly` + `SameSite=Lax` 
- 站长账号密码只以 scrypt salt/hash 形式保存在 `lib/admin-seed.mjs`，仓库与运行数据中都没有明文密码 
- 注册规则：用户名 3–20 位英文或数字；昵称 2–10 个字（任意字符）；密码 8–72 位 
- 用户内容全部按纯文本渲染（公告正文与帖子使用安全的 Markdown 渲染）；上传图片会做 MIME 与文件头校验，并限制 8MB
- 已内置 CSP、目录穿越防护、登录 / 注册 / 聊天 / 点赞限流，以及 `/api/admin/*` 的站长权限校验 
- 公开部署时建议放在 HTTPS 反向代理之后，并设置强随机环境变量与定期备份 `UsrContent/` 

## 控制后台

控制后台前端独立放在 `admin/`，由同一个 Node 进程在 `/admin/` 提供；如需独立域名，可将 `/admin/` 与 `/api/admin/*` 反向代理到本服务各功能使用独立页面（如 `/admin/overview`、`/admin/images`、`/admin/logs`），后台公共壳层、登录框、侧栏和弹窗由 `lib/admin-page.mjs` 在服务端直接输出，不依赖前端脚本注入

- **站长账号**：用户名 `01ersan23`，昵称 `铃一贰叁` 密码只以 scrypt 哈希保存在 `lib/admin-seed.mjs`；如需更换密码，请生成新的 salt/hash 后替换该文件 
- **图片审核**：帖子图片与插画图片统一待审核 / 通过 / 拒绝，列表显示“帖子 / 插画”来源徽章
- **插画管理**：按状态筛选和搜索插画，支持审核与删除
- **帖子管理**：搜索帖子标题、内容或作者，查看图片审核状态并删除帖子
- **聊天管理**：查看聊天室消息，删除不当内容
- **用户管理**：页面顶部显示最近注册用户；搜索昵称 / 用户名 / 邮箱；查看注册用户、邮箱与最近登录；可设为赞助者 / 画师、封禁 / 解封；仅站长可以修改管理员角色和删除用户，删除用户前需要再次验证站长密码
- **公告**：发布、置顶 / 取消置顶、删除，前台「公告」展示；被设为赞助者的用户会自动出现在公告页赞助者名单；支持在公告中上传并插入图片
- **状态监控**：今日 / 总访问量、独立访客、今日注册请求、用户数、在线人数、插画总数、帖子总数、待审核图片、聊天消息、近 14 日访问趋势、Node 进程与系统状态；服务状态下方提供 CPU 使用率、内存使用率、网络上传 / 下载折线图，可切换 1 分钟 / 1 小时 / 1 天 / 1 周 / 1 个月 / 1 年时间轴；系统占用实时更新，内容变更后自动刷新当前后台页面
- **运行日志**：记录本次服务启动后的全部日志，支持在后台导出此次运行日志；服务关闭时会等待日志完整写入 `UsrContent/runtime.log`
- **AI 审核**：AI 审核记录在服务端完整保存，管理页面显示最近 50 条；仅站长可以调整 AI 审核配置与测试 AI 审核，保存前需要再次验证站长密码
- **后台接口**：`/api/admin/stats`、`/api/admin/system-live`、`/api/admin/updates`、`/api/admin/system-history`、`/api/admin/logs`、`/api/admin/logs/export`、`/api/admin/users*`、`/api/admin/works*`、`/api/admin/chat*`、`/api/admin/announcements*`，全部需要管理员会话；敏感操作需要站长权限
- **生产安全**：`TRUST_PROXY=1` 时只信任本机 Nginx 的 `X-Real-IP`；`COOKIE_SECURE=1` 时 Session Cookie 带 `Secure`，部署说明见 `DEPLOYMENT.md`

## 主题色

| 名称 | 色值 |
| --- | --- |
| 主色 · 粉桃 | `#FFAACC` |
| 青绿 | `#33CCBB` |
| 叶绿 | `#88DD44` |
| 蜜桃 | `#FFCCAA` |
| 天空蓝 | `#99CCFF` |
| 薄荷 | `#99EEDD` |

颜色统一定义在 `assets/css/tokens.css` 的 CSS 变量中 

## 目录结构

```
FanAiri/
├─ index.html             主页（主视觉、爱莉小屋与应援）
├─ trivia.html            小知识 / 角色资料
├─ cards.html             卡面一览
├─ music.html             音乐播放
├─ illustrations.html     插画作品墙
├─ forum.html             聊天室聊天室
├─ news.html              公告
├─ activities.html        活动列表与箱曲播放
├─ comic.html             四格漫画
├─ chibi.html             我的爱莉 / 好感度
├─ friends.html           友情链接、QQ 群与爱莉动图下载
├─ server.mjs
├─ package.json
├─ admin/                 独立控制后台（index.html · admin.css · admin.js）
├─ assets/
│  ├─ css/                tokens.css · layout.css · components.css
│  ├─ js/                 boot · shell · config · api · ui · auth · cards · player · works · chat · announcements · online · support · comics · events · friends · chibi · app
│  ├─ chibi/              爱莉 SD 模型、图集、Spine 与 CSP 兼容运行时
│  └─ img/                icon.svg
├─ lib/                   router · http · store · auth · email · ai · admin-seed · admin · runtime-log · library · airi-box-songs · flac · works · chat · announcements · metrics · support · comics · events · event-data · sekai-data · sekai-card-details · sekai-card-cn · sekai-card-meta · chibi
├─ scripts/               生成爱莉动图首帧缩略图等维护脚本
├─ res/                   用户素材（见上方指南）
└─ UsrContent/            运行时数据（自动生成：用户、聊天、爱莉领养、历史评论、作品、封面、会话、统计、公告）
```

## 说明

本项目为非官方粉丝作品，与 SEGA / Colorful Palette / Crypton Future Media 无关 角色与相关素材版权归原权利方所有；用户投稿作品版权归投稿者所有 
