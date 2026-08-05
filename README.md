# AutoGraph

【ICBC2026 Practice】动态多维数据探索与可视化构建器。

低代码拖拽（GraphicWalker）+ 自然语言出图（Text-to-Vis）双模驱动的智能数据分析平台：
数据导入 → 多维探索 → AI 生成 → 仪表盘构建 → 导出分享。

## ✨ 功能特性

- **一句话出图**：自然语言 → SQL → DuckDB 聚合 → ECharts 图表（两步法管道，全程只传 Schema 与聚合结果，不传原始数据）
- **公开 API 数据源**：内置气象 / 宏观经济预设源，或直接填任意公开 API 地址一键导入（免费无需 Key）
- **低代码拖拽**：GraphicWalker 可视化，字段自动识别维度/度量
- **交互式仪表盘**：图表一键上板、拖拽缩放、交叉联动筛选、localStorage 持久化
- **纯净导出**：PNG / A4 PDF，无按钮、无悬浮提示，文件名自动带时间戳
- **流式体验**：SQL 与图表配置 SSE 打字机流式展示
- **健壮性**：SQL 安全护栏（仅 SELECT + 强制 LIMIT + 10s 超时）、错误自愈重试、自动化测试（后端 60 例 + 前端 10 例）

## 技术栈

| 层 | 技术 |
| :--- | :--- |
| 前端 | React 19 + TypeScript + Vite + Ant Design |
| 低代码可视化 | `@kanaries/graphic-walker` |
| 图表 | Apache ECharts + `echarts-for-react` |
| 仪表盘 | `react-grid-layout`（v2） |
| 导出 | `html2canvas` + `jspdf` |
| 后端 | Python 3.13 + FastAPI |
| 分析引擎 | DuckDB（内存 OLAP） |
| LLM | DeepSeek V4 Flash（OpenAI 兼容接口，`.env` 注入密钥） |


## 目录结构

```
autograph/
├── start-dev.bat / start-dev.ps1   # 🚀 一键启动（自动装依赖 + 双开前后端）
├── frontend/            # React 前端
│   ├── src/
│   │   ├── api/         # REST + SSE 客户端
│   │   ├── components/  # 图表卡片（含纯净截图导出）
│   │   ├── pages/       # 数据接入 / 低代码构建 / AI 助手 / 仪表盘
│   │   ├── store/       # 仪表盘状态（Context + localStorage）
│   │   ├── types/       # 与后端对齐的 TS 类型
│   │   └── utils/       # 图表注册 / 导出 / 字段转换
│   └── vite.config.ts   # 含 /api 代理到后端
├── backend/             # FastAPI 后端
│   ├── app/
│   │   ├── api/         # dataset / vis 路由（含 SSE 流式）
│   │   ├── core/        # DuckDB 引擎、LLM 客户端、日志
│   │   ├── models/      # ECharts / Schema Pydantic 模型
│   │   └── services/    # 数据集接入、两步法出图管道
│   ├── tests/           # pytest 单测（60 例）
│   ├── scripts/         # 冒烟测试、PDF 校验脚本
│   ├── data/uploads/    # 上传文件（gitignore）
│   ├── .env.example     # 环境变量模板（复制为 .env 后填写 Key）
│   └── requirements.txt
├── docs/                # 方案 / 路线图 / 演示脚本 / 测试报告
├── sample_data/         # 演示数据（sales.csv）
└── exports/             # 导出文件（gitignore）
```

## 🚀 快速开始（一键启动）

### 方式一：一键启动脚本（推荐）

Windows 下**双击 `start-dev.bat`**（或运行 `start-dev.ps1`），脚本会自动完成：

1. 检测 / 创建 `backend\.venv` 并安装后端依赖
2. 首次自动安装前端 `node_modules`
3. 分别弹出两个窗口启动后端（`127.0.0.1:8000`）与前端（`127.0.0.1:5173`）

> ⚠️ 首次使用前，请先配置 LLM Key（见下节「配置 LLM」）。

### 方式二：手动启动（备用）

```powershell
# 1) 后端（首次需建虚拟环境并装依赖）
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
copy .env.example .env          # 编辑 .env 填写 LLM_API_KEY
.\.venv\Scripts\python.exe run.py

# 2) 前端（另开一个终端）
cd frontend
npm install
npm run dev
```

启动后访问：

- 前端：<http://127.0.0.1:5173>
- 后端 API 文档：<http://127.0.0.1:8000/docs>

## 🔑 配置 LLM（必做）

复制 `backend\.env.example` 为 `backend\.env`，填入你的 API Key：

```ini
LLM_API_KEY=sk-xxxxxxxx
LLM_MODEL=deepseek-v4-flash
LLM_JSON_MODEL=deepseek-v4-flash
```

> - 未配置 Key 时，AI 助手会给出友好提示，其余功能（上传 / 低代码 / 仪表盘 / 导出）不受影响。
> - 换模型只需改 `LLM_BASE_URL` / `LLM_MODEL`（OpenAI 兼容接口均可）。

## 🧪 测试

```powershell
# 冒烟测试（项目根目录）
backend\.venv\Scripts\python.exe backend\scripts\smoke_test.py

# 后端单元测试（backend 目录，60 例）
cd backend
.\venv\Scripts\python.exe -m pytest tests -v

# 前端单元测试（frontend 目录，10 例）
cd frontend
npm test
```

用例覆盖说明见 `docs/test-report.md`。

## 📄 导出文档为 PDF

用系统自带的 Edge/Chrome 无头渲染 Markdown（中文友好、表格/代码高亮），无需下载 Chromium：

```powershell
# 首次先安装脚本依赖
cd scripts/md2pdf
npm install
cd ../..

# 转换（输入 .md → 输出 .pdf）
node scripts/md2pdf/md2pdf.mjs docs/requirements.md docs/requirements.pdf
node scripts/md2pdf/md2pdf.mjs docs/plan.md docs/plan.pdf
```

## 📈 当前进度

| 里程碑 | 内容 | 状态 |
| :--- | :--- | :--- |
| **M1** | 数据接入增强 + 两步法 Text-to-Vis 管道 | ✅ |
| **M2** | 交互式仪表盘 + 纯净导出（PNG / PDF） | ✅ |
| **M3** | SSE 流式、演示数据、pytest、日志、一键启动 | ✅ |

- 详细规划：`docs/roadmap.md`
- 方案文档：`prompt/plan.md`
- 演示脚本：`docs/presentation.md`
