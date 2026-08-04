// 隔离测试：jsPDF 嵌入 PNG 是否会导致空白（Node 环境）
// 运行: node frontend/scripts/test_jspdf_embed.mjs
import { jsPDF } from 'jspdf'
import { readFileSync } from 'fs'
import { resolve } from 'path'

const root = resolve('')
const pngPath = resolve('exports/dashboard.png')
const png = readFileSync(pngPath)
const dataUrl = `data:image/png;base64,${png.toString('base64')}`

const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
// 全页铺满一张图
pdf.addImage(dataUrl, 'PNG', 0, 0, 297, 210)
const out = Buffer.from(pdf.output('arraybuffer'))
const outPath = resolve('exports/test_jspdf_embed.pdf')
import { writeFileSync } from 'fs'
writeFileSync(outPath, out)
console.log('png bytes:', png.length, '-> pdf bytes:', out.length, '->', outPath)
