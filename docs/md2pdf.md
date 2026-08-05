# Markdown 转 PDF 导出说明

本文档说明如何把 `docs/` 下的 Markdown 方案文档导出为 PDF（中文友好、含表格与代码高亮）。

## 原理

`scripts/md2pdf/md2pdf.mjs` 使用：

- **marked** 渲染 Markdown（GFM 表格）
- **highlight.js** 代码高亮
- **puppeteer-core + 系统 Edge/Chrome** 无头打印（无需下载 Chromium）

## 使用

```powershell
# 1) 首次先安装脚本依赖
cd scripts/md2pdf
npm install
cd ../..

# 2) 转换（输入 .md → 输出 .pdf）
node scripts/md2pdf/md2pdf.mjs docs/requirements.md docs/requirements.pdf
node scripts/md2pdf/md2pdf.mjs docs/plan.md docs/plan.pdf
```

不指定输出路径时，默认在与输入同目录下生成同名 `.pdf`。

## 已生成

| 源文档 | 输出 |
| :--- | :--- |
| `docs/requirements.md`（需求分析） | `docs/requirements.pdf` |
| `docs/plan.md`（架构方案） | `docs/plan.pdf` |

> 提示：文档内容更新后，重新运行对应命令即可刷新 PDF。
