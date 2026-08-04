# AutoGraph

【ICBC2026 Practice】动态多维数据探索与可视化构建器。

低代码拖拽（GraphicWalker）+ 自然语言出图（Text-to-Vis）双模驱动的智能数据分析平台：
数据导入 → 多维探索 → AI 生成 → 仪表盘构建 → 导出分享。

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
| LLM | DeepSeek V4 Flash（OpenAI 兼容接口，JSON 配置注入） |

> 注：方案初稿为 React 18，因 `@kanaries/graphic-walker` 自 0.4.84 起要求 React ≥ 19，
> 已升级至 React 19（其余依赖均兼容）。

## 目录结构

```
autograph/
├── frontend/            # React 前端
│   ├── src/
│   │   ├── api/         # REST API 客户端
│   │   ├── pages/       # 数据接入 / 低代码构建 / AI 助手 / 仪表盘
│   │   ├── types/       # 与后端对齐的 TS 类型
│   │   └── utils/       # Schema → GraphicWalker 字段转换等
│   ├── vite.config.ts   # 含 /api 代理到后端
│   └── package.json
├── backend/             # FastAPI 后端
│   ├── app/
│   │   ├── api/         # dataset / vis 路由
│   │   ├── core/        # DuckDB 引擎、LLM 客户端
│   │   ├── models/      # Pydantic 模型
│   │   └── services/    # 数据集接入、两步法出图管道
│   ├── scripts/         # 冒烟测试
│   ├── data/uploads/    # 上传文件（gitignore）
│   └── requirements.txt
└── prompt/              # 方案文档
```

## 快速开始

### 后端

```bash
cd backend
"C:/Program Files/Python313/python.exe" -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
copy .env.example .env    # 然后编辑 .env，填写 LLM_API_KEY（DeepSeek V4 Flash）
.\.venv\Scripts\python.exe run.py     # 或: uvicorn app.main:app --reload
```

后端默认监听 `http://127.0.0.1:8000`，API 文档见 `/docs`。

### 前端

```bash
cd frontend
npm install
npm run dev               # http://localhost:5173
```

### 冒烟测试

```bash
backend\.venv\Scripts\python.exe backend\scripts\smoke_test.py
```

## 当前进度

- [x] 前后端骨架与依赖安装（React 19 / Vite 8 / FastAPI / DuckDB）
- [x] 数据上传（CSV/XLSX/PARQUET）→ Schema 自动识别 → 预览 / 数据行接口
- [x] 低代码构建器（GraphicWalker）接入
- [x] AI 助手页面 + ECharts 渲染（需配置 LLM Key）
- [x] 仪表盘网格（react-grid-layout v2）骨架
- [ ] 两步法 Text-to-Vis 管道联调（配 Key 后验证）
- [ ] 仪表盘图表接入 / 导出 / 交叉联动
