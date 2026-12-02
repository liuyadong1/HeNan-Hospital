# 一键发布：把本地仓库推送到 GitHub
# 用法： powershell -ExecutionPolicy Bypass -File .\scripts\publish.ps1
#
# 前置：1) 已在 GitHub 网页建好空仓库（不要勾 README/.gitignore/License）
#       2) 已生成 Personal Access Token（勾选 repo 权限）
# 说明：token 只在本次进程内存中使用，推送完成后会把 remote 地址还原为不含 token 的形式。

param(
  [string]$RepoUrl,
  [string]$UserName,
  [string]$Token
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)

# 优先用系统 git，其次用工作区里的便携版
$git = (Get-Command git -ErrorAction SilentlyContinue)?.Source
if (-not $git) {
  $portable = Join-Path (Split-Path -Parent (Split-Path -Parent $root)) "工具\git\cmd\git.exe"
  if (Test-Path $portable) { $git = $portable }
}
if (-not $git) { Write-Host "未找到 git，请先安装或使用 GitHub Desktop" -ForegroundColor Red; exit 1 }

Set-Location $root
Write-Host "== 仓库 ==" -ForegroundColor Cyan
Write-Host $root
& $git status -sb

if (-not $RepoUrl) { $RepoUrl = Read-Host "`n粘贴 GitHub 仓库地址（https://github.com/用户名/仓库名.git）" }
if (-not $UserName) { $UserName = Read-Host "GitHub 用户名" }
if (-not $Token) {
  $sec = Read-Host "粘贴 Personal Access Token（输入时不显示）" -AsSecureString
  $Token = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}

$clean = $RepoUrl -replace '^https://[^@]*@', 'https://'
$withToken = $clean -replace '^https://', "https://$UserName`:$Token@"

Write-Host "`n== 绑定远程 ==" -ForegroundColor Cyan
$exists = $false
try { & $git remote get-url origin | Out-Null; $exists = $true } catch {}
if ($exists) { & $git remote set-url origin $withToken } else { & $git remote add origin $withToken }

Write-Host "== 推送 ==" -ForegroundColor Cyan
& $git push -u origin main
$code = $LASTEXITCODE

# 无论成败都清掉 URL 里的 token
& $git remote set-url origin $clean
$Token = $null

if ($code -ne 0) {
  Write-Host "`n推送失败。常见原因：" -ForegroundColor Red
  Write-Host "  403 → token 权限不足或已过期，重新生成并勾选 repo"
  Write-Host "  404 → 仓库地址错，或仓库尚未创建"
  Write-Host "  already exists / fetch first → 建库时勾了 README，先执行：git pull --rebase origin main"
  exit $code
}

Write-Host "`n✅ 推送成功：$clean" -ForegroundColor Green
Write-Host @"

接下来（在 GitHub 网页上，约 3 分钟）：
  1. Settings → Pages → Source 选「GitHub Actions」
  2. Settings → Secrets and variables → Actions 新增：
       VITE_SITE_PASS_HASH   （node scripts/hash.mjs 你的访问码 的第一个哈希）
       VITE_REPORT_CODE_HASH （第二个哈希）
  3. Actions 标签页看首次构建，约 1—2 分钟
  4. 站点地址：https://<用户名>.github.io/<仓库名>/
  5. 若要真私有：把仓库设为 Private + 改用 Cloudflare Pages + Cloudflare Access
"@ -ForegroundColor Gray
