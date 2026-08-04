import { useState } from 'react'
import { Alert, Button, Card, Empty, Input, Space, Spin, Typography } from 'antd'
import { AppstoreAddOutlined, ClearOutlined, SendOutlined } from '@ant-design/icons'
import ReactECharts from 'echarts-for-react'
import type { DatasetMeta, NLGenerateResult } from '../types'
import { generateVis } from '../api/client'
import { useDashboard } from '../store/DashboardContext'

interface Props {
  dataset: DatasetMeta | null
}

interface HistoryItem {
  id: string
  query: string
  result?: NLGenerateResult
  error?: string
}

const EXAMPLES = [
  '按月份展示销售额趋势',
  '对比不同地区的利润分布',
  '统计各产品类别的销量占比',
]

let seq = 0

export default function AssistantPage({ dataset }: Props) {
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const { addCard } = useDashboard()

  const handleGenerate = async (q?: string) => {
    const text = (q ?? query).trim()
    if (!dataset || !text) return
    setQuery('')
    setLoading(true)
    const id = `${Date.now()}_${seq++}`
    setHistory((h) => [{ id, query: text }, ...h])
    try {
      const result = await generateVis(dataset.dataset_id, text)
      setHistory((h) => h.map((x) => (x.id === id ? { ...x, result } : x)))
    } catch (e) {
      setHistory((h) => h.map((x) => (x.id === id ? { ...x, error: (e as Error).message } : x)))
    } finally {
      setLoading(false)
    }
  }

  const clearHistory = () => setHistory([])

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      {!dataset && <Alert type="warning" title="请先在【数据接入】页上传并选择数据集" showIcon />}

      <Space.Compact style={{ width: '100%' }}>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onPressEnter={() => void handleGenerate()}
          placeholder="用自然语言描述你想看的图，例如：按月份展示华东地区的销售额趋势"
          disabled={!dataset}
          size="large"
        />
        <Button
          type="primary"
          size="large"
          icon={<SendOutlined />}
          loading={loading}
          disabled={!dataset || !query.trim()}
          onClick={() => void handleGenerate()}
        >
          生成图表
        </Button>
      </Space.Compact>

      <Space size={[8, 8]} wrap>
        {EXAMPLES.map((ex) => (
          <Button key={ex} size="small" onClick={() => setQuery(ex)} disabled={!dataset}>
            {ex}
          </Button>
        ))}
        {history.length > 0 && (
          <Button size="small" icon={<ClearOutlined />} onClick={clearHistory}>
            清空历史
          </Button>
        )}
      </Space>

      {history.length === 0 && (
        <Empty
          description="输入一句自然语言，或点击上方示例开始"
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          style={{ marginTop: 40 }}
        />
      )}

      {history.map((item) => (
        <Card key={item.id} style={{ width: '100%' }}>
          <Typography.Text strong>Q：{item.query}</Typography.Text>
          {!item.result && !item.error && (
            <Spin style={{ display: 'block', margin: '24px auto' }} description="AI 正在生成…" />
          )}
          {item.error && <Alert type="error" title={item.error} showIcon style={{ marginTop: 8 }} />}
          {item.result && (
            <>
              <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: '8px 0' }}>
                执行 SQL：<code>{item.result.sql_executed}</code>
              </Typography.Paragraph>
              <Button
                size="small"
                icon={<AppstoreAddOutlined />}
                style={{ marginBottom: 8 }}
                onClick={() =>
                  addCard({
                    title: item.result!.title,
                    chart_type: item.result!.chart_type,
                    dataset_id: dataset?.dataset_id,
                    query: item.query,
                    baseOption: item.result!.echarts_option,
                    echarts_option: item.result!.echarts_option,
                    layout: { x: 0, y: 0, w: 6, h: 4 },
                  })
                }
              >
                加入仪表盘
              </Button>
              <ReactECharts option={item.result.echarts_option} style={{ height: 380 }} notMerge />
            </>
          )}
        </Card>
      ))}
    </Space>
  )
}
