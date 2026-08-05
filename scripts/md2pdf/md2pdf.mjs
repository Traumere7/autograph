/**
 * Markdown → PDF 转换脚本（中文友好、无需下载 Chromium）。
 *
 * 原理：marked 渲染 Markdown（GFM 表格 + 代码高亮）→ 套用中文打印样式
 *      → 用系统已安装的 Edge/Chrome（puppeteer-core）无头打印为 PDF。
 *
 * 用法：
 *   node scripts/md2pdf/md2pdf.mjs <输入.md> [输出.pdf]
 *   例：node scripts/md2pdf/md2pdf.mjs docs/requirements.md docs/requirements.pdf
 */
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { marked } from 'marked'
import hljs from 'highlight.js'
import { markedHighlight } from 'marked-highlight'
import puppeteer from 'puppeteer-core'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// 系统浏览器优先 Edge，其次 Chrome
const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
]

function findBrowser() {
  for (const p of BROWSERS) {
    if (existsSync(p)) return p
  }
  console.error('[md2pdf] 未找到系统 Edge/Chrome，无法渲染 PDF')
  process.exit(1)
}

marked.use(
  markedHighlight({
    langPrefix: 'hljs language-',
    highlight(code, lang) {
      try {
        const language = lang && hljs.getLanguage(lang) ? lang : 'plaintext'
        return hljs.highlight(code, { language }).value
      } catch {
        return code
      }
    },
  }),
)
marked.setOptions({ gfm: true, breaks: false })

const STYLE = `
@page { size: A4; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body {
  font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif;
  font-size: 12px; line-height: 1.75; color: #1f2328; margin: 0;
}
h1 { font-size: 22px; border-bottom: 2px solid #2f54eb; padding-bottom: 6px; margin: 26px 0 14px; page-break-after: avoid; }
h2 { font-size: 17px; border-bottom: 1px solid #d0d7de; padding-bottom: 4px; margin: 22px 0 12px; page-break-after: avoid; }
h3 { font-size: 14px; margin: 18px 0 8px; page-break-after: avoid; }
h4 { font-size: 13px; margin: 14px 0 6px; }
p { margin: 8px 0; }
table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 11px; page-break-inside: avoid; }
th, td { border: 1px solid #d0d7de; padding: 5px 8px; text-align: left; vertical-align: top; }
th { background: #eef2ff; font-weight: 600; }
tr:nth-child(even) td { background: #f8f9fb; }
code {
  font-family: Consolas, "Courier New", monospace; background: #f0f2f5;
  padding: 1px 4px; border-radius: 3px; font-size: 10.5px;
}
pre {
  background: #f6f8fa; border: 1px solid #e4e7ec; border-radius: 6px;
  padding: 10px 12px; overflow-x: hidden; white-space: pre-wrap; word-break: break-word;
  font-size: 10.5px; line-height: 1.5; page-break-inside: avoid;
}
pre code { background: none; padding: 0; }
blockquote { border-left: 4px solid #2f54eb; margin: 10px 0; padding: 4px 12px; color: #57606a; background: #f6f8ff; }
blockquote p { margin: 4px 0; }
a { color: #2f54eb; text-decoration: none; }
ul, ol { padding-left: 24px; margin: 8px 0; }
li { margin: 3px 0; }
hr { border: none; border-top: 1px solid #d0d7de; margin: 20px 0; }
strong { font-weight: 700; }
img { max-width: 100%; }
`

function buildHtml(md) {
  const body = marked.parse(md)
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github.min.css">
<style>${STYLE}</style>
</head>
<body>${body}</body>
</html>`
}

async function main() {
  const [input, output] = process.argv.slice(2)
  if (!input) {
    console.error('用法: node md2pdf.mjs <输入.md> [输出.pdf]')
    process.exit(1)
  }
  const inPath = path.resolve(__dirname, '..', '..', input)
  const outPath = output ? path.resolve(__dirname, '..', '..', output) : inPath.replace(/\.md$/i, '.pdf')
  if (!existsSync(inPath)) {
    console.error(`[md2pdf] 输入文件不存在: ${inPath}`)
    process.exit(1)
  }

  const md = readFileSync(inPath, 'utf-8')
  const html = buildHtml(md)
  const browser = await puppeteer.launch({
    executablePath: findBrowser(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  })
  try {
    const page = await browser.newPage()
    await page.setContent(html, { waitUntil: 'networkidle0' })
    await page.pdf({
      path: outPath,
      format: 'A4',
      printBackground: true,
      margin: { top: '16mm', bottom: '14mm', left: '14mm', right: '14mm' },
    })
    console.log(`[md2pdf] 已生成: ${outPath}`)
  } finally {
    await browser.close()
  }
}

main().catch((e) => {
  console.error('[md2pdf] 失败:', e)
  process.exit(1)
})
