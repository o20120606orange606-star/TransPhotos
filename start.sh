#!/bin/bash
# TransPhotos 一键启动脚本（宝塔 LNMP 环境）
# 用法: bash start.sh [端口]   默认端口 3002
# 说明: 本项目为 Node.js 后端(Express)，已内置托管前端构建产物(dist)
#       data/ 为数据目录，uploads/ 为上传目录，均相对本脚本所在目录

cd "$(dirname "$0")"
PORT="${1:-3002}"

mkdir -p logs

# 检查 node_modules 是否完整
if [ ! -d "node_modules" ] || [ ! -f "node_modules/dotenv/lib/main.js" ]; then
    echo "[启动] node_modules 缺失，正在安装依赖(走国内镜像)..."
    npm config set registry https://registry.npmmirror.com 2>/dev/null
    npm install 2>&1 | tail -5
fi

# 检查 dist 是否有构建产物
if [ ! -f "dist/index.html" ]; then
    echo "[启动] dist 缺少构建产物，执行 npm run build ..."
    npm run build 2>&1 | tail -5
fi

# 停止已在运行的实例（同端口）
if [ -f "logs/server.pid" ]; then
    PID=$(cat logs/server.pid 2>/dev/null)
    kill "$PID" 2>/dev/null
    sleep 1
fi

# 后台启动后端
echo "[启动] 正在启动后端，端口 ${PORT} ..."
PORT="$PORT" node --expose-gc server/index.js > logs/server.log 2>&1 &
echo $! > logs/server.pid

# 等待就绪
sleep 3
if kill -0 "$(cat logs/server.pid 2>/dev/null)" 2>/dev/null; then
    echo "✅ 启动成功! 服务运行在 http://127.0.0.1:${PORT}"
    echo "   日志: $(pwd)/logs/server.log"
    echo "   数据目录: $(pwd)/data"
    echo "   上传目录: $(pwd)/uploads"
    echo ""
    echo "   现在请在宝塔『网站』中添加反代站点，指向 http://127.0.0.1:${PORT}"
else
    echo "❌ 启动失败，日志如下："
    tail -20 logs/server.log
fi