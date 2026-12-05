#!/bin/bash
# TransPhotos 停止脚本
cd "$(dirname "$0")"
if [ -f "logs/server.pid" ]; then
    PID=$(cat logs/server.pid 2>/dev/null)
    kill "$PID" 2>/dev/null && echo "✅ 已停止 (PID: $PID)" || echo "进程已不存在"
    rm -f logs/server.pid
else
    echo "未找到运行记录，尝试按进程名停止..."
    pkill -f "server/index.js" 2>/dev/null && echo "✅ 已停止" || echo "无运行中的服务"
fi