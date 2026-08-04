/** 图表纯净截图注册表
 *
 * ChartCard 通过自己的 ECharts 实例（组件 ref）注册一个"仅图表本体"的截图回调，
 * 导出工具按 data-card-id 取用，从而避免跨模块 echarts 双实例问题，
 * 也保证导出内容不含按钮、不含悬浮 tooltip。
 *
 * 回调可为同步或异步，返回 PNG dataURL；导出端需 await。
 */
export type ChartCapturer = () => string | Promise<string>

const registry = new Map<string, ChartCapturer>()

export function registerChartCapture(id: string, capturer: ChartCapturer): () => void {
  registry.set(id, capturer)
  return () => {
    registry.delete(id)
  }
}

export function getChartCapture(id: string): ChartCapturer | undefined {
  return registry.get(id)
}

/** 加载图片为 HTMLImageElement */
export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image load failed'))
    img.src = url
  })
}

/** 判断图片中非白像素占比是否超过阈值（用于识别 getDataURL 是否返回空白帧） */
export async function hasChartContent(url: string, minRatio = 0.02): Promise<boolean> {
  try {
    const img = await loadImage(url)
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d')
    if (!ctx) return false
    ctx.drawImage(img, 0, 0)
    const data = ctx.getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) n++
    }
    return n / (data.length / 4) > minRatio
  } catch {
    return false
  }
}

/** 直接复制图表容器内可见 canvas（屏幕所见即所得，保证非空） */
export function captureVisibleCanvas(host: HTMLElement): string {
  const canvas = host.querySelector('canvas')
  if (!canvas) return ''
  const c = document.createElement('canvas')
  c.width = canvas.width
  c.height = canvas.height
  const ctx = c.getContext('2d')
  if (!ctx) return ''
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(canvas, 0, 0)
  return c.toDataURL('image/png')
}
