# AutoGraph 单元测试报告

> 本文档记录后端单元测试的用例清单、覆盖点与运行方式，随代码一起维护。
> 最后更新：2026-08-04（提交 `9e64f4d` 之后）

## 概览

| 项目 | 内容 |
| --- | --- |
| 测试框架 | pytest 9.1.1（`backend/.venv`） |
| 测试位置 | `backend/tests/` |
| 用例总数 | **24**（`test_dataset.py` 7 个 + `test_vis.py` 17 个） |
| 当前结果 | ✅ **24 passed**（2026-08-04 实测，耗时约 1.75s） |
| 特点 | 纯函数 + FastAPI `TestClient` 集成测试，**不依赖 LLM 真实调用** |

> 说明：`test_vis.py` 中有两个参数化用例（`test_validate_sql_ok` 3 组、`test_validate_sql_reject` 6 组），
> 按展开后的单个用例数统计，因此 17 个测试函数展开为 24 个用例。

## 运行方式

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest tests -v          # 详细输出
.\.venv\Scripts\python.exe -m pytest tests             # 简洁输出
.\.venv\Scripts\python.exe -m pytest tests -k vis      # 只跑某类
```

## 用例清单

### `backend/tests/test_dataset.py`（7 个）— 数据集上传 / 编码 / Schema / 删除

| 用例 | 覆盖点 | 断言要点 |
| --- | --- | --- |
| `test_health` | 健康检查接口 | `GET /api/health` 返回 200 且 `status == "ok"` |
| `test_detect_encoding` | 编码探测 | UTF-8 / GB18030 / UTF-8-BOM 三种编码正确识别 |
| `test_upload_and_schema` | 上传 + 类型推断 | CSV 上传 200；行数正确；`VARCHAR → dimension`、`BIGINT → measure` |
| `test_upload_gbk` | GBK 中文文件 | GB18030 编码 CSV 上传成功且中文字段名不乱码 |
| `test_upload_bad_ext` | 非法扩展名 | `.txt` 上传返回 400 |
| `test_delete_dataset` | 删除数据集 | 上传→删除 200→再预览返回 404 |
| `test_vis_no_dataset_404` | 不存在数据集 | `generate-nl` 对不存在 `dataset_id` 返回 404 |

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

## 覆盖范围说明

**已覆盖：**

- ✅ 数据集生命周期：编码探测 → 上传 → Schema 推断 → 删除 → 404
- ✅ SQL 安全护栏：仅允许单条 `SELECT`/`WITH`、禁词黑名单、自动 LIMIT
- ✅ ECharts Option 结构校验与标题/图例布局归一化

**未覆盖（当前未写测试，改造时注意）：**

- ⚠️ 需要真实 LLM 的端到端链路（Text-to-SQL / SQL-to-ECharts 生成）—— 依赖外部服务，测试用 mock 策略未建
- ⚠️ SSE 流式接口（`/api/vis/generate-nl-stream`）的事件时序
- ⚠️ 大文件上传（50MB 上限 / 413 分支）
- ⚠️ 前端（无前端单测框架）

## 维护约定

1. 新增/修改后端功能时，**同步补充对应单测**，确保 `pytest tests` 全绿再提交。
2. 修改纯函数（如 `_validate_sql`、`normalize_echarts_layout`）时，优先在纯函数层面加用例（不依赖 LLM，快且稳）。
3. 每次跑完测试后，如用例数量/结果有变化，更新本文档「概览」与「用例清单」。
