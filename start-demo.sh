#!/usr/bin/env bash
# 一键启动 8788 演示服务，并自动做启动检查。
# 用法：./start-demo.sh     或     bash start-demo.sh
# 按 Ctrl+C 停止服务。

set -euo pipefail

NODE="/c/Users/wrh/tools/node/node.exe"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$ROOT/server"
PORT="${DEMO_PORT:-8788}"
LOG="$SERVER_DIR/data-demo/server-${PORT}.log"

echo "== 1/5 检查 Node =="
if [ ! -x "$NODE" ]; then
  echo "找不到 Node 26：$NODE"
  exit 1
fi
"$NODE" --version

echo
echo "== 2/5 检查端口 $PORT =="
if netstat -ano 2>/dev/null | grep -q ":$PORT .*LISTENING"; then
  echo "端口 $PORT 已被占用。先执行：netstat -ano | grep :$PORT"
  echo "结束占用进程后再运行本脚本。"
  exit 1
fi
echo "端口空闲"

echo
echo "== 3/5 初始化演示数据 =="
cd "$SERVER_DIR"
"$NODE" --env-file-if-exists=.env test/tmp/seedDemo.js

echo
echo "== 4/5 启动演示服务 =="
mkdir -p "$(dirname "$LOG")"
DATA_DIR=data-demo UPLOADS_DIR=data-demo/uploads BACKUPS_DIR=data-demo/backups PORT="$PORT" \
  "$NODE" --env-file-if-exists=.env src/server.js > "$LOG" 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' INT TERM EXIT

READY=0
for _ in $(seq 1 30); do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "服务进程意外退出，最近日志："
    tail -n 30 "$LOG"
    exit 1
  fi
  BODY="$(curl -s --max-time 2 "http://127.0.0.1:$PORT/api/health" 2>/dev/null || true)"
  if printf '%s' "$BODY" | grep -q '"status":"up"'; then
    echo "健康检查通过：$BODY"
    READY=1
    break
  fi
  sleep 1
done

if [ "$READY" -ne 1 ]; then
  echo "等待服务就绪超时，最近日志："
  tail -n 30 "$LOG"
  exit 1
fi

echo
echo "== 5/5 演示账号 =="
grep -E 'console\.log\("(超级管理员|社团管理员|普通学生)' test/tmp/seedDemo.js || true
echo "说明：如果现有演示库是更早建的，密码可能与上面不同，请用上一轮实测确认过的那组。"

echo
echo "服务已就绪：http://localhost:$PORT"
echo "服务日志：$LOG （另开窗口执行 tail -f \"$LOG\" 查看）"
echo "小程序切到「演示数据」即可连接；按 Ctrl+C 停止服务。"
wait "$SERVER_PID"
