/** 导出工具：纯净图表导出（ECharts getDataURL）+ 高分辨率 PNG + A4 分页 PDF */
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'
import { getChartCapture } from './chartRegistry'

/** A4 横向宽高比（297 : 210），用于推算一页可容纳的内容高度 */
export const A4_RATIO = 210 / 297

export interface ChartShot {
  url: string
  left: number
  top: number
  width: number
  height: number
}

export interface PdfBand {
  top: number
  height: number
  cards: ChartShot[]
}

/** 触发浏览器下载 dataURL（文件名带扩展名） */
export function downloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement('a')
  link.download = filename
  link.href = dataUrl
  link.click()
}

/** 生成带时间戳的文件名：base-YYYYMMDDHHmm.ext */
export function timestampedName(base: string, ext: string): string {
  const safe =
    base
      .replace(/[\\/:*?"<>|\s]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'chart'
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  const ts = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}`
  return `${safe}-${ts}.${ext}`
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image load failed'))
    img.src = url
  })
}

/**
 * 收集看板内每个图表的"纯净截图"（无按钮、无悬浮 tooltip）。
 * 优先用 ChartCard 注册的 ECharts getDataURL 回调；缺失时兜底截取图表区域。
 * 位置/尺寸取图表区域（canvas 宿主）相对容器的矩形。
 */
async function collectChartShots(el: HTMLElement): Promise<ChartShot[]> {
  const rect = el.getBoundingClientRect()
  const nodes = Array.from(el.querySelectorAll<HTMLElement>('.react-grid-item'))
  const shots: ChartShot[] = []
  for (const node of nodes) {
    const id = node.getAttribute('data-card-id')
    const capturer = id ? getChartCapture(id) : undefined
    const canvasEl = node.querySelector('canvas')
    const host = canvasEl?.parentElement ?? null
    const target = host ?? node
    const r = target.getBoundingClientRect()

    let url = ''
    if (capturer) {
      try {
        url = await capturer()
      } catch {
        url = ''
      }
    }
    if (!url) {
      try {
        const c = await html2canvas(target, {
          scale: 2,
          backgroundColor: '#ffffff',
          useCORS: true,
          logging: false,
        })
        url = c.toDataURL('image/png')
      } catch {
        continue
      }
    }
    shots.push({ url, left: r.left - rect.left, top: r.top - rect.top, width: r.width, height: r.height })
  }
  return shots
}

/**
 * 把图表按"整图不截断"原则分组到页带。
 * 按 top 排序贪心合并：若再加入一张会使整页高度超过 pageHeightPx，则封页另起一页。
 */
export function computePdfBands(shots: ChartShot[], pageHeightPx: number): PdfBand[] {
  const sorted = [...shots].filter((s) => s.height > 0).sort((a, b) => a.top - b.top)
  const bands: PdfBand[] = []
  let current: PdfBand | null = null
  for (const s of sorted) {
    if (!current) {
      current = { top: s.top, height: s.height, cards: [s] }
      continue
    }
    const newBottom = Math.max(current.top + current.height, s.top + s.height)
    if (newBottom - current.top > pageHeightPx) {
      bands.push(current)
      current = { top: s.top, height: s.height, cards: [s] }
    } else {
      current.height = newBottom - current.top
      current.cards.push(s)
    }
  }
  if (current) bands.push(current)
  return bands
}

/** 将 DOM 元素导出为高分辨率 PNG（通用兜底，非纯净图） */
export async function exportElementToPng(el: HTMLElement, filename: string, scale = 2): Promise<void> {
  const canvas = await html2canvas(el, {
    scale,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
  })
  downloadDataUrl(canvas.toDataURL('image/png'), filename)
}

/** 将看板导出为纯净 PNG：仅各图表本体，按原布局等比拼接 */
export async function exportDashboardToPng(el: HTMLElement, filename: string, scale = 3): Promise<void> {
  const shots = await collectChartShots(el)
  if (shots.length === 0) {
    return exportElementToPng(el, filename)
  }
  const minLeft = Math.min(...shots.map((s) => s.left))
  const minTop = Math.min(...shots.map((s) => s.top))
  const maxRight = Math.max(...shots.map((s) => s.left + s.width))
  const maxBottom = Math.max(...shots.map((s) => s.top + s.height))

  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil((maxRight - minLeft) * scale)
  canvas.height = Math.ceil((maxBottom - minTop) * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.scale(scale, scale)
  ctx.translate(-minLeft, -minTop)

  for (const shot of shots) {
    const img = await loadImage(shot.url)
    ctx.drawImage(img, shot.left, shot.top, shot.width, shot.height)
  }
  downloadDataUrl(canvas.toDataURL('image/png'), filename)
}

/**
 * 将看板导出为 A4 横向 PDF：仅各图表本体（无按钮/无 tooltip），
 * 按"整图不截断"自动分页，每页容纳尽量多的完整图表（典型 2~3 张）。
 */
export async function exportElementToPdf(el: HTMLElement, filename: string): Promise<void> {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const margin = 5
  const usableW = pageW - margin * 2
  const usableH = pageH - margin * 2

  const rect = el.getBoundingClientRect()
  const pageHeightPx = rect.width * A4_RATIO

  const shots = await collectChartShots(el)
  const bands = computePdfBands(shots, pageHeightPx)
  const pages = bands.length > 0 ? bands : [{ top: 0, height: rect.height, cards: shots }]

  for (let i = 0; i < pages.length; i++) {
    if (i > 0) pdf.addPage()
    const band = pages[i]
    const bandW = rect.width
    const bandH = Math.max(band.height, 1)
    const s = Math.min(usableW / bandW, usableH / bandH)
    const originX = margin + (usableW - bandW * s) / 2
    const originY = margin + (usableH - bandH * s) / 2
    for (const shot of band.cards) {
      const x = originX + shot.left * s
      const y = originY + (shot.top - band.top) * s
      pdf.addImage(shot.url, 'PNG', x, y, shot.width * s, shot.height * s)
    }
  }

  pdf.save(filename)
}
