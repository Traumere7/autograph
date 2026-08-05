# AutoGraph 单元测试报告

> 本文档记录前后端自动化测试的用例清单、覆盖点与运行方式，随代码一起维护。
> 最后更新：2026-08-05

## 概览

| 项目 | 内容 |
| --- | --- |
| 测试框架 | 后端 pytest 9.1.1（`backend/.venv`）＋ 前端 vitest 4.1（`frontend`） |
| 测试位置 | `backend/tests/` ＋ `frontend/src/**/*.test.ts` |
| 后端用例总数 | **60**（`test_dataset.py` 14 + `test_vis.py` 17 + `test_api_source.py` 21 + `test_pipeline.py` 8） |
| 前端用例总数 | **10**（`export.test.ts` 6 + `client.test.ts` 4） |
| 当前结果 | ✅ 后端 **60/60**、前端 **10/10** 全部通过（2026-08-05 实测） |
| 特点 | 后端纯函数 + FastAPI `TestClient` 集成；**LLM / 外部网络全部 mock**（不依赖外部服务）；前端测纯函数 |

> 说明：参数化用例按展开后的单个用例数统计（`test_validate_sql_ok` 3 组、`test_validate_sql_reject` 6 组、`test_validate_url_reject` 7 组）。
> 后端总计 60 个用例；前端 10 个用例（vitest）。

## 运行方式

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest tests -v          # 详细输出
.\.venv\Scripts\python.exe -m pytest tests             # 简洁输出
.\.venv\Scripts\python.exe -m pytest tests -k vis      # 只跑某类
```

## 用例清单

### `backend/tests/test_dataset.py`（14 个）— 数据集上传 / 编码 / Schema / 删除 / 查询示例

| 用例 | 覆盖点 | 断言要点 |
| --- | --- | --- |
| `test_health` | 健康检查接口 | `GET /api/health` 返回 200 且 `status == "ok"` |
| `test_detect_encoding` | 编码探测 | UTF-8 / GB18030 / UTF-8-BOM 三种编码正确识别 |
| `test_upload_and_schema` | 上传 + 类型推断 | CSV 上传 200；行数正确；`VARCHAR → dimension`、`BIGINT → measure` |
| `test_upload_gbk` | GBK 中文文件 | GB18030 编码 CSV 上传成功且中文字段名不乱码 |
| `test_upload_bad_ext` | 非法扩展名 | `.txt` 上传返回 400 |
| `test_delete_dataset` | 删除数据集 | 上传→删除 200→再预览返回 404 |
| `test_vis_no_dataset_404` | 不存在数据集 | `generate-nl` 对不存在 `dataset_id` 返回 404 |
| `test_rule_suggestions_sales_like` | 规则示例·销售结构 | 生成 趋势/对比/占比 三种示例且字段正确 |
| `test_rule_suggestions_gdp_like` | 规则示例·宏观结构 | REPORT_DATE 作时间、TIME 作分类 |
| `test_rule_suggestions_weather_like` | 规则示例·天气结构 | 仅时间+多度量 → 趋势/双指标对比/分布 |
| `test_rule_suggestions_numeric_only` | 规则示例·纯数值 | 只有度量也能生成 1 条 |
| `test_rule_suggestions_empty` | 规则示例·空 Schema | 返回空列表 |
| `test_suggestions_endpoint_cached` | 示例接口 + 缓存 | 上传预热后接口返回 3 条，二次读取一致（规则路径） |
| `test_suggestions_endpoint_404` | 示例接口 404 | 不存在数据集返回 404 |

### `backend/tests/test_vis.py`（17 个）— SQL 安全护栏 / ECharts 校验 / 布局归一化

| 用例 | 覆盖点 | 断言要点 |
| --- | --- | --- |
| `test_validate_sql_ok[×3]` | 合法 SQL | 普通 `SELECT`、`WITH` CTE、带前后空白的小写 select 均通过 |
| `test_validate_sql_reject[×6]` | 非法 SQL | 多语句拼接、`DELETE`/`INSERT`/`DROP`/`UPDATE`、空字符串均被拒绝 |
| `test_enforce_limit` | 结果集上限 | 无 LIMIT 自动追加 `LIMIT 1000`；已有 LIMIT 不重复追加 |
| `test_strip_fence` | Markdown 清理 | 剥离 ` ```sql ` / ` ``` ` 包裹，纯 SQL 原样保留 |
| `test_echarts_validate_ok` | ECharts 校验通过 | 含 `type` + `data` 的 series 合法 |
| `test_echarts_validate_empty_series` | series 为空 | 空 `series` 校验失败 |
| `test_echarts_validate_missing_type` | 缺 series type | series 缺 `type` 校验失败 |
| `test_normalize_title_legend_no_overlap` | 标题/图例归一化 | 标题置顶居中（`top:10`、`left:center`）；顶部图例下移到 `top:44` |
| `test_normalize_legend_bottom_unchanged` | 底部图例不动 | 显式 `bottom:0` 的图例保持原样，不被强制下移 |
| `test_normalize_no_title_keeps_legend` | 无标题场景 | 无 title 时不新增 title、不强移图例 |

### `backend/tests/test_api_source.py`（21 个）— 公开 API 数据源接入

| 用例 | 覆盖点 | 断言要点 |
| --- | --- | --- |
| `test_validate_url_ok` | URL 校验通过 | 合法 https 公网地址不抛异常 |
| `test_validate_url_reject[×7]` | URL 校验拒绝 | 非 http(s) 协议、localhost/127.0.0.1、内网 IP、空串均被拒绝（SSRF 防护） |
| `test_extract_records_flat_list` | JSON 拍平 | 顶层数组直接作为记录 |
| `test_extract_records_wrapped_key` | 包裹键 | `{"data": [...]}` 自动提取记录列表 |
| `test_extract_records_parallel_arrays` | 平行数组 | `{time:[...], temp:[...]}` 按索引拆成多行 |
| `test_extract_records_record_path` | record_path | World Bank `[meta, rows]` 经 `record_path="1"` 正确取 rows |
| `test_extract_records_record_path_parallel_arrays` | record_path+平行数组 | Open-Meteo `record_path="hourly"` 命中平行数组并拆行（回归） |
| `test_extract_records_nested_flatten` | 嵌套对象拍平 | 嵌套 `indicator:{...}` 保留结构供 json_normalize 展开 |
| `test_import_url_basic` | mock 拉取落库 | mock 网络 → 落库成功，类型/角色推断正确，`source=api` |
| `test_import_url_max_rows_truncated` | 行数上限 | 超限数据被截断 |
| `test_import_url_empty_payload` | 空响应 | 无可解析数据时抛错 |
| `test_import_url_rejects_localhost` | 内网拒绝 | 本机地址被拒（不触发网络请求） |
| `test_sources_endpoint` | 预设源接口 | `GET /api/dataset/sources` 返回 ≥2 个预设源 |
| `test_import_url_endpoint_ok` | 导入接口 | `POST /api/dataset/import-url` 正常返回数据集 |
| `test_import_url_endpoint_bad_url` | 导入接口拒绝 | 内网 URL 返回 400 |

### `backend/tests/test_pipeline.py`（8 个）— 两步法端到端 / SSE 流式 / 大文件限制（全部 mock LLM）

| 用例 | 覆盖点 | 断言要点 |
| --- | --- | --- |
| `test_generate_nl_end_to_end` | 两步法端到端（mock LLM） | 上传→出图 200；chart_type / SQL 自动 LIMIT / 布局归一化 正确 |
| `test_generate_nl_sql_error_self_heal` | SQL 错误自愈 | 首次 `DELETE` 被护栏拦截 → 携带错误回传修复 → 200，LLM 调用 ≥2 次 |
| `test_generate_nl_chart_error_self_heal` | ECharts 错误自愈 | 空 series 校验失败 → 修复 → 200 |
| `test_stream_sse_success_sequence` | SSE 事件时序 | `stage(sql)→token→sql_ok→stage(chart)→token→done`，row_count=3 |
| `test_stream_sse_sql_error_self_heal` | SSE SQL 自愈 | 非法 SQL → `stage(fix)` → 非流式修复 → `done` |
| `test_stream_sse_chart_invalid_error` | SSE 图表错误 | 非法 JSON 且修复仍失败 → `error` 事件 |
| `test_upload_too_large_413` | 大文件限制 | `MAX_UPLOAD_MB=1` 时上传 2MB → 413 |
| `test_upload_within_limit_ok` | 限制内上传 | 1MB 内上传 → 200 |

## 前端单元测试（vitest，10 个）

| 文件 / 用例 | 覆盖点 |
| --- | --- |
| `src/utils/export.test.ts`（6 个） | `timestampedName` 时间戳文件名（格式 / 非法字符清洗 / 空值兜底）；`computePdfBands` 整图分页算法（合并一页 / 超页分页 / 过滤零高图表） |
| `src/api/client.test.ts`（4 个） | `handleSseFrame` SSE 帧解析（stage / token / sql_ok / done / error，非法帧忽略） |

> 运行：`cd frontend && npm test`

## 覆盖范围说明

**已覆盖：**

- ✅ 数据集生命周期：编码探测 → 上传 → Schema 推断 → 删除 → 404
- ✅ SQL 安全护栏：仅允许单条 `SELECT`/`WITH`、禁词黑名单、自动 LIMIT
- ✅ ECharts Option 结构校验与标题/图例布局归一化
- ✅ 公开 API 数据源：URL 校验（SSRF）、JSON 拍平（包裹键/平行数组/record_path）、mock 拉取落库、行数限制、导入端点
- ✅ AI 助手查询示例：规则模板生成（销售/GDP/天气/纯数值结构）、`GET /suggestions` 接口与缓存
- ✅ 两步法端到端 + 错误自愈（mock LLM）：SQL / ECharts 校验失败自动回传修复
- ✅ SSE 流式事件时序：`stage / token / sql_ok / fix / done / error` 全分支
- ✅ 大文件上传限制（413）
- ✅ 前端纯函数：导出文件名 / PDF 整图分页算法、SSE 帧解析

**未覆盖（当前未写测试，改造时注意）：**

- ⚠️ 真实 LLM 的生成质量（Text-to-SQL / SQL-to-ECharts 的准确性）—— 端到端链路已用 mock LLM 覆盖，但模型输出质量无法单测，依赖手动 / 冒烟验证
- ⚠️ 前端 UI 组件交互（antd 表格、拖拽、图表渲染）—— 当前仅覆盖纯函数，未引入组件测试框架
- ⚠️ 浏览器端真实导出产物（PNG / PDF 文件内容）—— 由人工在浏览器验证（`exports/` 下载分析）

## 维护约定

1. 新增/修改后端功能时，**同步补充对应单测**，确保 `pytest tests` 全绿再提交。
2. 修改纯函数（如 `_validate_sql`、`normalize_echarts_layout`）时，优先在纯函数层面加用例（不依赖 LLM，快且稳）。
3. 前端新增可测纯函数时，同步补 vitest 用例（`cd frontend && npm test`）。
4. 每次跑完测试后，如用例数量/结果有变化，更新本文档「概览」与「用例清单」。
