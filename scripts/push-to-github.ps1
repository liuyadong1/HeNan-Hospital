# 初始化本地仓库并推送到 GitHub
# 用法（在本目录右键「在 PowerSHell 中运行」或用命令）：
#   powershell -ExecutionPolicy Bypass -File .\scripts\push-to-github.ps1 -RepoUrl https://github.com/你的用户名/仓库名.git
#
# 前置条件：本机已安装 Git（https://git-scm.com/download/win 或随 GitHub Desktop 安装）

param(
  [Parameter(Mandatory = $true)][string]$RepoUrl,
  [string]$Branch = "main",
  [string]$Message = "feat: 河南省医院能源托管市场地图查询站 v1.0"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

Write-Host "== 1/6 检查 git ==" -ForegroundColor Cyan
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Write-Host "未检测到 git。" -ForegroundColor Red
  Write-Host "请先安装： winget install --id Git.Git -e    （或下载 GitHub Desktop）"
  exit 1
}
git --version

Write-Host "== 2/6 检查提交身份 ==" -ForegroundColor Cyan
$name = git config --global user.name
$email = git config --global user.email
if (-not $name) {
  $name = Read-Host "输入 git 用户名（建议用 GitHub 昵称）"
  git config --global user.name $name
}
if (-not $email) {
  $email = Read-Host "输入 git 邮箱（建议与 GitHub 账号一致）"
  git config --global user.email $email
}
Write-Host "身份：$name <$email>"

Write-Host "== 3/6 初始化仓库 ==" -ForegroundColor Cyan
if (-not (Test-Path ".git")) {
  git init -b $Branch
  git config core.autocrlf input
} else {
  Write-Host "已存在 .git，跳过初始化"
}

Write-Host "== 4/6 暂存并提交 ==" -ForegroundColor Cyan
git add -A
$status = git status --porcelain
if ($status) {
  git commit -m $Message
} else {
  Write-Host "没有需要提交的改动"
}

Write-Host "== 5/6 绑定远程 ==" -ForegroundColor Cyan
$hasOrigin = $false
try { git remote get-url origin | Out-Null; $hasOrigin = $true } catch {}
if ($hasOrigin) {
  git remote set-url origin $RepoUrl
} else {
  git remote add origin $RepoUrl
}
git remote -v

Write-Host "== 6/6 推送 ==" -ForegroundColor Cyan
git push -u origin $Branch

Write-Host ""
Write-Host "完成。接下来在 GitHub 上：" -ForegroundColor Green
Write-Host "  1) Settings → Pages → Source 选 GitHub Actions"
Write-Host "  2) Settings → Secrets and variables → Actions 新建 VITE_SITE_PASS_HASH、VITE_REPORT_CODE_HASH"
Write-Host "  3) 若仓库为 Private，Pages 站点默认仍是公开的；需要真私有请用 Cloudflare Pages + Cloudflare Access"
