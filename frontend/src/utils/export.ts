/** 导出工具：基于 html2canvas + jspdf */
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'

/** A4 横向宽高比（297 : 210），用于推算一页可容纳的内容高度 */
export const A4_RATIO = 210 / 297

export interface CardInfo {
  left: number
  top: number
  width: number
  height: number
}

export interface PdfBand {
  top: number
  height: number
  cards: CardInfo[]
}

/**
 * 把卡片按“整卡不截断”原则分组到页带。
 * 按 top 排序贪心合并：若再加入一张会使整页高度超过 pageHeightPx，则封页另起一页。
 * 每页边界始终落在卡片边缘上，图表永远不会被页边界切开。
 */
export function computePdfBands(cards: CardInfo[], pageHeightPx: number): PdfBand[] {
  const sorted = [...cards].filter((c) => c.height > 0).sort((a, b) => a.top - b.top)
  const bands: PdfBand[] = []
  let current: PdfBand | null = null
  for (const c of sorted) {
    if (!current) {
      current = { top: c.top, height: c.height, cards: [c] }
      continue
    }
    const newBottom = Math.max(current.top + current.height, c.top + c.height)
    if (newBottom - current.top > pageHeightPx) {
      bands.push(current)
      current = { top: c.top, height: c.height, cards: [c] }
    } else {
      current.height = newBottom - current.top
      current.cards.push(c)
    }
  }
  if (current) bands.push(current)
  return bands
}

/**
 * 将 DOM 元素导出为高分辨率 PNG 并触发下载。
 */
export async function exportElementToPng(el: HTMLElement, filename: string, scale = 2): Promise<void> {
  const canvas = await html2canvas(el, {
    scale,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  })
  const link = document.createElement('a')
  link.download = filename.endsWith('.png') ? filename : `${filename}.png`
  link.href = canvas.toDataURL('image/png')
  link.click()
}

/**
 * 将看板网格导出为 A4 横向 PDF。
 *
 * 每个图表卡片作为完整元素单独捕获（html2canvas 对完整元素可靠，不做局部裁剪），
 * 再按“整卡不截断”分组到各页，按原布局位置等比缩放居中放入页面。
 * 每页容纳尽量多的完整图表（典型 2~3 张），图表不会被页边界截断。
 */
export async function exportElementToPdf(el: HTMLElement, filename: string, scale = 2): Promise<void> {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const margin = 5
  const usableW = pageW - margin * 2
  const usableH = pageH - margin * 2

  const rect = el.getBoundingClientRect()
  // 一页可容纳的内容高度（CSS px），与 A4 页面保持同宽高比
  const pageHeightPx = rect.width * A4_RATIO

  // 收集网格卡片相对容器的位置（react-grid-layout 渲染为 .react-grid-item）
  const nodes = Array.from(el.querySelectorAll<HTMLElement>('.react-grid-item')).filter(
    (n) => n.getBoundingClientRect().height > 0,
  )
  const cards: CardInfo[] = nodes.map((node) => {
    const r = node.getBoundingClientRect()
    return { left: r.left - rect.left, top: r.top - rect.top, width: r.width, height: r.height }
  })

  const bands = computePdfBands(cards, pageHeightPx)
  const pages = bands.length > 0 ? bands : [{ top: 0, height: el.scrollHeight, cards }]

  for (let i = 0; i < pages.length; i++) {
    if (i > 0) pdf.addPage()
    const band = pages[i]
    const bandW = rect.width
    const bandH = Math.max(band.height, 1)
    // 整带等比缩放到可用区域（不裁切、不变形）
    const s = Math.min(usableW / bandW, usableH / bandH)
    const originX = margin + (usableW - bandW * s) / 2
    const originY = margin + (usableH - bandH * s) / 2

    // 本页卡片逐个完整捕获
    const canvases = await Promise.all(
      band.cards.map(async (card) => {
        const node = nodes[cards.indexOf(card)]
        return {
          card,
          canvas: await html2canvas(node, {
            scale,
            backgroundColor: '#ffffff',
            useCORS: true,
            logging: false,
          }),
        }
      }),
    )

    for (const { card, canvas } of canvases) {
      const x = originX + card.left * s
      const y = originY + (card.top - band.top) * s
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', x, y, card.width * s, card.height * s)
    }
  }

  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`)
}
