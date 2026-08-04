/** 看板全局状态：图表卡片管理 + localStorage 持久化 + 交叉联动 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { App as AntApp } from 'antd'
import { generateVis } from '../api/client'

export interface DashboardCard {
  id: string
  title: string
  chart_type: string
  dataset_id?: string
  query?: string
  /** 原始 ECharts Option（无筛选），用于清除联动筛选后还原 */
  baseOption: Record<string, unknown>
  /** 当前展示的 ECharts Option（可能被联动筛选覆盖） */
  echarts_option: Record<string, unknown>
  layout: { x: number; y: number; w: number; h: number }
  /** 联动筛选重算中 */
  loading?: boolean
}

type NewCard = Omit<DashboardCard, 'id'>

interface DashboardContextValue {
  cards: DashboardCard[]
  filterValue: string | null
  addCard: (card: NewCard) => void
  removeCard: (id: string) => void
  renameCard: (id: string, title: string) => void
  updateLayout: (id: string, layout: DashboardCard['layout']) => void
  clearAll: () => void
  loadDemo: () => void
  /** 交叉联动：点击某图表数据点，触发其他同数据集图表按该值重算 */
  applyFilter: (value: string, sourceId: string) => Promise<void>
  clearFilter: () => void
}

const STORAGE_KEY = 'autograph.dashboard.v1'

/** 内置演示看板（基于 sample_data/sales.csv 的静态数据，无需后端即可展示） */
const DEMO_MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']
const DEMO_MONTHLY_SALES = [
  6510.5, 8500.7, 12070.0, 11790.0, 15080.0, 14660.0,
  16200.0, 16780.0, 15400.0, 17880.0, 18460.0, 16360.0,
]
const DEMO_REGION_PROFIT = [
  { name: '华东', value: 17050.0 },
  { name: '华南', value: 10960.5 },
  { name: '华北', value: 6560.0 },
  { name: '西南', value: 5970.0 },
]
const DEMO_CATEGORY_QTY = [
  { name: '数码', value: 868 },
  { name: '家电', value: 750 },
]

const DEMO_CARDS: NewCard[] = [
  {
    title: '月度销售额趋势（演示）',
    chart_type: 'line',
    baseOption: {
      tooltip: { trigger: 'axis' },
      grid: { left: '4%', right: '4%', bottom: '8%', containLabel: true },
      xAxis: { type: 'category', data: DEMO_MONTHS, boundaryGap: false },
      yAxis: { type: 'value', name: '销售额' },
      series: [
        { name: '销售额', type: 'line', smooth: true, data: DEMO_MONTHLY_SALES, areaStyle: { opacity: 0.15 } },
      ],
    },
    echarts_option: {
      title: { text: '月度销售额趋势（演示）', left: 'center' },
      tooltip: { trigger: 'axis' },
      grid: { left: '4%', right: '4%', bottom: '8%', containLabel: true },
      xAxis: { type: 'category', data: DEMO_MONTHS, boundaryGap: false },
      yAxis: { type: 'value', name: '销售额' },
      series: [
        { name: '销售额', type: 'line', smooth: true, data: DEMO_MONTHLY_SALES, areaStyle: { opacity: 0.15 } },
      ],
    },
    layout: { x: 0, y: 0, w: 8, h: 4 },
  },
  {
    title: '各地区利润对比（演示）',
    chart_type: 'bar',
    baseOption: {
      tooltip: { trigger: 'axis' },
      grid: { left: '4%', right: '4%', bottom: '8%', containLabel: true },
      xAxis: { type: 'category', data: DEMO_REGION_PROFIT.map((r) => r.name) },
      yAxis: { type: 'value', name: '利润' },
      series: [{ name: '利润', type: 'bar', data: DEMO_REGION_PROFIT, itemStyle: { color: '#5470c6' } }],
    },
    echarts_option: {
      title: { text: '各地区利润对比（演示）', left: 'center' },
      tooltip: { trigger: 'axis' },
      grid: { left: '4%', right: '4%', bottom: '8%', containLabel: true },
      xAxis: { type: 'category', data: DEMO_REGION_PROFIT.map((r) => r.name) },
      yAxis: { type: 'value', name: '利润' },
      series: [{ name: '利润', type: 'bar', data: DEMO_REGION_PROFIT.map((r) => r.value), itemStyle: { color: '#5470c6' } }],
    },
    layout: { x: 8, y: 0, w: 4, h: 4 },
  },
  {
    title: '品类销量占比（演示）',
    chart_type: 'pie',
    baseOption: {
      tooltip: { trigger: 'item' },
      legend: { bottom: 0 },
      series: [{ name: '销量', type: 'pie', radius: ['40%', '68%'], data: DEMO_CATEGORY_QTY }],
    },
    echarts_option: {
      title: { text: '品类销量占比（演示）', left: 'center' },
      tooltip: { trigger: 'item' },
      legend: { bottom: 0 },
      series: [{ name: '销量', type: 'pie', radius: ['40%', '68%'], data: DEMO_CATEGORY_QTY }],
    },
    layout: { x: 0, y: 4, w: 6, h: 4 },
  },
]

const DashboardContext = createContext<DashboardContextValue | null>(null)

let seq = 0
function newId(): string {
  return `c_${Date.now()}_${seq++}`
}

function loadCards(): DashboardCard[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const data: unknown = JSON.parse(raw)
    return Array.isArray(data) ? (data as DashboardCard[]) : []
  } catch {
    return []
  }
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const { message } = AntApp.useApp()
  const [cards, setCards] = useState<DashboardCard[]>(loadCards)
  const [filterValue, setFilterValue] = useState<string | null>(null)
  const cardsRef = useRef(cards)
  cardsRef.current = cards

  // 持久化到 localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cards))
    } catch {
      /* ignore quota / privacy mode */
    }
  }, [cards])

  const addCard = useCallback((card: NewCard) => {
    const id = newId()
    setCards((prev) => [...prev, { ...card, id }])
    message.success('已添加到仪表盘')
  }, [message])

  const removeCard = useCallback((id: string) => {
    setCards((prev) => prev.filter((c) => c.id !== id))
  }, [])

  const renameCard = useCallback((id: string, title: string) => {
    setCards((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)))
  }, [])

  const updateLayout = useCallback((id: string, layout: DashboardCard['layout']) => {
    setCards((prev) => prev.map((c) => (c.id === id ? { ...c, layout } : c)))
  }, [])

  const clearAll = useCallback(() => {
    setCards([])
    setFilterValue(null)
  }, [])

  const loadDemo = useCallback(() => {
    const withIds = DEMO_CARDS.map((c) => ({ ...c, id: newId() }))
    setCards(withIds)
    setFilterValue(null)
    message.success('已载入演示看板（基于 sample_data/sales.csv）')
  }, [message])

  const applyFilter = useCallback(
    async (value: string, sourceId: string) => {
      const source = cardsRef.current.find((c) => c.id === sourceId)
      if (!source || !value) return
      setFilterValue(value)

      const targets = cardsRef.current.filter(
        (c) => c.id !== sourceId && c.dataset_id === source.dataset_id && c.query,
      )
      if (targets.length === 0) return

      await Promise.all(
        targets.map(async (card) => {
          setCards((prev) => prev.map((c) => (c.id === card.id ? { ...c, loading: true } : c)))
          try {
            const result = await generateVis(
              card.dataset_id!,
              `${card.query}，只保留与 "${value}" 相关的数据`,
            )
            setCards((prev) =>
              prev.map((c) =>
                c.id === card.id ? { ...c, echarts_option: result.echarts_option, loading: false } : c,
              ),
            )
          } catch (e) {
            setCards((prev) => prev.map((c) => (c.id === card.id ? { ...c, loading: false } : c)))
            message.error(`联动筛选失败：${(e as Error).message}`)
          }
        }),
      )
    },
    [message],
  )

  const clearFilter = useCallback(() => {
    setCards((prev) =>
      prev.map((c) => ({ ...c, echarts_option: c.baseOption, loading: false })),
    )
    setFilterValue(null)
  }, [])

  const value = useMemo<DashboardContextValue>(
    () => ({
      cards,
      filterValue,
      addCard,
      removeCard,
      renameCard,
      updateLayout,
      clearAll,
      loadDemo,
      applyFilter,
      clearFilter,
    }),
    [cards, filterValue, addCard, removeCard, renameCard, updateLayout, clearAll, loadDemo, applyFilter, clearFilter],
  )

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>
}

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext)
  if (!ctx) throw new Error('useDashboard 必须在 DashboardProvider 内使用')
  return ctx
}
