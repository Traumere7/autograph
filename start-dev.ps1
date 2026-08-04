# AutoGraph 一键启动脚本（Windows PowerShell）
# 用法: .\start-dev.ps1   （首次运行会自动检测并安装依赖）

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

Write-Host "=== AutoGraph 启动器 ===" -ForegroundColor Cyan

# 1) 后端虚拟环境与依赖
$venvPython = Join-Path $root "backend\.venv\Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
    Write-Host "[后端] 首次运行，创建虚拟环境..." -ForegroundColor Yellow
    Push-Location (Join-Path $root "backend")
    python -m venv .venv
    Pop-Location
}
Write-Host "[后端] 检查/安装依赖..." -ForegroundColor Yellow
& $venvPython -m pip install -r (Join-Path $root "backend\requirements.txt") --quiet

# 2) 前端依赖
if (-not (Test-Path (Join-Path $root "frontend\node_modules"))) {
    Write-Host "[前端] 首次运行，安装依赖..." -ForegroundColor Yellow
    Push-Location (Join-Path $root "frontend")
    npm install --no-audit --no-fund
    Pop-Location
}

# 3) 启动前后端（各自独立窗口）
Write-Host "[后端] 启动 http://127.0.0.1:8000 ..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\backend'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000"

Write-Host "[前端] 启动 http://127.0.0.1:5173 ..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontend'; npm run dev"

Write-Host ""
Write-Host "=== 启动完成 ===" -ForegroundColor Cyan
Write-Host "前端:  http://127.0.0.1:5173"
Write-Host "后端:  http://127.0.0.1:8000  (API 文档 /docs)"
Write-Host "提示:  首次使用需在 backend/.env 填写 LLM_API_KEY"
