# 动态多维数据探索与可视化构建器 (AutoGraph)
## 系统架构与技术实现方案文档

---

## 一、 项目简介 (Project Overview)

### 1.1 项目背景
在海量公开数据（如金融股票行情、宏观经济指标、公共气象等）爆发增长的背景下，传统静态报表工具难以应对业务人员灵活多维分析的需求。业务人员普遍面临数据探索门槛高、图表配置繁琐、数据分析周期长等痛点。

### 1.2 核心目标与定位
本项目（代号 **AutoGraph**）旨在打造一款**智能化、低门槛、高性能**的动态多维数据探索与可视化构建平台。通过“低代码拖拽”与“自然语言交互 (Text-to-Vis)”双轮驱动模式，帮助用户在秒级时间内完成“数据导入 - 多维探索 - AI生成 - 仪表盘构建 - 导出分享”的全流程数据分析链路。

### 1.3 核心竞争优势
1. **双模交互**：结合基于视觉拖拽的即时探索（GraphicWalker）与自然语言一键出图（LLM Text-to-Vis），兼顾专家用户与普通用户的分析习惯。
2. **两步法 AI 引擎**：设计 `Text-to-SQL → Data Aggregation → ECharts Spec` 管道，避免向大模型传输海量数据，大幅降低 Token 开销与响应延迟。
3. **极速分析引擎**：引入内存级 OLAP 引擎 DuckDB，实现百万级数据秒级交互与实时聚合计算。

---

## 二、 技术栈与总体架构设计 (Tech Stack & Architecture)

### 2.1 技术选型矩阵

| 层级 | 技术选型 | 核心作用 / 选型理由 |
| :--- | :--- | :--- |
| **前端框架** | React 19 + TypeScript | 组件化开发，强类型约束，生态成熟（因 graphic-walker 要求 React ≥ 19，详见 2.3） |
| **构建工具** | Vite | 极速 HMR 模块热更新与构建 |
| **低代码可视化组件** | `@kanaries/graphic-walker` (0.5.2) | 开源类 Tableau 交互界面，支持字段拖拽、维度/度量映射 |
| **动态图表库** | Apache ECharts + `echarts-for-react` | 丰富图表类型，对 LLM 输出配置兼容度极高 |
| **仪表盘排版** | `react-grid-layout` | 可拖拽、可缩放的响应式网格布局 |
| **导出模块** | `html2canvas` + `jspdf` | 前端无损将 Canvas/DOM 渲染为 PDF 与高解析度图片 |
| **后端框架** | Python 3.13 + FastAPI | 高性能异步框架，开箱即用 Pydantic 与 OpenAPI 标准 |
| **分析型数据库** | DuckDB | 嵌入式内存 OLAP 数据库，零运维、高并发 SQL 聚合运算 |
| **大模型 / AI 引擎** | DeepSeek V4 Flash（OpenAI 兼容接口） | 强大自然语言理解与 JSON 结构化输出能力 |

### 2.2 总体系统架构图

```
+-----------------------------------------------------------------------------------+
|                                前端 (React 18 + Vite)                             |
|                                                                                   |
|  +---------------------+   +--------------------------+   +--------------------+  |
|  |   数据接入与预览    |   |  低代码拖拽可视化        |   |  自然语言对话助手  |  |
|  |  (CSV/Excel Parser) |   |  (@kanaries/g-walker)    |   |  (Chat Component)  |  |
|  +----------+----------+   +------------+-------------+   +---------+----------+  |
|             |                           |                           |             |
|             +---------------------------+---------------------------+             |
|                                         |                                         |
|                               +---------v----------+                              |
|                               |  Dashboard 仪表盘  |                              |
|                               | (react-grid-layout)|                              |
|                               +---------+----------+                              |
+-----------------------------------------|-----------------------------------------+
                                          | HTTP / REST API (JSON)
+-----------------------------------------v-----------------------------------------+
|                               后端 (FastAPI Service)                              |
|                                                                                   |
|  +---------------------+   +--------------------------+   +--------------------+  |
|  |  数据文件管理服务   |   |   DuckDB 内存计算引擎    |   | AI 编排引擎 (LLM)  |  |
|  |  (Upload & Schema)  |   | (In-Memory OLAP Query)   |   | (Text-to-Vis Pipeline)
|  +---------------------+   +--------------------------+   +--------------------+  |
+-----------------------------------------------------------------------------------+
```

### 2.3 技术卡点与关键决策（2026-08 基线）

| 卡点 | 决策 | 说明 |
| :--- | :--- | :--- |
| React 版本 | **升级至 React 19** | `@kanaries/graphic-walker` 自 0.4.84 起要求 React ≥ 19；`echarts-for-react` / `react-grid-layout` / `antd` 均兼容 |
| graphic-walker API | 0.5.2 新 props `data` / `fields` | 旧 `dataSource` / `rawFields` 已弃用；需引入 `@kanaries/graphic-walker/dist/style.css`；peer 依赖 `styled-components ^6` |
| react-grid-layout | 采用 v2 新 API | 移除 `WidthProvider`，改用 `useContainerWidth` + `<Responsive width>`；拖拽/缩放配置由 `isDraggable` 等扁平 props 改为 `dragConfig` / `resizeConfig`；`Layout = readonly LayoutItem[]` |
| Excel 支持 | pandas + openpyxl 兜底 | 方案原仅覆盖 CSV 的 `read_csv_auto`；XLSX 经 pandas 解析后注册进 DuckDB，PARQUET 走 `read_parquet` |
| 百万级数据前端传输 | 抽样策略 | graphic-walker 需将数据加载到浏览器端，当前抽样 ≤ 2 万行下发；后续可做服务端聚合 / 下采样 |
| Python 版本 | 3.13 | 实际环境为 Python 3.13（方案原写 3.10），FastAPI / DuckDB / pandas 均兼容 |
| LLM 配置 | **.env 环境变量注入** | 密钥经 `backend/.env` 的 `LLM_API_KEY` 注入（已 gitignore），默认 DeepSeek V4 Flash；DeepSeek 不支持严格 Structured Outputs，使用 `response_format=json_object` + Pydantic 二次校验 |
| 数据集生命周期 | 内存库可切换文件库 | DuckDB 默认 `:memory:`（重启清空），`.env` 的 `DUCKDB_PATH` 可改为文件路径持久化 |

---

## 三、 核心功能与技术实现细节 (Features & Technical Implementations)

### 3.1 数据接入与结构化解析 (Data Ingestion & Parsing)
* **功能描述**：支持用户上传 CSV、Excel 文件，自动识别字段数据类型（数值、文本、日期/时间），提取数据集 Schema 与前 10 行预览数据。
* **技术实现**：
  1. 用户上传文件至 FastAPI `/api/dataset/upload` 端点。
  2. 后端使用 `DuckDB` 读取文件：CSV 走 `CREATE TABLE <dataset_id> AS SELECT * FROM read_csv_auto('<path>')`；XLSX 经 pandas + openpyxl 解析后注册进 DuckDB；PARQUET 走 `read_parquet`。表名直接使用后端生成的安全标识符 `dataset_id`。
  3. 通过 SQL 查询元数据（字段名、数据类型、缺失值占比、基数等），封装为标准的 Schema JSON 返回前端。

### 3.2 低代码可视化构建器 (Low-Code Builder)
* **功能描述**：提供拖拽式字段映射（拖入 X 轴、Y 轴、颜色、筛选器），自动推断并推荐合适的图表（柱状图、折线图、散点图、饼图等）。
* **技术实现**：
  1. 前端集成 `@kanaries/graphic-walker`（0.5.2），以新 API `data` + `fields` 灌入数据与字段定义。
  2. 后端 Schema（类型/角色）映射为 GraphicWalker 的 `IMutField`（semanticType: temporal / nominal / quantitative；analyticType: dimension / measure），开箱即用支持维度与度量自动分类。
  3. 大数据集采用抽样策略（默认 ≤ 2 万行）下发浏览器，避免全量传输。

### 3.3 自然语言驱动图表生成 (Natural Language Text-to-Vis Pipeline)
* **功能描述**：用户输入自然语言指令（如：“展示各月份销售额趋势”或“对比不同地区的利润分布”），工具自动解析意图并生成渲染对应的 ECharts 图表。
* **技术实现**（两步法架构）：
  * **Step 1 (Text-to-SQL)**：将用户 Prompt + 数据集 Schema 发送给 LLM，Prompt 约束 LLM 仅输出用于 DuckDB 的 SQL 聚合查询语句（例如：`SELECT month, SUM(sales) FROM dataset_1 GROUP BY month ORDER BY month`）。
  * **Step 2 (Data Execution)**：后端 DuckDB 执行 SQL 得到轻量级聚合结果集（通常 $<100$ 行）。
  * **Step 3 (SQL-to-ECharts)**：将小数据集与用户意图传给 LLM，使用 `response_format=json_object`（DeepSeek 兼容的 JSON 模式）生成符合 Apache ECharts 规范的 `option` 配置 JSON，并用 Pydantic 做二次校验。
  * **Step 4 (Frontend Render)**：前端接收配置后，使用 `<ReactECharts option={option} />` 进行渲染。

### 3.4 动态响应式仪表盘 (Interactive Dashboard)
* **功能描述**：用户可以将低代码模式或自然语言模式生成的图表“一键添加到仪表盘”，在仪表盘中自由拖拽调整图表位置与大小，并进行基础筛选。
* **技术实现**：
  1. 采用 `react-grid-layout` 作为看板网格系统，管理每个图表卡片的位置坐标 `(x, y, w, h)`。
  2. 看板状态（包含各个图表配置与网格布局）序列化为全局 JSON 存储在前端状态库中。

### 3.5 报表导出与分发 (Export & Sharing)
* **功能描述**：支持将当前仪表盘看板导出为高分辨率图片或 PDF 文件。
* **技术实现**：
  1. 导出图片：利用 `html2canvas` 捕获仪表盘 DOM 节点，生成 PNG 图像并触发下载。
  2. 导出 PDF：结合 `jspdf`，将捕获的 Canvas 分页排版后生成 A4 尺寸的标准 PDF 文件。

---

## 四、 API 与通信格式约定 (API Specification)

### 4.1 上传数据集 (`POST /api/dataset/upload`)
* **Request (Multipart Form)**:
  * `file`: Binary (CSV / XLSX)
* **Response (JSON)**:
```json
{
  "code": 200,
  "message": "Upload successful",
  "data": {
    "dataset_id": "ds_9a8b7c6d",
    "filename": "financial_report_2025.csv",
    "row_count": 15000,
    "column_count": 8,
    "schema": [
      { "name": "order_date", "type": "DATE", "role": "dimension" },
      { "name": "region", "type": "VARCHAR", "role": "dimension" },
      { "name": "sales", "type": "DOUBLE", "role": "measure" },
      { "name": "profit", "type": "DOUBLE", "role": "measure" }
    ],
    "preview": [
      { "order_date": "2025-01-01", "region": "华东", "sales": 1250.5, "profit": 320.0 }
    ]
  }
}
```

### 4.2 自然语言生成图表 (`POST /api/vis/generate-nl`)
* **Request (JSON)**:
```json
{
  "dataset_id": "ds_9a8b7c6d",
  "query": "按月份展示华东地区的销售额趋势"
}
```
* **Response (JSON)**:
```json
{
  "code": 200,
  "data": {
    "title": "华东地区月度销售额趋势图",
    "chart_type": "line",
    "sql_executed": "SELECT strftime(order_date, '%Y-%m') AS month, SUM(sales) AS total_sales FROM ds_9a8b7c6d WHERE region = '华东' GROUP BY month ORDER BY month",
    "echarts_option": {
      "title": { "text": "华东地区月度销售额趋势图" },
      "tooltip": { "trigger": "axis" },
      "xAxis": {
        "type": "category",
        "data": ["2025-01", "2025-02", "2025-03"]
      },
      "yAxis": { "type": "value", "name": "销售额" },
      "series": [
        {
          "name": "销售额",
          "type": "line",
          "smooth": true,
          "data": [12500.5, 14200.0, 18900.2]
        }
      ]
    }
  }
}
```

---

## 五、 LLM Prompt 工程设计 (Prompt Engineering)

### 5.1 Text-to-SQL Prompt 模板
```text
你是一个精通 SQL 的高级数据分析师。请根据以下 DuckDB 表 Schema 和用户的自然语言需求，生成一条标准且高效的 DuckDB SQL 查询语句。

【数据表名称】
{dataset_id}

【数据表 Schema】
{schema_info}

【用户需求】
{user_query}

【约束条件】
1. 只返回 SQL 语句本身，不要包含任何 Markdown 格式或解释性文字。
2. 确保对维度进行正确的 GROUP BY 聚合计算，严禁 SELECT 未被聚合的非分组字段。
3. 如果涉及到日期，使用 DuckDB 兼容的日期函数（如 strftime）。
```

### 5.2 SQL-to-ECharts Option Prompt 模板
```text
你是一个专业的 ECharts 数据可视化专家。根据提供的聚合数据结果与用户需求，生成一个完整的 Apache ECharts Option 配置 JSON 对象。

【用户需求】
{user_query}

【聚合数据】
{aggregated_data_json}

【输出要求】
1. 输出必须为一个严格符合 JSON 格式的 ECharts Option 对象。
2. 设置合理的标题、图例、Tooltip、坐标轴类型与色彩搭配。
3. 保证数据映射准确无误。
```

---

## 六、 已落地的增强特性 (Enhanced Features)

原方案的以下扩展建议均已实现并纳入正式功能，且有自动化测试覆盖。

### 6.1 AI 错误自愈循环 (Error Self-Correction)

**目标**：LLM 生成结果不稳定时系统自动纠错，保证「一句话出图」链路高可用。

**实现**（`backend/app/services/vis_service.py`，`MAX_LLM_RETRY = 1`）：

- **SQL 自愈**：Text-to-SQL 生成后先经安全护栏（`_validate_sql`：仅允许单条 `SELECT`/`WITH`、禁词黑名单、自动 `LIMIT 1000`）校验，再在 DuckDB 执行（10s 超时）；若校验或执行失败，把**错误信息连同原始需求**回传 LLM 修复一次，修复后重新校验并执行。
- **ECharts Option 自愈**：SQL-to-ECharts 生成后经 Pydantic 结构校验（`validate_echarts_option`：series 非空、必须含 `type` 与 `data`）；不合法则把校验错误回传 LLM 修复一次。
- **布局归一化兜底**：最终 Option 再经 `normalize_echarts_layout` 修正标题/图例位置，避免标题与图例重叠。
- **流式接口同机制**：SSE 流式生成中若 SQL/图表配置校验失败，会发出 `stage(fix)` 事件并走同一套修复逻辑。

**测试**：`test_generate_nl_sql_error_self_heal`、`test_generate_nl_chart_error_self_heal`、`test_stream_sse_sql_error_self_heal`、`test_stream_sse_chart_invalid_error`（mock LLM 验证完整修复链路）。

### 6.2 多图表交叉联动 (Cross-Filtering)

**目标**：仪表盘中点击某图表的数据点，联动其他同数据集图表按该条件重算，实现多维分析深度。

**实现**（前端 `frontend/src/store/DashboardContext.tsx`、`components/ChartCard.tsx`）：

- 图表卡片注册 ECharts `onEvents.click`：点击数据点（如柱状图中的「华东」）→ 触发 `applyFilter(value, sourceId)`。
- 看板内**同一数据集**的其他图表携带该筛选值**重新走两步法管道**（Text-to-SQL → DuckDB 执行 → SQL-to-ECharts）生成新图。
- 看板顶部出现**筛选标签**，可一键清除；重算期间图表显示 Loading。
- 仅同数据集联动，不同数据集的卡片互不干扰。

### 6.3 流式打字机效果 (Streaming Response)

**目标**：把 AI 出图的「思考过程」实时可视化，增强演示观感。

**实现**（`backend/app/api/vis.py` + `frontend/src/api/client.ts`）：

- 后端 `POST /api/vis/generate-nl-stream` 基于 FastAPI `StreamingResponse` 输出 **SSE** 事件流：
  `stage(sql) → token(stream=sql) → sql_ok → stage(chart) → token(stream=chart) → done`；异常输出 `error`，自动修复输出 `stage(fix)`。
- 前端 `streamGenerateVis` 基于 `fetch` + `ReadableStream` 解析 SSE 帧，在对话卡片中以**打字机形式**逐字展示 SQL 与图表配置（带 `▍` 光标），并实时显示阶段标签与状态。
- 安全与成本：全程只传输 Schema 与聚合结果，不向大模型发送原始全量数据。
