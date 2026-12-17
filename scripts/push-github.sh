#!/usr/bin/env bash
# 基于「速博士」utun4 虚拟网卡直连通道同步并推送至 GitHub (a254118234/3d-ngx)
# 自动忽略任何历史残留的全局 http.proxy / https.proxy 代理配置，强制走 IPv4 虚拟网卡路由
set -euo pipefail

cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy
export NO_PROXY=""
export no_proxy=""

git config user.name "a254118234"
git config user.email "254118234@qq.com"
git config --unset-all http.proxy 2>/dev/null || true
git config --unset-all https.proxy 2>/dev/null || true
git config http.postBuffer 524288000
git config http.lowSpeedLimit 0
git config http.lowSpeedTime 999999

GIT_DIRECT=(git -c http.proxy= -c https.proxy=)

echo "[1/3] 正在通过速博士虚拟网卡拉取 GitHub 远端分支历史..."
"${GIT_DIRECT[@]}" fetch --ipv4 origin

DEF_BRANCH="main"
if git show-ref --verify --quiet refs/remotes/origin/main; then
  DEF_BRANCH="main"
elif git show-ref --verify --quiet refs/remotes/origin/master; then
  DEF_BRANCH="master"
fi

if git show-ref --verify --quiet "refs/remotes/origin/$DEF_BRANCH"; then
  git symbolic-ref HEAD "refs/heads/$DEF_BRANCH"
  git reset --mixed "origin/$DEF_BRANCH"
else
  git checkout -B "$DEF_BRANCH"
fi

echo "[2/3] 正在暂存并提交最新变更 (a254118234 <254118234@qq.com>)..."
git add -A
if ! git diff --cached --quiet; then
  git commit -m "feat(3d-ngx): 极简自适应大屏与AI巡检升级、DeepSeek流式思维链工作台、架构文档收敛与腾讯云本地联调配置"
else
  echo "  当前工作区与远端一致，无需重复生成提交。"
fi

echo "[3/3] 正在通过速博士 IPv4 通道推送至 origin/$DEF_BRANCH ..."
"${GIT_DIRECT[@]}" push --ipv4 -u origin "$DEF_BRANCH"
echo "✅ 已成功推送至 origin/$DEF_BRANCH"
