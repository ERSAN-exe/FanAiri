# FanAiri（fanairi.top）生产部署与安全加固指南

本文档描述如何把当前本地项目部署到一台公网服务器，使用 `fanairi.top` 作为站点域名，使用 163 邮箱发送注册 / 找回密码 / 改邮箱验证码，并把控制后台从主站 `/admin` 分离到独立子域名 `admin.fanairi.top`

> 目标架构：
>
> - `https://fanairi.top`：公开主站
> - `https://www.fanairi.top`：跳转到主域名
> - `https://admin.fanairi.top`：独立管理后台，不通过主站 `/admin` 提供
> - Node 进程只监听 `127.0.0.1:3000`
> - Nginx 负责 HTTPS、反向代理、上传大小限制和后台入口隔离
> - `res/` 与 `UsrContent/` 通过 `rsync` 单独迁移（它们不在 Git 中）

---

## 0. 部署前必须了解的事项

### 0.1 两项生产安全配置已内置

`lib/http.mjs` 已支持以下两项生产环境配置，部署时在 systemd 环境变量中启用即可：

- `TRUST_PROXY=1`：只有来自本机回环地址（Nginx）的请求才会读取 `X-Real-IP`，它用于恢复访客真实 IP，避免注册、登录、验证码、应援等限流被所有用户共享，也保证独立访客统计准确；非回环来源不会信任该请求头
- `COOKIE_SECURE=1`：Session Cookie 和清除 Cookie 都会带上 `Secure`，只允许通过 HTTPS 传输

```text
TRUST_PROXY=1
COOKIE_SECURE=1
```

Nginx 必须使用 `proxy_set_header X-Real-IP $remote_addr;` 覆盖该请求头**只能在 HTTPS 已经可用后启用 `COOKIE_SECURE=1`，否则登录会失效**

### 0.2 当前项目只能运行一个 Node 实例

项目使用 JSON 文件和进程内锁保存数据，`withLock()` 不能跨进程工作

因此：

- 不要使用 PM2 cluster；
- 不要启动两个 `server.mjs`；
- 不要运行多个 Docker 副本共享同一个 `UsrContent/`；
- 更新时先停服务、备份、再启动

### 0.3 163 个人邮箱的限制

个人 `@163.com` 邮箱可以用于发送验证码，但有明显限制：

- 必须使用“客户端授权密码”，不是邮箱登录密码；
- 发件人必须是这个 163 地址；
- 不能用自己的域名作为 `SMTP_FROM`；
- 个人 163 的 SPF / DKIM / DMARC 由 163 控制，你无法修改；
- 邮件可能进入垃圾箱，注册量增大后建议迁移到自有域名 + 专业邮件服务

如果后续使用 163 企业邮箱 + 自有域名，才能按 163 企业邮箱控制台给出的记录配置 SPF / DKIM / DMARC

---

## 1. 前置准备

### 1.1 服务器

推荐：

- Ubuntu 22.04 / 24.04 LTS；
- 2 核 CPU；
- 2GB 以上内存；
- 至少 20GB 可用磁盘（`res/` 约 1.6GB，另需用户上传和备份空间）；
- 中国内地服务器需确认域名 ICP 备案，否则 80/443 可能被拦截；
- 如果服务器在海外，先测试到 `smtp.163.com:465` 的连通性

### 1.2 域名 DNS

在 DNS 服务商添加：

```text
A     fanairi.top              SERVER_IP
A     www.fanairi.top          SERVER_IP
A     admin.fanairi.top        SERVER_IP
```

如果使用 IPv6，再添加对应的 AAAA 记录

确认解析：

```bash
dig +short fanairi.top
dig +short admin.fanairi.top
```

### 1.3 163 邮箱

登录 163 邮箱网页版：

1. 设置 → POP3 / SMTP / IMAP；
2. 开启 SMTP 服务；
3. 生成“客户端授权密码”；
4. 记录授权码，填入后面的 `SMTP_PASS`

163 参数：

```text
SMTP_HOST=smtp.163.com
SMTP_PORT=465
SMTP_SECURE=1
SMTP_USER=你的完整163邮箱
SMTP_PASS=客户端授权密码
```

---

## 2. 本地准备与验收

### 2.1 确认代码状态

```bash
cd /Users/01ersan23/FanAiri
git status --short
npm run check
```

如果工作区有未提交修改，先确认是否需要提交

### 2.2 备份本地用户数据

`UsrContent/` 包含账号、会话、聊天、公告、爱莉记录等数据：

```bash
tar -czf ~/fanairi-UsrContent-$(date +%F).tar.gz \
  -C /Users/01ersan23/FanAiri UsrContent
```

`res/` 体积较大，使用另一个磁盘或 rsync 备份，不建议每次都压缩成 tar

### 2.3 先本地测试 163 SMTP

不要把授权码写进 Git 或提交 `.env`可以临时在当前终端执行：

```bash
export SMTP_HOST=smtp.163.com
export SMTP_PORT=465
export SMTP_SECURE=1
export SMTP_USER=你的163邮箱@163.com
export SMTP_PASS='你的163客户端授权密码'
export SMTP_FROM='FanAiri <你的163邮箱@163.com>'
export SMTP_HELO=fanairi.top
export EMAIL_CODE_SECRET="$(openssl rand -hex 32)"
unset EMAIL_DEV_MODE

npm start
```

打开注册页，使用另一个真实邮箱测试：

1. 获取验证码；
2. 确认收到邮件；
3. 检查垃圾箱；
4. 完成注册；
5. 测试找回密码和修改邮箱

### 2.4 决定要迁移哪些数据

首次上线建议：

- 迁移 `UsrContent/Users/`：保留账号；
- 迁移 `UsrContent/announcements/`：保留公告；
- 迁移 `chat.json`、`chibi.json`、`support.json` 等：保留站点数据；
- 删除 `sessions.json`：让所有旧会话失效，强制重新登录；
- 删除 `email-codes.json`：清除测试验证码；
- 如果 `metrics.json` 里包含本地测试统计，可选择重置

---

## 3. 部署前的代码安全加固

这一节的两项配置已经在当前代码中实现部署时只需要正确设置环境变量，并确认 Nginx 会覆盖客户端伪造的请求头

### 3.1 TRUST_PROXY（已实现）

`lib/http.mjs` 的 `getClientIp()` 现在会：

- 默认只读取 `req.socket.remoteAddress`；
- 当 `TRUST_PROXY=1` 且直连来源是本机回环地址时，读取 `X-Real-IP`；
- 使用 `node:net` 的 `isIP()` 校验，非法值回退到直连地址

实现逻辑如下：

```js
import net from 'node:net';

function isLoopback(address) {
  if (!address) return false;
  const normalized = address.replace(/^::ffff:/, '');
  return normalized === '127.0.0.1' || normalized === '::1';
}

export function getClientIp(req) {
  const remote = req.socket?.remoteAddress || 'unknown';

  if (process.env.TRUST_PROXY !== '1') return remote;
  if (!isLoopback(remote)) return remote;

  const realIp = String(req.headers['x-real-ip'] || '').trim();
  if (net.isIP(realIp)) return realIp;

  return remote;
}
```

Nginx 必须覆盖 `X-Real-IP`，不要直接信任客户端传来的 `X-Forwarded-For`：

```nginx
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $remote_addr;
```

如果 Nginx 和 Node 不在同一台机器，需要把 `isLoopback` 改成你实际的私网代理地址，并确保只有 Nginx 能访问 Node

### 3.2 COOKIE_SECURE（已实现）

`setCookie()` 的默认 `secure` 值已经改为读取环境变量，`clearCookie()` 也会同步带上 `Secure`：

```js
export function setCookie(res, name, value, options = {}) {
  const {
    maxAge,
    httpOnly = true,
    sameSite = 'Lax',
    path = '/',
    secure = process.env.COOKIE_SECURE === '1',
  } = options;

  // 原有逻辑不变
}
```

同时给 `clearCookie()` 增加 `Secure`：

```js
export function clearCookie(res, name, path = '/') {
  const secure = process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
  appendSetCookie(
    res,
    `${name}=; Path=${path}; Max-Age=0; HttpOnly; SameSite=Lax${secure}`,
  );
}
```

生产环境：

```text
COOKIE_SECURE=1
```

只能在 HTTPS 已经可用后开启，否则登录会失效

### 3.3 后台入口链接（已实现）

`assets/js/auth.js` 会根据当前域名自动选择后台入口：

- `fanairi.top` / `www.fanairi.top` → `https://admin.fanairi.top/`；
- 本地开发或其他域名 → 同源 `/admin/`

后台页面里的“返回主站”也会在 `*.fanairi.top` 下自动指向 `https://fanairi.top/`，避免在后台域名下回到后台自身

如果后台入口固定在 `admin.fanairi.top/admin/`，建议把后台根路径 `/` 重定向到 `/admin/`

### 3.4 确认上传限制

当前 Node 上传请求体最大为：

- 作品上传：`12 * 1024 * 1024`
- 公告图片：`12 * 1024 * 1024`
- 其他 JSON：更小

Nginx 的 `client_max_body_size` 必须至少为 16MB，后文配置会设置

---

## 4. 服务器初始化

以下命令以 Ubuntu 24.04 为例，使用 `SERVER_IP` 代表服务器公网 IP

### 4.1 更新系统并安装软件

```bash
sudo apt update
sudo apt upgrade -y
sudo apt install -y git curl rsync nginx certbot python3-certbot-nginx ufw fail2ban
```

安装 Node.js 22：

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

### 4.2 创建运行用户

```bash
sudo adduser --disabled-password --gecos "" fanairi
```

### 4.3 防火墙

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status
```

不要开放 3000 端口

### 4.4 SSH 安全

建议：

- 使用 SSH 密钥登录；
- 禁用 root 密码登录；
- 禁用密码认证（确认密钥可用后再改）；
- 安装 fail2ban

修改 `/etc/ssh/sshd_config`：

```text
PasswordAuthentication no
PermitRootLogin no
```

检查后重启：

```bash
sudo sshd -t
sudo systemctl restart ssh
```

不要在未确认密钥登录可用前直接关闭密码登录，避免把自己锁在服务器外

---

## 5. 部署代码、素材和用户数据

### 5.1 克隆代码

```bash
sudo mkdir -p /opt/fanairi
sudo chown fanairi:fanairi /opt/fanairi
sudo -u fanairi git clone https://github.com/ERSAN-exe/FanAiri.git /opt/fanairi
```

如果目录不是空的，先把旧部署移到备份目录，或使用 Git 的部署目录方案

### 5.2 安装依赖并检查语法

```bash
sudo -u fanairi bash -lc 'cd /opt/fanairi && npm install --omit=dev'
sudo -u fanairi bash -lc 'cd /opt/fanairi && npm run check'
```

项目本身没有前端构建依赖；缩略图生成需要 Python 3 + Pillow，或可用的 ImageMagick（`magick` / `convert`）：

```bash
python3 -m pip install Pillow
```

也可以安装 ImageMagick：

```bash
sudo apt install imagemagick
```

未安装可用图片处理工具时服务仍可运行，但列表会回退原图，并提示安装 Pillow 或 ImageMagick

### 5.3 同步 `res/`

`res/` 不在 Git 中，但包含卡面、歌曲、插画、视频、表情等素材，约 1.6GB

同步前先生成所有列表缩略图（卡面、活动、插画、帖子图片，WebP 会写入各自的 `.thumbs/`）：

```bash
cd /Users/01ersan23/FanAiri
npm run thumbs
```

也可以在部署后由服务端在首次读取时自动生成；预生成能避免首次打开页面变慢

然后在**本地**同步整个 `res/`；`.thumbs` 是隐藏目录，rsync 会一并上传：

```bash
rsync -av --partial --info=progress2 \
  /Users/01ersan23/FanAiri/res/ \
  fanairi@SERVER_IP:/opt/fanairi/res/
```

如果目录不存在：

```bash
sudo mkdir -p /opt/fanairi/res
sudo chown fanairi:fanairi /opt/fanairi/res
```

大文件迁移建议放在 `tmux` 或 `screen` 中执行，避免 SSH 断开导致中断

### 5.4 同步 `UsrContent/`

首次迁移本地数据时，在**本地**执行：

```bash
rsync -av --partial --info=progress2 \
  /Users/01ersan23/FanAiri/UsrContent/ \
  fanairi@SERVER_IP:/opt/fanairi/UsrContent/
```

如果你不想迁移本地测试数据，可以跳过这一步，让服务启动时自动创建空目录和默认文件

**不要对 `UsrContent/` 使用 `--delete`**，除非你明确要丢弃服务器上的用户数据

### 5.5 清理会话和临时验证码

切换域名、正式上线时建议清空旧会话：

```bash
sudo rm -f /opt/fanairi/UsrContent/sessions.json
sudo rm -f /opt/fanairi/UsrContent/email-codes.json
```

服务启动时会自动创建新文件

### 5.6 权限

```bash
sudo chown -R fanairi:fanairi /opt/fanairi
sudo chmod 755 /opt/fanairi
sudo chmod 755 /opt/fanairi/res
sudo chmod 700 /opt/fanairi/UsrContent
```

`UsrContent/` 包含用户数据和会话，目录权限应为 `700`

### 5.7 确认磁盘空间

```bash
df -h /
du -sh /opt/fanairi/res /opt/fanairi/UsrContent
```

预留至少 10GB 以上空间给上传内容、日志和备份

---

## 6. 生产环境变量

创建：

```bash
sudo install -m 600 /dev/null /etc/fanairi.env
sudo nano /etc/fanairi.env
```

内容示例：

```bash
HOST=127.0.0.1
PORT=3000
NODE_ENV=production
TZ=Asia/Shanghai

# 反向代理和 HTTPS 相关（第 3 节的两项配置已内置）
TRUST_PROXY=1
COOKIE_SECURE=1

# 审核结果邮件中的作品链接主站地址；不填时自动从请求域名推断
PUBLIC_SITE_URL=https://fanairi.top

# 163 SMTP
SMTP_HOST=smtp.163.com
SMTP_PORT=465
SMTP_SECURE=1
SMTP_USER=你的163邮箱@163.com
SMTP_PASS=你的163客户端授权密码
SMTP_FROM="FanAiri <你的163邮箱@163.com>"
SMTP_HELO=fanairi.top

# 验证码哈希密钥
EMAIL_CODE_SECRET=替换成随机长字符串
```

生成随机密钥：

```bash
openssl rand -hex 32
```

**不要写：**

```text
EMAIL_DEV_MODE=1
```

正式环境会自动忽略 `EMAIL_DEV_MODE=1`，但建议仍然从环境文件中移除，避免在其他启动方式下误用开发模式

设置权限：

```bash
sudo chmod 600 /etc/fanairi.env
```

### 6.1 163 配置说明

- `SMTP_HOST=smtp.163.com`
- `SMTP_PORT=465`
- `SMTP_SECURE=1`
- `SMTP_USER` 必须是完整 163 地址
- `SMTP_PASS` 必须是客户端授权密码
- `SMTP_FROM` 必须与 163 账号一致
- 不建议使用中文显示名；如遇发件人解析异常，改成纯邮箱地址
- `SMTP_HELO` 建议使用服务器 FQDN，例如 `fanairi.top`
- `EMAIL_CODE_SECRET` 与 SMTP 密码不同，使用独立随机值

端口规则：

- `465`：默认隐式 TLS（`SMTP_SECURE=1`）；
- `587`：默认 STARTTLS，即使误写了 `SMTP_SECURE=1` 也会按 STARTTLS 连接；
- 如果 587 服务商确实使用隐式 TLS，设置 `SMTP_TLS_MODE=ssl`；
- 如果使用 25 / 自定义端口，可用 `SMTP_TLS_MODE=starttls` 或 `SMTP_TLS_MODE=ssl` 强制模式

排查邮件发送失败：

```bash
# 查看实际 SMTP 错误（不会输出密码）
sudo systemctl edit fanairi
# 临时加入：Environment=SMTP_DEBUG=1
sudo systemctl daemon-reload
sudo systemctl restart fanairi
sudo journalctl -u fanairi -n 100 --no-pager
```

也可以先确认服务器能否连通 SMTP 端口：

```bash
timeout 10 openssl s_client -connect smtp.163.com:465 -servername smtp.163.com </dev/null
```

如果连接超时，通常是服务器或云厂商拦截了出站 SMTP 端口；需要放行 465/587，或改用服务商允许的邮件 API / SMTP 中继`NODE_ENV=production` 时 `EMAIL_DEV_MODE=1` 会被忽略，避免生产环境误以为已发送邮件

### 6.2 关于 163 个人邮箱的 DNS

如果你使用的是 `xxx@163.com`：

- 不要为 `163.com` 添加 SPF/DKIM/DMARC 记录，你没有该域名的 DNS 控制权；
- 163 会以自己的域名和签名发送；
- 邮件是否进垃圾箱由 163 信誉、收件方策略和内容决定；
- 免费邮箱有发送量限制，不适合大规模注册邮件

如果使用 163 企业邮箱 + 自有域名，请在 163 企业邮箱控制台获取并配置：

```text
SPF   TXT
DKIM  TXT / CNAME
DMARC TXT
```

不要凭猜测填写 SPF include，必须使用服务商提供的值

---

## 7. systemd 服务

创建：

```bash
sudo nano /etc/systemd/system/fanairi.service
```

内容：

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
ReadWritePaths=/opt/fanairi/UsrContent

ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

说明：

- `ReadWritePaths` 只允许写 `UsrContent/`，代码和 `res/` 保持只读
- 不要使用 root 运行 Node
- 不要开启多个实例
- `EnvironmentFile` 只在 systemd 启动时读取；直接修改文件后必须重启服务

启动：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now fanairi
sudo systemctl status fanairi
```

健康检查：

```bash
curl -fsS http://127.0.0.1:3000/api/health
```

确认 3000 端口只监听本机：

```bash
ss -lntp | grep 3000
```

应看到：

```text
127.0.0.1:3000
```

---

## 8. Nginx：主站与后台域名分离

目标：

- `fanairi.top` / `www.fanairi.top`：只暴露主站；
- 主站不提供 `/admin/`，也不暴露 `/api/admin/`；
- `admin.fanairi.top`：只提供后台页面、后台静态资源和后台 API；
- 主站“控制后台”按钮跳转到 `https://admin.fanairi.top/`；
- 后台使用独立的登录会话，不复用主站 Session Cookie

### 8.1 主站 Nginx 配置

创建 `/etc/nginx/sites-available/fanairi`：

```nginx
server {
    listen 80;
    server_name fanairi.top www.fanairi.top;

    return 301 https://fanairi.top$request_uri;
}

server {
    listen 443 ssl http2;
    server_name fanairi.top www.fanairi.top;

    ssl_certificate     /etc/letsencrypt/live/fanairi.top/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/fanairi.top/privkey.pem;

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    client_max_body_size 16m;
    server_tokens off;

    # 后台页面不在主站提供
    location = /admin {
        return 404;
    }

    location ^~ /admin/ {
        return 404;
    }

    # 后台 API 不在主站暴露
    location ^~ /api/admin/ {
        return 404;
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

如果暂时不想修改前台的“控制后台”按钮，也可以把主站的 `/admin/` 由 `404` 改成 302：

```nginx
location = /admin {
    return 302 https://admin.fanairi.top/;
}

location ^~ /admin/ {
    return 302 https://admin.fanairi.top$request_uri;
}
```

这仍然不会在主站实际提供后台页面，但更推荐直接改成独立后台地址并从主站彻底返回 404

### 8.2 后台子域名 Nginx 配置

后台入口建议为：

```text
https://admin.fanairi.top/
```

根路径重定向到 `/admin/`，实际后台页面由 Node 的 `/admin/` 路由提供

创建 `/etc/nginx/sites-available/fanairi-admin`：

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

    # 后台根路径进入后台
    location = / {
        return 302 /admin/;
    }

    # 后台页面、CSS、JS
    location ^~ /admin/ {
        proxy_pass http://127.0.0.1:3000;

        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }

    # 后台页面引用的公共图标等资源
    location ^~ /assets/ {
        proxy_pass http://127.0.0.1:3000;

        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 登录、后台 API、公告列表等
    location ^~ /api/ {
        proxy_pass http://127.0.0.1:3000;

        proxy_http_version 1.1;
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

    # 后台域名不提供主站其他路径
    location / {
        return 404;
    }
}
```

这样：

- `https://fanairi.top/admin/` → 404，主站不提供后台；
- `https://fanairi.top/api/admin/*` → 404；
- `https://admin.fanairi.top/` → 302 到 `/admin/`；
- `https://admin.fanairi.top/admin/` → 后台页面；
- 后台调用的 `/api/admin/*`、`/api/auth/*`、`/api/announcements` 在后台域名可用；
- 主站和后台仍由同一个 Node 进程提供，但公网入口完全隔离

### 8.3 后台登录会话说明

主站与「世界」小屋使用同一套登录状态：

- 登录时除 host-only 的 `fa_session` 外，还会写入 `Domain=.fanairi.top` 的 `fa_site_session`；
- `fanairi.top`、`www.fanairi.top` 与 `chibi.fanairi.top` 会共享 `fa_site_session`，因此主站登录后世界小屋也会保持登录；
- 后台域名 `admin.fanairi.top` 不读取共享 Cookie，仍只使用自己的 host-only `fa_session`，后台需要在后台域名单独登录一次；
- 共享 Cookie 的域名可以通过 `SHARED_COOKIE_DOMAIN` 调整，默认为 `.fanairi.top`

后台 Session 仍与主站隔离，避免主站共享会话直接获得后台权限

### 8.4 可选：限制后台来源 IP

如果管理员有固定公网 IP，可以给后台 server 增加：

```nginx
allow 203.0.113.10;
allow 10.0.0.0/8;
deny all;
```

放在 `server { ... }` 内没有固定 IP 时，可以改用 Cloudflare Access、VPN 或仅保留后台自身登录

### 8.5 启用站点

```bash
sudo ln -s /etc/nginx/sites-available/fanairi /etc/nginx/sites-enabled/fanairi
sudo ln -s /etc/nginx/sites-available/fanairi-admin /etc/nginx/sites-enabled/fanairi-admin
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

---

## 9. HTTPS 证书配置

使用 Let's Encrypt + Certbot先确保 DNS 已经指向服务器，且 80/443 已放行

### 9.1 首次申请证书

```bash
sudo certbot --nginx \
  -d fanairi.top \
  -d www.fanairi.top \
  -d admin.fanairi.top
```

Certbot 会：

- 自动完成 HTTP-01 验证；
- 为三个域名签发一张证书；
- 尝试修改 Nginx 配置启用 443

本指南前面的 Nginx 配置已经写死了证书路径：

```text
/etc/letsencrypt/live/fanairi.top/fullchain.pem
/etc/letsencrypt/live/fanairi.top/privkey.pem
```

如果 Certbot 使用其他目录名称，请改成实际路径

### 9.2 检查证书

```bash
sudo certbot certificates
sudo nginx -t
sudo systemctl reload nginx
```

浏览器打开：

```text
https://fanairi.top
https://admin.fanairi.top/admin/
```

确认没有证书警告

### 9.3 自动续期

```bash
sudo systemctl status certbot.timer
sudo certbot renew --dry-run
```

Certbot 通常会安装 `certbot.timer` 自动续期若没有：

```bash
sudo systemctl enable --now certbot.timer
```

### 9.4 HSTS

确认 HTTPS 稳定后，再启用 HSTS：

```nginx
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

建议先使用较短时间测试，再改为一年启用 HSTS 后，浏览器会强制使用 HTTPS，回退到 HTTP 会比较麻烦

### 9.5 如果使用 Cloudflare

如果 DNS 使用 Cloudflare 代理：

- 首次申请证书时可以先把记录设为 DNS only；
- 证书申请成功后再开启代理；
- SSL/TLS 模式必须使用 Full (strict)，不要使用 Flexible；
- 需要正确配置真实客户端 IP，否则 Nginx 看到的会是 Cloudflare IP；
- 可以使用 `set_real_ip_from` + `real_ip_header CF-Connecting-IP`，并只信任 Cloudflare 官方 IP 段；
- 或者直接使用 Cloudflare Origin Certificate，并在 Nginx 配置对应证书路径

如果不想处理这些复杂度，建议先使用普通 DNS + Let's Encrypt

---

## 10. 163 SMTP 上线验证

### 10.1 从服务器检查连通性

```bash
nc -vz smtp.163.com 465
```

或：

```bash
timeout 10 openssl s_client \
  -connect smtp.163.com:465 \
  -servername smtp.163.com \
  -quiet </dev/null
```

如果无法连接：

- 检查云服务器安全组出站规则；
- 检查 UFW 出站规则；
- 确认服务器没有禁用 465；
- 海外服务器访问 163 可能不稳定，必要时换国内服务器；
- 163 可能对云服务器 IP 有风控

### 10.2 检查服务日志

```bash
sudo journalctl -u fanairi -n 100 --no-pager
```

### 10.3 通过实际注册流程测试

1. 打开 `https://fanairi.top`；
2. 注册一个测试账号；
3. 填写一个真实收件邮箱；
4. 获取验证码；
5. 检查收件箱和垃圾箱；
6. 完成注册；
7. 测试找回密码；
8. 测试修改邮箱；
9. 检查 163 是否返回 `535`、`550`、`421` 等错误

### 10.4 常见 163 错误

| 错误 | 常见原因 |
|---|---|
| `535 Authentication failed` | 用了登录密码而不是授权码；SMTP_USER 不是完整邮箱；SMTP 服务未开启 |
| `550` / `553` | 发件人地址不被允许；SMTP_FROM 与 163 账号不一致 |
| `421` | 发送过于频繁或被临时限制 |
| `ETIMEDOUT` | 服务器出站 465 被阻断，或 163 网络不可达 |
| 邮件进垃圾箱 | 163 个人邮箱信誉、内容、收件方策略；无法通过自有 DNS 修复 |

### 10.5 163 个人邮箱的 DNS 说明

对于 `xxx@163.com`：

- 不要尝试给 `163.com` 配 SPF/DKIM/DMARC；
- 这些记录由 163 管理；
- 你只能通过 163 后台和发送行为改善送达率；
- 如果注册邮件是业务关键，建议迁移到自有域名 + 专业邮件服务

---

## 11. 上线验收

### 11.1 基础访问

```bash
curl -I https://fanairi.top
curl -I https://www.fanairi.top
curl -fsS https://fanairi.top/api/health
```

### 11.2 确认主站没有后台

```bash
curl -I https://fanairi.top/admin/
curl -I https://fanairi.top/api/admin/stats
```

预期：

```text
HTTP/2 404
```

### 11.3 确认后台子域名正常

```bash
curl -I https://admin.fanairi.top/
curl -I https://admin.fanairi.top/admin/
```

预期：

- 根路径 302 到 `/admin/`；
- `/admin/` 返回 200；
- 未登录访问 `/api/admin/stats` 返回 401/403

### 11.4 浏览器功能检查

- 主站首页、小知识、卡面、音乐、插画、聊天室、公告、活动、漫画、爱莉小屋、友情链接均可访问；
- 登录后 Session Cookie 含 `HttpOnly`、`Secure`、`SameSite=Lax`；
- 头像、插画、公告图片、音乐、视频正常；
- 聊天室在线头像和消息正常刷新；
- 帖子标题必填、正文可空；点击帖子卡片可打开详情弹窗；帖子 / 插画分享链接可自动打开对应详情；
- 头像菜单“消息通知”可显示作品审核状态、他人评论与点赞；
- 插画 / 公告 / 聊天室 / 帖子新内容可在顶部导航显示小圆点，进入板块后消失；
- 后台子域名可独立登录；
- 后台用户管理、图片审核、插画管理、帖子管理、聊天管理、公告发布、AI 审核正常；
- 主站右上角“控制后台”不会跳到主站 `/admin/`

### 11.5 上传检查

上传接近 8MB 的插画或公告图片，确认：

- Nginx 不返回 413；
- Node 不返回 413；
- 文件写入 `UsrContent/`；
- 前台图片正常显示

### 11.6 服务器重启检查

```bash
sudo reboot
```

重启后：

```bash
sudo systemctl status fanairi
curl -fsS http://127.0.0.1:3000/api/health
```

确认服务自动启动，Nginx 和证书也正常

---

## 12. 安全加固与日常运维

### 12.1 文件和权限

- `/etc/fanairi.env`：`600`，只允许 root 读取；
- `/opt/fanairi/UsrContent`：`700`，运行用户 `fanairi` 可读写；
- `/opt/fanairi/res`：只读即可；
- 不要把 `UsrContent` 放进 Nginx 的静态根目录；
- 不要将 `.env`、SMTP 授权码、`UsrContent` 提交到 Git

检查：

```bash
sudo ls -ld /opt/fanairi/UsrContent /etc/fanairi.env
sudo ss -lntp | grep 3000
sudo ufw status
```

### 12.2 备份

`UsrContent/` 是关键数据，必须定期备份

每日备份示例：

```bash
sudo mkdir -p /var/backups/fanairi
sudo tar -czf /var/backups/fanairi/UsrContent-$(date +%F-%H%M).tar.gz \
  -C /opt/fanairi UsrContent
```

建议：

- 备份保留 7–30 天；
- 备份文件加密；
- 至少保留一份异地备份；
- 定期在测试机恢复一次，确认备份可用；
- 备份 `res/` 可选，但它是站点核心素材，建议另存一份

### 12.3 日志

后台「运行日志」页面会读取 `UsrContent/runtime.log`，同时可以查看 journald 中的完整 stdout：

```bash
sudo journalctl -u fanairi -f
sudo journalctl -u fanairi --since "1 hour ago"
```

`runtime.log` 由程序自动创建并持续追加，服务端不会自动压缩或截断；后台运行日志页显示本次服务启动后的全部日志，并可导出此次日志；`runtime.log` 不需要纳入备份，删除后下次启动会自动重建

Nginx：

```bash
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log
```

不要把 SMTP 授权码打印进日志

### 12.4 fail2ban

可选但推荐：

```bash
sudo systemctl enable --now fail2ban
sudo fail2ban-client status
```

如果要对 Nginx 登录失败做封禁，需要为 `/var/log/nginx` 配置对应 jail；后台自身已有登录限流，二者可配合使用

### 12.5 Nginx 和系统安全

- 只开放 22、80、443；
- Node 3000 不暴露公网；
- 使用 SSH 密钥；
- 关闭 root 远程登录；
- 保持 Nginx、OpenSSL、Node 更新；
- 设置 `server_tokens off`；
- HTTPS 稳定后启用 HSTS；
- 后台子域名可增加 IP 白名单、VPN 或 Cloudflare Access

### 12.6 更新流程

更新前先备份数据：

```bash
sudo systemctl stop fanairi
sudo tar -czf /var/backups/fanairi/UsrContent-before-update-$(date +%F-%H%M).tar.gz \
  -C /opt/fanairi UsrContent
sudo -u fanairi git -C /opt/fanairi pull --ff-only
sudo -u fanairi bash -lc 'cd /opt/fanairi && npm install --omit=dev && npm run check'
sudo systemctl start fanairi
curl -fsS http://127.0.0.1:3000/api/health
```

如果更新涉及 `res/`，在低峰期同步并检查图片、音乐、视频

### 12.7 证书更新

```bash
sudo certbot renew --dry-run
sudo systemctl status certbot.timer
```

不要删除 `/etc/letsencrypt/`，否则证书和续期配置会丢失

### 12.8 不要做的事

- 不要 PM2 cluster；
- 不要多个 Node 实例；
- 不要在公网暴露 3000；
- 不要在正式环境保留 `EMAIL_DEV_MODE=1`；
- 不要把后台重新挂回主站 `/admin`；
- 不要给 `UsrContent/` 执行 `rsync --delete`；
- 不要将 `SMTP_PASS`、`EMAIL_CODE_SECRET` 写入仓库

---

## 13. 常见故障排查

### 13.1 主站 502

检查：

```bash
sudo systemctl status fanairi
sudo journalctl -u fanairi -n 100 --no-pager
curl -fsS http://127.0.0.1:3000/api/health
```

常见原因：

- Node 没启动；
- `HOST` 不是 `127.0.0.1` 或端口不一致；
- `UsrContent` 权限错误；
- systemd `ReadWritePaths` 没包含实际写入目录

### 13.2 主站 `/admin/` 返回 404

这是预期行为后台应访问：

```text
https://admin.fanairi.top/
```

### 13.3 后台子域名 404

检查 Nginx：

```bash
sudo nginx -t
sudo systemctl status nginx
```

确认：

- DNS 的 `admin.fanairi.top` 指向本服务器；
- Nginx 有 `server_name admin.fanairi.top`；
- `/admin/`、`/assets/`、`/api/` 的 location 都存在；
- 证书包含 `admin.fanairi.top`：

```bash
sudo certbot certificates
```

### 13.4 后台登录后马上失效

- 确认访问的是 `https://admin.fanairi.top`，不是 HTTP；
- 确认 `COOKIE_SECURE=1` 且 HTTPS 正常；
- 确认 `TRUST_PROXY=1` 且 Nginx 正确传递 `X-Real-IP`；
- 查看浏览器 Cookie 的 Domain/Path；
- 主站和后台是不同主机名，宿主 Cookie 不共享，后台需要单独登录

### 13.5 163 邮件发送失败

先看：

```bash
sudo journalctl -u fanairi -n 100 --no-pager
nc -vz smtp.163.com 465
```

再核对：

- `SMTP_USER` 完整邮箱；
- `SMTP_PASS` 是授权码；
- `SMTP_FROM` 与账号一致；
- `SMTP_SECURE=1`；
- `SMTP_PORT=465`；
- 服务器出站 465 放行；
- 163 后台已开启 SMTP

### 13.6 Nginx 413

确认主站和后台两个 server 都有：

```nginx
client_max_body_size 16m;
```

并重新加载：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

### 13.7 上传成功但图片不显示

- 检查 `UsrContent/` 权限；
- 检查 Nginx 没有拦截 `/user-avatar/`、`/user-art/`、`/announcement-img/`、`/post-image/`；
- 检查图片文件实际存在；
- 检查 CSP 控制台错误；
- 检查存储磁盘是否已满

### 13.8 所有用户被一起限流

说明 `getClientIp()` 仍拿到 Nginx 地址

检查：

- `TRUST_PROXY=1` 是否设置；
- Nginx 是否覆盖 `X-Real-IP`；
- Node 是否重启加载新环境；
- `getClientIp()` 是否真的读取了 `x-real-ip`

---

## 14. 回滚

如果更新后出现问题：

```bash
sudo systemctl stop fanairi
cd /opt/fanairi
sudo -u fanairi git log --oneline -5
sudo -u fanairi git checkout <上一个稳定提交>
sudo systemctl start fanairi
```

如果数据也出现问题：

```bash
sudo systemctl stop fanairi
sudo tar -xzf /var/backups/fanairi/UsrContent-<时间>.tar.gz -C /opt/fanairi
sudo chown -R fanairi:fanairi /opt/fanairi/UsrContent
sudo systemctl start fanairi
```

恢复后检查：

```bash
curl -fsS http://127.0.0.1:3000/api/health
sudo journalctl -u fanairi -n 50 --no-pager
```

---

## 15. 最终上线清单

### 服务器

- [ ] Ubuntu 已更新
- [ ] Node.js 22 已安装
- [ ] `fanairi` 用户已创建
- [ ] 3000 仅监听 `127.0.0.1`
- [ ] UFW 只开放 22/80/443
- [ ] SSH 密钥登录可用
- [ ] fail2ban 已启用（可选）

### 代码与数据

- [ ] `git clone` 完成
- [ ] `npm run check` 通过
- [ ] `res/` 已 rsync
- [ ] `UsrContent/` 已迁移
- [ ] `sessions.json` 已清理
- [ ] `email-codes.json` 已清理
- [ ] `UsrContent` 权限为 700
- [ ] 磁盘空间充足

### 环境变量

- [ ] `/etc/fanairi.env` 权限 600
- [ ] `HOST=127.0.0.1`
- [ ] `PORT=3000`
- [ ] `TRUST_PROXY=1`
- [ ] `COOKIE_SECURE=1`
- [ ] `SMTP_HOST=smtp.163.com`
- [ ] `SMTP_PORT=465`
- [ ] `SMTP_SECURE=1`
- [ ] `SMTP_USER` 完整 163 地址
- [ ] `SMTP_PASS` 为授权码
- [ ] `SMTP_FROM` 与 163 地址一致
- [ ] `EMAIL_CODE_SECRET` 为随机值
- [ ] 没有 `EMAIL_DEV_MODE=1`

### 域名与 HTTPS

- [ ] `fanairi.top` A/AAAA 记录正确
- [ ] `www.fanairi.top` 记录正确
- [ ] `admin.fanairi.top` 记录正确
- [ ] 证书包含三个域名
- [ ] HTTP 自动跳转 HTTPS
- [ ] Certbot 自动续期正常
- [ ] HSTS 在确认 HTTPS 后启用

### 后台隔离

- [ ] 主站 `/admin/` 返回 404
- [ ] 主站 `/api/admin/` 返回 404
- [ ] 后台只通过 `admin.fanairi.top` 访问
- [ ] 后台 CSS/JS 正常
- [ ] 后台登录正常
- [ ] 主站“控制后台”按钮指向后台域名
- [ ] 后台“返回主站”指向 `https://fanairi.top/`
- [ ] 后台不共享主站 Cookie（默认隔离）

### 功能

- [ ] 首页正常
- [ ] 注册验证码正常
- [ ] 找回密码正常
- [ ] 修改邮箱正常
- [ ] 头像上传正常
- [ ] 插画上传正常
- [ ] 公告 Markdown 和图片正常
- [ ] 聊天正常
- [ ] 后台审核正常
- [ ] 手机端正常

### 运维

- [ ] 每日备份 `UsrContent`
- [ ] 备份恢复演练完成
- [ ] 日志可查看
- [ ] 服务重启后自动恢复
- [ ] 没有多实例运行
- [ ] SMTP 授权码已安全保存
