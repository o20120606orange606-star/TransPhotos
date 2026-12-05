# TransPhotos 宝塔面板部署指南

面向 **Ubuntu 24.04 / LNMP（宝塔面板 10.0）** 环境的一键部署说明。本压缩包即当前调试环境的完整迁移副本：**前端构建产物 + Node 后端 + 全部数据 + 上传文件 + 依赖**，解压即可运行，网站内容与沙箱调试环境完全一致。

---

## 一、环境要求

| 组件 | 要求 | 说明 |
|------|------|------|
| 系统 | Ubuntu 24.04 | 与本包开发环境一致 |
| 面板 | 宝塔面板 10.0 | 任意版本即可 |
| LNMP | Nginx + MySQL + PHP | 只需 Nginx；MySQL/PHP 非必需（本项目用 JSON/SQLite） |
| Node.js | v20+（推荐 v22） | 宝塔→软件商店→「Node版本管理器」安装 |

---

## 二、上传与解压

1. 在宝塔→文件 中，把压缩包 `transphotos_app.tar.gz` 上传到 `/www/wwwroot/`。
2. 解压，得到项目目录 `/www/wwwroot/transphotos_app/`。

```bash
cd /www/wwwroot
tar -zxf transphotos_app.tar.gz
```

---

## 三、运行后端（二选一）

### 方式 A：宝塔 Node 项目（推荐，自带开机自启 + 进程守护）

1. 宝塔 → 网站 → **Node项目** → **添加Node项目**。
2. 填写：
   - 项目名：`transphotos`
   - 项目目录：`/www/wwwroot/transphotos_app`
   - 启动方式：`server/index.js`
   - 运行端口：`3002`
   - Node版本：选你安装的版本（v20/v22）
   - 勾选：**开机启动**、**进程守护**
3. 保存后，宝塔会自动 `npm install` 并以 pm2/systemd 方式守护运行。

### 方式 B：命令行

```bash
cd /www/wwwroot/transphotos_app
bash start.sh        # 启动，默认端口 3002
bash stop.sh         # 停止
```

---

## 四、配置 Nginx 反向代理

1. 宝塔 → 网站 → **添加站点**，填写你的域名（如 `transphotos.cc.cd`）。
2. 站点设置 → **反向代理** → **添加代理**：
   - 代理名称：`transphotos`
   - 目标 URL：`http://127.0.0.1:3002`
3. 【重要】在站点设置 → 配置文件 里，找到 `location / {}`，加入大文件上传支持（尖括号里）：

```nginx
location / {
    proxy_pass http://127.0.0.1:3002;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;

    client_max_body_size 500m;      # <--- 允许 500MB 大文件上传（视频/大图需要）
    client_body_buffer_size 8m;
    proxy_send_timeout  900s;      # <--- 上传/处理超时调大
    proxy_read_timeout  900s;
}
```

> 完整参考配置见同目录 `nginx_site.conf.example`。

---

## 五、开启 HTTPS（可选但推荐）

1. 站点设置 → **SSL** → **Let's Encrypt** → **申请** 证书。
2. 开启 **强制 HTTPS**。
3. 站点即可通过 `https://你的域名` 访问，与你现在的调试环境完全一致。

---

## 六、部署自检

| 检查项 | 方法 | 期望 |
|--------|------|------|
| 后端进程 | `bash stop.sh` 后再 `bash start.sh` | 控制台输出「启动成功」 |
| 本地直连 | `curl -i http://127.0.0.1:3002/` | 返回 HTTP 200/403（有页面或被安全层拦截） |
| Nginx 反代 | 浏览器访问 `http://你的域名` | 显示登录/首页 |
| 上传 | 在网站上传一张照片 | 成功并显示水印 |
| 数据 | 登录已有账号 | 原有内容、用户、评论仍在 |

---

## 七、目录说明

```
transphotos_app/
├── server/           # Node.js 后端（Express），生产模式托管 dist + 接口 + 上传
│   ├── index.js      # 后端入口（固定 3002 端口）
│   ├── middleware/   # 认证、安全中间件
│   ├── routes/       # 路由
│   ├── services/     # 备份、邮件服务
│   └── utils/        # 验证码、邮箱、图片处理(水印)
├── src/              # 前端 React 源码（无需改动）
├── dist/             # 已构建的前端产物（后端自动托管）
├── data/             # 业务数据（JSON + SQLite），勿删
├── uploads/          # 用户上传文件（照片/头像/视频）
├── node_modules/     # 已装依赖（Ubuntu24.04/x64）
├── start.sh          # 一键启动
├── stop.sh           # 一键停止
└── bt_deploy.sh      # 宝塔部署检查脚本
```

---

## 八、故障排查

- **502 Bad Gateway**：后端没起来。`bash start.sh` 看日志；或宝塔 Node 项目未成功运行。
- **上传报错/超时**：确认第四步的 `client_max_body_size 500m` 和超时已加到站点配置；若仍报 413 表示 nginx 限制未放宽。
- **依赖报缺模块**：`npm install` 补齐（已映射国内镜像）。
- **ffmpeg/sharp 报错**：多为系统缺基础库，执行：
  ```bash
  apt-get update && apt-get install -y build-essential libglib2.0-0 libpng-dev
  npm rebuild sharp
  ```