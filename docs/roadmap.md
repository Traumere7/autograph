# AutoGraph 实现路线图（Roadmap）

> 基于 `plan.md` 方案与当前代码基线（2026-08），按依赖顺序排列的实施路线。
> 优先级：**P0 = 核心链路，优先保证**；P1 = 主要功能闭环；P2 = 打磨与答辩。

## 阶段总览

```
Phase 0 基础架构 ✅ ──► Phase 1 数据接入 ──► Phase 2 AI 出图管道 ──► Phase 3 仪表盘 ──► Phase 4 导出分享
                              ▲                    │                    ▲
                              └──────── 依赖 ───────┘                    └── 依赖 Phase 2/3 ──► Phase 5 流式与体验
                                                                                              └─► Phase 6 健壮性/答辩（可与各阶段并行）
```

依赖关系：
- Phase 2 依赖 Phase 1（需要稳定的 Schema 与数据集管理）
- Phase 3 依赖 Phase 2（需要 ECharts Spec）与 Phase 1
- Phase 4 依赖 Phase 3（导出的对象是仪表盘）
- Phase 5 / Phase 6 可与 Phase 3~4 并行推进

---

## Phase 0 — 基础架构（✅ 已完成）

- 前后端骨架与依赖安装（React 19 / Vite 8 / FastAPI / DuckDB）
- 数据上传（CSV / XLSX / PARQUET）→ Schema 自动识别 → 预览 / 数据行接口
- 低代码构建器（graphic-walker 0.5.2）集成
- AI 助手页 + ECharts 渲染框架（未配 Key 时返回 503 友好提示）
- 仪表盘网格（react-grid-layout v2）骨架
- 验收：`backend\scripts\smoke_test.py` 全绿，浏览器四页可交互

---

## Phase 1 — 数据接入增强（P0）

**目标**：让真实业务数据「进得来、看得清、管得住」。

- [√] CSV 编码自动探测（UTF-8 / UTF-8-BOM / GBK），分隔符推断失败时兜底报错并提示
- [√] 大文件策略：>50MB 拒绝并提示；上传流式写入避免内存峰值
- [√] 数据集管理：删除数据集（同时 DROP 表 + 删文件）、当前数据集切换（前端显式选择）
- [√] 数据集持久化：注册表落盘 `registry.json`，文件库模式下重启自动恢复
- [√] 前端预览表格（前 100 行，含类型标注）

**验收标准**：上传 GBK 编码中文 CSV 正常识别；删除数据集后各页面同步清空；重启后端数据集可恢复（文件库模式）。

---

## Phase 2 — 两步法 Text-to-Vis 管道（P0）

**目标**：打通「一句话 → 图表」核心卖点。

- [√] 配置 `backend/.env`（DeepSeek V4 Flash，填写 `LLM_API_KEY`）
- [√] 端到端联调：Text-to-SQL → DuckDB 执行 → SQL-to-ECharts → 前端渲染（示例指令已实测通过）
- [√] ECharts Option 的 Pydantic 校验模型（title / series / xAxis / yAxis 关键字段）
- [√] **错误自愈循环**：SQL 执行失败 / JSON 解析失败 → 将错误信息回传 LLM 重试一次
- [√] SQL 安全护栏：仅允许 SELECT、强制 `LIMIT`（1000）、语句超时（10s）
- [√] 前端体验：生成中 Loading、错误提示、历史对话列表（含清空）

**验收标准**：示例指令「按月份展示销售额趋势 / 对比地区利润分布 / 各品类销量占比」均能正确出图且数据与 SQL 结果一致。

---

## Phase 3 — 仪表盘（P1）

**目标**：让图表可编排成可交互看板。

- [√] 「一键加入仪表盘」：AI 图表卡片化（保存 title / echarts_option / dataset_id / query / 尺寸）
- [√] 看板状态管理（React Context），布局与卡片持久化到 localStorage
- [√] 图表卡片：删除、重命名（标题内联编辑）；「替换」暂缓
- [√] **交叉联动**：点击某图表数据点 → 触发其他同数据集图表按该值重算（带筛选标签与重算 Loading）

**验收标准**：可自由拖拽缩放、刷新后布局保持、卡片可删除。

---

## Phase 4 — 导出分享（P1）

**目标**：产出可交付的报告文件。

- [√] `html2canvas` 导出高 DPI PNG（单图表 + 整个看板，scale=2）
- [√] `jspdf` 导出 A4 横向 PDF（超长自动分页）
- [√] 导出前处理（白色背景、清晰度、中文正常——已由真实浏览器下载验证）

**验收标准**：看板导出 PDF/PNG 中文正常、清晰度可答辩展示。

---

## Phase 5 — 流式输出与演示体验（P2）

- [√] FastAPI `StreamingResponse` + SSE：SQL/图表配置打字机流式展示（`/api/vis/generate-nl-stream`）
- [√] 内置演示数据包：看板工具栏「载入演示」一键预置 3 张图表（基于 sample_data/sales.csv）
- [√] 整体视觉打磨（主题色 #2f54eb、加载动效、空态引导）

**验收标准**：答辩演示流程流畅、观感专业。

---

## Phase 6 — 健壮性与答辩准备（P2）

- [√] pytest 单测 + vitest 前端测试：编码/Schema/SQL 护栏/ECharts 校验/API 数据源/两步法端到端/SSE 流式/大文件/前端纯函数（后端 60 例 + 前端 10 例，见 `docs/test-report.md`）
- [√] 统一日志与异常兜底（`core/logging.py`，API 异常记录堆栈）
- [√] 一键启动脚本（`start-dev.ps1` / `.bat`，自动装依赖并双开前后端）
- [√] 演示脚本与讲稿要点（`docs/presentation.md`，含 Q&A）

---

## Phase 7 — 公开 API 数据源接入（✅ 已完成）

- [√] 后端 `POST /api/dataset/import-url`：httpx 拉取 → JSON 拍平（包裹键 / 平行数组 / record_path）→ 载入 DuckDB → CSV 缓存
- [√] 内置预设源：Open-Meteo 气象、东方财富中国 GDP 宏观（均为国内/全球可直连免费源，实测通过）
- [√] 安全：URL 协议/内网 SSRF 防护、拉取超时、行数上限（5 万默认 / 10 万封顶）
- [√] 前端数据页「从公开 API 导入数据集」：预设源下拉 / 自定义 URL / 名称输入 / 一键导入
- [√] 数据集元数据标注 `source=api`，列表显示来源标签；21 个新增单测（mock 网络）

## Phase 8 — AI 助手数据集专属示例（✅ 已完成）

- [x] 上传 / API 导入时调用 LLM（基于 Schema + 前 3 行）生成 3 条自然语言查询示例并缓存（registry.json）
- [x] 未配 Key / LLM 失败时规则模板兜底（按 时间/分类维度 + 度量 推断趋势/对比/占比）
- [x] `GET /api/dataset/suggestions/{id}` 接口；前端 AI 助手页切换数据集即切换对应示例
- [x] 实测：sales.csv →「按日期展示销售额和利润的趋势 / 比较各地区之间的销售额差异 / 查看各品类销售额的占比分布」；GDP → 报告日期/产业增加值/占比

---

## 里程碑建议

| 里程碑 | 范围 | 含义 |
| :--- | :--- | :--- |
| **M1** | Phase 1 + 2 | 核心链路可用：上传 → 一句话出图 |
| **M2** | Phase 3 + 4 | 仪表盘 + 导出闭环，可交付报告 |
| **M3** | Phase 5 + 6 | 演示打磨与健壮性，可答辩 |
| **M4** | Phase 7 | 公开 API 数据源接入（试题加分项） |

