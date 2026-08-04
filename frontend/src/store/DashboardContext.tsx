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
  /** 交叉联动：点击某图表数据点，触发其他同数据集图表按该值重算 */
  applyFilter: (value: string, sourceId: string) => Promise<void>
  clearFilter: () => void
}

const STORAGE_KEY = 'autograph.dashboard.v1'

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
      applyFilter,
      clearFilter,
    }),
    [cards, filterValue, addCard, removeCard, renameCard, updateLayout, clearAll, applyFilter, clearFilter],
  )

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>
}

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext)
  if (!ctx) throw new Error('useDashboard 必须在 DashboardProvider 内使用')
  return ctx
}
