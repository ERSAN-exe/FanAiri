# FanAiri 技术文档

## FanAiri项目使用到的技术如下表所示

| 层级 | 使用内容 |
| --- | --- |
| 前端 | HTML、CSS、JavaScript，CSS Variables，PixiJS + Pixi Spine|
| 服务端 | Node.js `>=18.17`， `http`、`fs/promises`、`crypto` |
| 数据 | JSON 文件 |
| 认证 | scrypt 加盐密码、HttpOnly Cookie、Session Token SHA-256 落盘 |
| 邮件 | SMTP|
| 图片 | Python Pillow / ImageMagick 生成 WebP 缩略图 |
| 部署 | Nginx + systemd + Let's Encrypt |

# 项目结构

```text
FanAiri/
├─ nav.html                   导航页
├─ index.html                 主站主页
├─ trivia.html                小知识 / 角色资料
├─ cards.html                 卡面一览
├─ music.html                 音乐
├─ news.html                  公告
├─ activities.html            活动
├─ comic.html                 四格漫画
├─ friends.html               友情链接
├─ footer.html                主站页脚
├─ community/                 社区
│  ├─ nav.html                社区主页
│  ├─ nav.js                  社区主页热门内容
│  ├─ illustrations.html      插画
│  ├─ posts.html              帖子
│  ├─ forum.html              聊天室
│  ├─ news.html               公告
│  ├─ messages.html           消息通知
│  ├─ my-works.html           我的作品
│  ├─ my-likes.html           我的点赞
│  ├─ community.js
│  └─ footer.html             社区页脚
├─ account/                   账号中心
│  ├─ login.html              登录
│  ├─ signup.html             注册
│  ├─ recover.html            找回账号与重置密码
│  ├─ profile.html            个人信息、账号安全与其他设置
│  ├─ account.js
│  ├─ account.css
│  └─ footer.html             账号页脚
├─ docs/                      隐私政策、用户协议、社区规范等
├─ sekai/                     「世界」小屋
│  ├─ home.html               /home 与 /mychibi 共用页面
│  ├─ news.html               公告
│  ├─ sekai.css
│  ├─ sekai.js
│  ├─ footer.html
│  ├─ data/characters.json    26 位角色、服装与对话
│  ├─ data/characters_special.json  特殊节日与角色生日专属对话
│  └─ res/
│     ├─ chibi/chibis/        角色 Spine / Atlas
│     ├─ food/                角色食物图片
│     ├─ logo/                组合 PNG Logo
│     └─ …                    其他世界小屋素材
├─ playground/                小游戏
│  ├─ index.html              小游戏主页（/playground）
│  ├─ index.js
│  ├─ rank.html               排行榜（/playground/rank）
│  ├─ rank.js
│  ├─ shared.js               小人 / 场景 / 排行榜等公共绘制与交互
│  ├─ playground.css
│  ├─ footer.html
│  ├─ chibijump/              ChibiJUMP（/chibijump）
│  ├─ flappychibi/            FlappyChibi（/flappychibi）
│  ├─ chibidino/              ChibiDino（/chibidino）
│  └─ chibitower/             叠叠乐（/chibitower）
├─ admin/                     后台 CSS / JS
├─ assets/
│  ├─ css/                    tokens.css · layout.css · components.css · nav.css
│  ├─ js/                     boot · shell · config · api · ui · auth · nav · …
│  ├─ chibi/                  主站爱莉 Spine、Pixi 运行时
│  └─ img/
├─ lib/                       服务端模块（auth、http、posts、chibi、admin…）
├─ scripts/                   缩略图等维护脚本
├─ res/                       静态素材（不入 Git）
├─ UsrContent/                运行时数据（不入 Git）
├─ logs/                      运行日志（启动时间-停止时间.log）
├─ server.mjs
└─ package.json
```

运行数据保存在 `UsrContent/`：

```text
UsrContent/
├─ Users/                     用户记录
├─ sessions.json              会话
├─ chibi.json                 主站爱莉领养记录
├─ chat.json                  聊天室消息
├─ illustrates/               插画元数据与图片
├─ work-comments.json         插画评论
├─ posts.json                 帖子
├─ post-images.json           帖子图片记录
├─ post-images/               帖子图片
├─ post-comments.json         帖子评论
├─ reports.json                用户举报记录
├─ notifications.json         系统通知记录
├─ announcements/             公告元数据、Markdown 与图片
├─ covers/                    FLAC 内嵌封面缓存
├─ support.json               应援计数
├─ playground-scores.json     小游戏排行榜（每游戏 / 难度保留最佳成绩）
├─ metrics.json               访问统计
├─ system-history.json        CPU / 内存 / 网络历史
├─ email-codes.json           邮箱验证码
├─ retired-usernames.json     已注销账号保留的用户名（禁止重新注册）
├─ admin-mails.json           后台邮件发送记录
└─ sessions/                  其他运行数据
```

素材目录 `res/`：

```text
res/
├─ items/                     主视觉、立绘、表情包
├─ Cards/                     卡面
├─ songs/                     音乐
├─ pictures/                  站点图片、星星、生日卡标识
├─ events/                    活动素材
├─ comic/                     四格漫画
├─ videos/                    视频
└─ …                          其他静态资源
```

---

# 页面与路由

## 导航页

| 路径 | 页面 |
| --- | --- |
| `/` | 主站、社区、「世界」小屋卡片与友情链接 |

## 主站

| 路径 | 页面 |
| --- | --- |
| `/` | 主页、角色主视觉、公共爱莉小屋、应援 |
| `/trivia` | 小知识与角色资料 |
| `/cards` | 卡面一览与卡面详情 |
| `/cards/{id}` | 卡面详情（直接打开对应卡牌） |
| `/music` | 音乐播放与跨页迷你播放器 |
| `/news` | 公告 |
| `/activities` | 活动列表与箱曲 |
| `/activities/{id}` | 活动详情（直接打开对应活动） |
| `/comic` | 四格漫画 |
| `/friends` | 友情链接、QQ 群与爱莉动图 |
| `/docs/*` | 隐私政策、用户协议、社区规范（生产环境跳转到 `docs.fanairi.top`） |
| `/admin/*` | 仅本地开发使用；生产环境只通过 `admin.fanairi.top/<页面>` 提供，并移除各站点下的 `/admin` 页面 |

## 社区

| 路径 | 页面 |
| --- | --- |
| `/` | 社区主页：插画、帖子、聊天室三张卡片与热门内容 |
| `/illustrations` | 插画画廊、投稿、评论与点赞 |
| `/posts` | 帖子、评论、点赞、分享 |
| `/my-works` | 我的插画与帖子管理、审核状态 |
| `/my-likes` | 我点赞过的插画与帖子 |
| `/messages` | 审核、评论、点赞消息 |
| `/forum` | 聊天室 |
| `/news` | 公告与赞助者名单 |

## 账号 s

| 路径 | 页面 |
| --- | --- |
| `/account/login` | 登录 |
| `/account/signup` | 注册账号 |
| `/account/recover` | 找回账号、重置密码 |
| `/account/{用户名}` | 个人信息、账号安全 |


| 路径 | 说明 |
| --- | --- |
| `/home` | 世界小屋公共房间 |
| `/mychibi` | 我的小屋、服装与好感度 |
| `/news` | 公告与赞助者名单 |

## 小游戏

| 路径 | 页面 |
| --- | --- |
| `/playground` | 小游戏主页、游戏卡片与实时预览 |
| `/playground/rank` | 全部小游戏与难度的排行榜 |
| `/playground/news` | 公告 |
| `/chibijump` | ChibiJUMP |
| `/flappychibi` | FlappyChibi |
| `/chibidino` | ChibiDino |
| `/chibitower` | 叠叠乐 |

## 管理后台

---

# 架构

生产环境使用九个域名，由**同一个 Node.js 进程**提供服务：

```text
https://fanairi.top          导航页
https://www.fanairi.top      跳转到 fanairi.top
https://airi.fanairi.top     主站
https://community.fanairi.top 社区
https://admin.fanairi.top    独立管理后台
https://chibi.fanairi.top    「世界」小屋
https://playground.fanairi.top 小游戏
https://account.fanairi.top  登录 / 注册 / 个人账号
https://docs.fanairi.top     文档与协议
```

```text
浏览器
  ├─ fanairi.top ───────────┐
  ├─ airi.fanairi.top ──────┤
  ├─ community.fanairi.top ─┤
  ├─ chibi.fanairi.top ─────┼─ Nginx ─ 127.0.0.1:3000 ─ server.mjs
  ├─ playground.fanairi.top ┤                         ├─ /api/*
  ├─ admin.fanairi.top ─────┤                         ├─ /assets/*
  ├─ account.fanairi.top ───┤                         ├─ /sekai/*
  └─ docs.fanairi.top ──────┘                         └─ UsrContent/*
```
---
# 数据与内容维护

## 卡面

目录命名结构：

```text
res/Cards/{稀有度}/{卡名}/花前.png
res/Cards/{稀有度}/{卡名}/花后.png
```

添加卡面后应在这些文件中添加卡面数据：

- `lib/sekai-data.mjs`：日文卡名 → 卡牌 ID
- `lib/sekai-card-details.mjs`：属性、上线时间、活动、技能
- `lib/sekai-card-cn.mjs`：卡名、技能与活动名
- `lib/sekai-card-meta.mjs`：卡牌类型与发型信息

## 音乐与活动

### 添加新箱曲

音频放入 `res/songs/`

- 文件名需修改为曲名
- 使用 `res/songs/meta.json` 覆盖标题
- FLAC 会读取标签与内嵌封面，封面会缓存到 `UsrContent/covers/`
- 爱莉箱曲映射在 `lib/airi-box-songs.mjs`，按 `boxNumber` 从新到旧显示
- 活动详情中的 `songFile` 必须要与 `res/songs/` 中放入的音频文件文件名完全一致

### 添加活动

活动素材目录：

```text
res/events/<活动文件夹>/                   爱莉箱活
res/events/EXevents/<活动文件夹>/          WorldLink
res/events/Banevents/<活动文件夹>/         混活 
```

活动数据在 `lib/event-data.mjs`

需要补充 `folder`、`eventId`、`nameZh`、`category`、`period` / `startAt` / `endAt`、`songFile` 、 `songTitle` 、 `summary`

## 世界小屋角色数据

小人对话文本在： `sekai/data/characters.json`中

```json
  {
    "id": 7,
    "name": "桃井爱莉",
    "unit": "MORE MORE JUMP!",
    "personality": "happy",
    "costumes": [
      {
        "spine": "sd_07airi_normal",
        "costume": "校服"
      },
      {
        "spine": "sd_07airi_cloth001",
        "costume": "私服"
      },
      {
        "spine": "sd_07airi_unit",
        "costume": "组合服装"
      }
    ],
    "quotes": [
    "文本1",
    "文本2"
    ],
    "english": "airi"
  },
```

## 缩略图

使用如下命令生成缩略图

```bash
npm run thumbs
```

- 卡面 `.thumbs/`
- 活动 `.thumbs/`
- 插画 `.thumbs/`
- 帖子图片 `.thumbs/`
- 爱莉动图首帧缩略图

---

# 本地运行

## 环境要求

- Node.js `>= 18.17`（推荐 Node.js 22）
- Python 3 、 Pillow 或 ImageMagick，用于生成缩略图
- 浏览器需支持 WebGL来渲染「世界」小屋的 Spine 小人

```bash
git clone https://github.com/ERSAN-exe/FanAiri.git
cd FanAiri
npm start
```

默认地址：`http://localhost:3000`

```bash
npm run dev        # 文件变化时自动重启
npm run check      # 检查服务端、lib、前台和后台 JS 语法
npm run thumbs     # 批量预生成缩略图（需要 Python 3 + Pillow）
```

## 本地页面

```text
http://localhost:3000/                     主站
http://localhost:3000/nav                  导航页
http://localhost:3000/community/nav        社区主页
http://localhost:3000/community/illustrations  社区 · 插画
http://localhost:3000/community/posts      社区 · 帖子
http://localhost:3000/community/forum      社区 · 聊天室
http://localhost:3000/community/my-likes   社区 · 我的点赞
http://localhost:3000/community/news       社区 · 公告
http://localhost:3000/home                 「世界」小屋
http://localhost:3000/mychibi              世界小屋 · 我的小屋
http://localhost:3000/sekai/news           世界小屋 · 公告
http://localhost:3000/playground           小游戏主页
http://localhost:3000/playground/rank      小游戏排行榜
http://localhost:3000/playground/news      公告
http://localhost:3000/chibijump            小游戏 · ChibiJUMP
http://localhost:3000/flappychibi          小游戏 · FlappyChibi
http://localhost:3000/chibidino            小游戏 · ChibiDino
http://localhost:3000/chibitower           小游戏 · 叠叠乐
http://localhost:3000/admin/overview       控制后台（本地开发入口）
http://localhost:3000/admin/mail           控制后台 · 邮件发送
http://localhost:3000/docs/privacy         用户政策
```

```bash
EMAIL_DEV_MODE=1 npm start #临时启用开发验证码
```

---

# 部署文档

## 网站域名

实际网站域名与配置：

>应提前在CDN提供商处进行域名解析

```text
fanairi.top          导航页
www.fanairi.top      跳转到 fanairi.top
airi.fanairi.top     主站
community.fanairi.top 社区
admin.fanairi.top    独立后台
chibi.fanairi.top    「世界」小屋
playground.fanairi.top 小游戏
```

## 服务器初始化

```bash
sudo apt update
sudo apt upgrade -y
sudo apt install -y nginx git curl rsync ufw fail2ban certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo adduser --system --group --home /opt/fanairi fanairi
sudo mkdir -p /opt/fanairi
sudo chown fanairi:fanairi /opt/fanairi
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 拉取代码与素材

```bash
sudo -u fanairi git clone https://github.com/ERSAN-exe/FanAiri.git /opt/fanairi
cd /opt/fanairi
sudo -u fanairi bash -lc 'npm install --omit=dev && npm run check'
```

需要使用SFTP或其他文件传输工具将
/res
/assets/chibi/chibis
/sekai/res
中的文件补充完整

## 生产环境变量

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 监听地址生产建议 `127.0.0.1` |
| `PORT` | `3000` | 监听端口 |
| `NODE_ENV` | 空 | 生产环境设为 `production` |
| `TZ` | 系统时区 |  `Asia/Shanghai` |
| `TRUST_PROXY` | 空 | 设为 `1` 后仅信任本机 Nginx 的 `X-Real-IP` |
| `COOKIE_SECURE` | 空 | 设为 `1` 后 Cookie 带 `Secure`，必须配合 HTTPS |
| `PUBLIC_SITE_URL` | 自动推断 | 邮件中的公开主站地址，例如 `https://airi.fanairi.top` |
| `COMMUNITY_ORIGIN` | `https://community.fanairi.top` | 社区生产域名 |
| `CHIBI_ORIGIN` | `https://chibi.fanairi.top` | 「世界」小屋生产域名 |
| `PLAYGROUND_ORIGIN` | `https://playground.fanairi.top` | 小游戏生产域名 |
| `SHARED_COOKIE_DOMAIN` | `.fanairi.top` | 主站、社区、世界小屋与小游戏共享登录 Cookie 的域名 |
| `ADMIN_USER` | 空 | 可选的额外管理员用户名站长账号由种子数据内置 |
| `EMAIL_CODE_SECRET` | 内置本地值 | 验证码哈希密钥，生产必须改成随机长字符串 |
| `EMAIL_DEV_MODE` | 空 | 本地开发验证码模式生产自动忽略 |
| `SMTP_HOST` | 空 | SMTP 地址，例如 `smtp.163.com`；连接时强制解析为 IPv4（不支持 IPv6 SMTP 主机） |
| `SMTP_PORT` | 按模式 | 465 / 587 |
| `SMTP_SECURE` | 空 | 465 端口通常设为 `1` |
| `SMTP_TLS_MODE` | 按端口 | `ssl` 或 `starttls` |
| `SMTP_AUTH_METHOD` | 自动 | `login` 或 `plain` |
| `SMTP_TIMEOUT_MS` | `20000` | SMTP 连接与响应超时 |
| `SMTP_DEBUG` | 空 | 设为 `1` 输出 SMTP 调试日志 |
| `SMTP_ALLOW_INSECURE` | 空 | 仅测试使用，不建议生产开启 |
| `SMTP_USER` | 空 | SMTP 用户名 |
| `SMTP_PASS` | 空 | SMTP 密码 / 客户端授权码 |
| `SMTP_FROM` | `SMTP_USER` | 发件人，例如 `FanAiri <no-reply@example.com>` |
| `SMTP_HELO` | `localhost` | SMTP EHLO 名称 |

```bash
sudo install -m 600 /dev/null /etc/fanairi.env
sudo nano /etc/fanairi.env
```

```bash
HOST=127.0.0.1
PORT=3000
NODE_ENV=production
TZ=Asia/Shanghai

TRUST_PROXY=1
COOKIE_SECURE=1

PUBLIC_SITE_URL=https://airi.fanairi.top
COMMUNITY_ORIGIN=https://community.fanairi.top
CHIBI_ORIGIN=https://chibi.fanairi.top
PLAYGROUND_ORIGIN=https://playground.fanairi.top
SHARED_COOKIE_DOMAIN=.fanairi.top

EMAIL_CODE_SECRET=替换成随机长字符串

SMTP_HOST=smtp.163.com
SMTP_PORT=465
SMTP_SECURE=1
SMTP_USER=邮箱@163.com
SMTP_PASS=客户端授权码
SMTP_FROM="FanAiri <邮箱@163.com>"
SMTP_HELO=fanairi.top
```

生成密钥：

```bash
openssl rand -hex 32
```

## systemd

```bash
sudo nano /etc/systemd/system/fanairi.service
```

```ini
[Unit]
Description=FanAiri fan site
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=fanairi
Group=fanairi
WorkingDirectory=/opt/fanairi
EnvironmentFile=/etc/fanairi.env
Environment=NODE_ENV=production
ExecStart=/usr/bin/node server.mjs
Restart=on-failure
RestartSec=5s
UMask=0077

NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/fanairi/UsrContent /opt/fanairi/logs

ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo install -d -o fanairi -g fanairi -m 0750 /opt/fanairi/logs
sudo systemctl enable --now fanairi
sudo systemctl status fanairi
```

## 创建公共反向代理配置

```bash
mkdir -p /etc/nginx/snippets

nano /etc/nginx/snippets/fanairi-proxy.conf
```

```bash
proxy_pass http://127.0.0.1:3000;

proxy_http_version 1.1;

proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $remote_addr;
proxy_set_header X-Forwarded-Proto $scheme;

proxy_read_timeout 120s;
proxy_connect_timeout 30s;
proxy_send_timeout 120s;
```

## 创建临时 HTTP 配置

```bash
nano /etc/nginx/sites-available/fanairi
```

```bash
server {
    listen 80;
    server_name fanairi.top www.fanairi.top;

    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }

    location / {
        return 301 https://fanairi.top$request_uri;
    }
}

server {
    listen 80;
    server_name airi.fanairi.top;

    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }

    location / {
        return 301 https://airi.fanairi.top$request_uri;
    }
}

server {
    listen 80;
    server_name community.fanairi.top;

    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }

    location / {
        return 301 https://community.fanairi.top$request_uri;
    }
}

server {
    listen 80;
    server_name admin.fanairi.top;

    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }

    location / {
        return 301 https://admin.fanairi.top$request_uri;
    }
}

server {
    listen 80;
    server_name chibi.fanairi.top;

    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }

    location / {
        return 301 https://chibi.fanairi.top$request_uri;
    }
}

server {
    listen 80;
    server_name playground.fanairi.top;

    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }

    location / {
        return 301 https://playground.fanairi.top$request_uri;
    }
}
```

```bash
ln -s /etc/nginx/sites-available/fanairi \
  /etc/nginx/sites-enabled/fanairi
```

## HTTPS证书

```bash
certbot --nginx \
  --cert-name fanairi.top \
  --expand \
  -d fanairi.top \
  -d www.fanairi.top \
  -d airi.fanairi.top \
  -d community.fanairi.top \
  -d admin.fanairi.top \
  -d chibi.fanairi.top \
  -d playground.fanairi.top \
  -d account.fanairi.top \
  -d docs.fanairi.top
```
验证证书

```bash
sudo certbot certificates
sudo certbot renew --dry-run
sudo systemctl status certbot.timer
```

## Nginx配置

```bash
nano /etc/nginx/sites-available/fanairi
```

将以下配置添加到此文件

### Nginx：导航页

```nginx
# HTTPS：导航页
server {
    listen 443 ssl http2;
    server_name fanairi.top www.fanairi.top;

    ssl_certificate
        /etc/letsencrypt/live/fanairi.top/fullchain.pem;

    ssl_certificate_key
        /etc/letsencrypt/live/fanairi.top/privkey.pem;

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;

    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    client_max_body_size 16m;
    server_tokens off;

    # 禁止从导航域名访问后台
    location = /admin {
        return 404;
    }

    location ^~ /admin/ {
        return 404;
    }

    location = /api/admin {
        return 404;
    }

    location ^~ /api/admin/ {
        return 404;
    }

    # 导航页 API：保持 fanairi.top 同源访问
    location ^~ /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_read_timeout 120s;
    }

    # 其他请求交由 Node.js 提供导航页面
    location / {
        include snippets/fanairi-proxy.conf;
    }
}
```

### Nginx：主站

```nginx
server {
    listen 80;
    server_name airi.fanairi.top;
    return 301 https://airi.fanairi.top$request_uri;
}

server {
    listen 443 ssl http2;
    server_name airi.fanairi.top;

    ssl_certificate     /etc/letsencrypt/live/fanairi.top/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/fanairi.top/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    client_max_body_size 16m;
    server_tokens off;

    location = /admin { return 404; }
    location ^~ /admin/ { return 404; }
    location ^~ /api/admin/ { return 404; }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

### Nginx：社区

```nginx
server {
    listen 80;
    server_name community.fanairi.top;
    return 301 https://community.fanairi.top$request_uri;
}

server {
    listen 443 ssl http2;
    server_name community.fanairi.top;

    ssl_certificate     /etc/letsencrypt/live/fanairi.top/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/fanairi.top/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    client_max_body_size 16m;
    server_tokens off;

    location = /admin { return 404; }
    location ^~ /admin/ { return 404; }
    location ^~ /api/admin/ { return 404; }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

### Nginx：账号

```nginx
server {
    listen 80;
    server_name account.fanairi.top;
    return 301 https://account.fanairi.top$request_uri;
}

server {
    listen 443 ssl http2;
    server_name account.fanairi.top;

    ssl_certificate     /etc/letsencrypt/live/fanairi.top/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/fanairi.top/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    client_max_body_size 16m;
    server_tokens off;

    location = /admin { return 404; }
    location ^~ /admin/ { return 404; }
    location ^~ /api/admin/ { return 404; }

    location ^~ /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }

    location / {
        include snippets/fanairi-proxy.conf;
    }
}
```

### Nginx：文档

```nginx
server {
    listen 80;
    server_name docs.fanairi.top;
    return 301 https://docs.fanairi.top$request_uri;
}

server {
    listen 443 ssl http2;
    server_name docs.fanairi.top;

    ssl_certificate     /etc/letsencrypt/live/fanairi.top/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/fanairi.top/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    server_tokens off;

    location = /admin { return 404; }
    location ^~ /admin/ { return 404; }
    location ^~ /api/admin/ { return 404; }

    location / {
        include snippets/fanairi-proxy.conf;
    }
}
```

### Nginx：后台

后台入口为 `https://admin.fanairi.top/overview`（生产环境不再暴露其他域名下的 `/admin` 页面）

创建管理页面配置文件

```bash
nano /etc/nginx/sites-available/fanairi-admin
```

写入以下内容

```nginx
server {
    listen 80;
    server_name admin.fanairi.top;
    return 301 https://admin.fanairi.top$request_uri;
}

server {
    listen 443 ssl http2;
    server_name admin.fanairi.top;

    ssl_certificate     /etc/letsencrypt/live/fanairi.top/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/fanairi.top/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    client_max_body_size 16m;
    server_tokens off;
    add_header X-Robots-Tag "noindex, nofollow" always;

    location = / { return 302 /overview; }

    location ^~ /admin/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }

    location ^~ /assets/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location ^~ /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }

    location = /favicon.ico {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

### Nginx：「世界」小屋

创建小屋配置文件

```bash
nano /etc/nginx/sites-available/fanairi-chibi
```

写入以下内容

```nginx
server {
    listen 80;
    server_name chibi.fanairi.top;
    return 301 https://chibi.fanairi.top$request_uri;
}

server {
    listen 443 ssl http2;
    server_name chibi.fanairi.top;

    ssl_certificate     /etc/letsencrypt/live/fanairi.top/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/fanairi.top/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    client_max_body_size 16m;
    server_tokens off;

    # 世界小屋域名同样不暴露后台
    location = /admin { return 404; }
    location ^~ /admin/ { return 404; }
    location ^~ /api/admin/ { return 404; }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

### Nginx：小游戏

创建小游戏配置文件

```bash
nano /etc/nginx/sites-available/fanairi-playground
```

写入以下内容

```nginx
server {
    listen 80;
    server_name playground.fanairi.top;
    return 301 https://playground.fanairi.top$request_uri;
}

server {
    listen 443 ssl http2;
    server_name playground.fanairi.top;

    ssl_certificate     /etc/letsencrypt/live/fanairi.top/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/fanairi.top/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    client_max_body_size 16m;
    server_tokens off;

    # 小游戏域名不暴露后台接口
    location = /admin { return 404; }
    location ^~ /admin/ { return 404; }
    location ^~ /api/admin/ { return 404; }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

### 启用配置

```bash
ln -sfn /etc/nginx/sites-available/fanairi \
  /etc/nginx/sites-enabled/fanairi

ln -sfn /etc/nginx/sites-available/fanairi-admin \
  /etc/nginx/sites-enabled/fanairi-admin

ln -sfn /etc/nginx/sites-available/fanairi-chibi \
  /etc/nginx/sites-enabled/fanairi-chibi

ln -sfn /etc/nginx/sites-available/fanairi-playground \
  /etc/nginx/sites-enabled/fanairi-playground
```

删除默认文件

```bash
rm -f /etc/nginx/sites-enabled/default
```

检查

```bash
nginx -t

systemctl reload nginx

systemctl status nginx

systemctl restart fanairi
```

## Https证书续期

```
systemctl enable --now certbot.timer

certbot renew --dry-run
```

### 证书续期后自动重新加载 Nginx

创建脚本

```bash
mkdir -p /etc/letsencrypt/renewal-hooks/deploy

nano /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
```

写入以下内容

```sh
#!/bin/sh

/usr/sbin/nginx -t && \
/usr/bin/systemctl reload nginx
```

配置权限

```bash
chmod 700 /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
```

## 以上部署文档中的命令为示例，需要根据实际服务器配置进行修改