#!/bin/bash
# ============================================================
# TransPhotos 宝塔 LNMP 环境自动部署一键脚本
# 前提：安装宝塔面板 Ubuntu24.04/LNMP，并已安装 Node.js（推荐 v20+ / v22）
#       宝塔 → 软件商店 → Node项目 或 Node版本管理器 安装
#
# 用法（在 decompress 解压后的项目目录内执行）：
#   bash bt_deploy.sh
# ============================================================
set -e
cd "$(dirname "$0")"
APP_DIR="$(pwd)"
echo "=================================================="
echo " TransPhotos 宝塔自动部署"
echo " 项目目录: $APP_DIR"
echo "=================================================="

# 1. 检查 Node.js
if ! command -v node &> /dev/null; then
    echo "❌ 未检测到 Node.js，请先在宝塔软件商店安装 Node.js(v20+)"
    exit 1
fi
echo "✅ Node.js: $(node -v)"

# 2. 确保依赖完整（已随包附带 node_modules，缺失时自动补齐）
if [ ! -d "node_modules" ] || [ ! -f "node_modules/dotenv/lib/main.js" ]; then
    echo "→ node_modules 缺失，设置国内镜像并安装..."
    npm config set registry https://registry.npmmirror.com
    npm install
fi
echo "✅ 依赖完整"

# 3. 确保前端已构建
if [ ! -f "dist/index.html" ]; then
    echo "→ dist 缺失，构建前端..."
    npm run build
fi
echo "✅ 前端构建产物就绪 (dist/)"

# 4. 确保目录权限（上传/数据目录可写）
chmod -R 775 data uploads logs 2>/dev/null || true
echo "✅ 数据/上传目录权限已设置"

# 5. 提示下一步
echo ""
echo "=================================================="
echo " 部署完成！接下来请："
echo ""
echo " ① 启动后端服务（二选一）："
echo "    A) 宝塔 → 网站 → Node项目 → 添加Node项目"
echo "       - 项目目录: $APP_DIR"
echo "       - 启动文件: server/index.js"
echo "       - 运行端口: 3002"
echo "       - Node版本: 你安装的版本 (勾选开机启动/进程守护)"
echo "    B) 命令行:  bash start.sh    (默认端口3002)"
echo "       (停止:     bash stop.sh)"
echo ""
echo " ② 配置反向代理："
echo "    宝塔 → 网站 → 添加站点(域名) → 反向代理 → 添加代理"
echo "    目标URL: http://127.0.0.1:3002"
echo ""
echo " ③ 申请 HTTPS："
echo "    站点设置 → SSL → Let's Encrypt → 申请证书 → 开启强制HTTPS"
echo ""
echo " ④ 浏览器访问你的域名即可看到和当前调试环境一模一样的网站"
echo "=================================================="