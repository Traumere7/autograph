/** 图表纯净截图注册表
 *
 * ChartCard 通过自己的 ECharts 实例（组件 ref）注册一个"仅图表本体"的截图回调，
 * 导出工具按 data-card-id 取用，从而避免跨模块 echarts 双实例问题，
 * 也保证导出内容不含按钮、不含悬浮 tooltip。
 */
type ChartCapturer = () => string // 返回 PNG dataURL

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
