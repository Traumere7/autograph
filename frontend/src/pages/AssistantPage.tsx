import { useEffect, useState } from 'react'
import { Alert, Button, Card, Empty, Input, Space, Spin, Tag, Typography } from 'antd'
import { AppstoreAddOutlined, ClearOutlined, SendOutlined } from '@ant-design/icons'
import ReactECharts from 'echarts-for-react'
import type { DatasetMeta, NLGenerateResult } from '../types'
import { fetchSuggestions, streamGenerateVis } from '../api/client'
import { useDashboard } from '../store/DashboardContext'

interface Props {
  dataset: DatasetMeta | null
}

interface HistoryItem {
  id: string
  query: string
  stage?: string
  stageMsg?: string
  sql?: string
  rowCount?: number
  result?: NLGenerateResult
  error?: string
}

const STAGE_LABEL: Record<string, string> = {
  sql: '生成 SQL',
  fix: '自动修复',
  chart: '生成图表',
  done: '完成',
  error: '失败',
}

let seq = 0

export default function AssistantPage({ dataset }: Props) {
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [examples, setExamples] = useState<string[]>([])
  const [examplesLoading, setExamplesLoading] = useState(false)
  const { addCard } = useDashboard()

  // 切换数据集时，加载该数据集专属的查询示例（后端生成并缓存）
  useEffect(() => {
    const dsid = dataset?.dataset_id
    if (!dsid) {
      setExamples([])
      return
    }
    let cancelled = false
    setExamplesLoading(true)
    fetchSuggestions(dsid)
      .then((list) => {
        if (!cancelled) setExamples(list)
      })
      .catch(() => {
        if (!cancelled) setExamples([])
      })
      .finally(() => {
        if (!cancelled) setExamplesLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [dataset?.dataset_id])

  const patchItem = (id: string, patch: Partial<HistoryItem>) => {
    setHistory((h) => h.map((x) => (x.id === id ? { ...x, ...patch } : x)))
  }
  const appendSqlToken = (id: string, token: string) => {
    setHistory((h) => h.map((x) => (x.id === id ? { ...x, sql: (x.sql ?? '') + token } : x)))
  }

  const handleGenerate = async (q?: string) => {
    const text = (q ?? query).trim()
    if (!dataset || !text) return
    setQuery('')
    setLoading(true)
    const id = `${Date.now()}_${seq++}`
    setHistory((h) => [{ id, query: text }, ...h])
    try {
      await streamGenerateVis(dataset.dataset_id, text, {
        onStage: (stage, message) => patchItem(id, { stage, stageMsg: message }),
        onToken: (stream, token) => {
          if (stream === 'sql') appendSqlToken(id, token)
        },
        onSqlOk: (sql, rowCount) => patchItem(id, { sql, rowCount }),
        onDone: (result) => patchItem(id, { result, stage: 'done', stageMsg: '图表已生成' }),
        onError: (message) => patchItem(id, { error: message, stage: 'error' }),
      })
    } catch (e) {
      patchItem(id, { error: (e as Error).message, stage: 'error' })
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
        {examplesLoading ? (
          <Spin size="small" style={{ marginRight: 8 }} />
        ) : (
          examples.map((ex) => (
            <Button key={ex} size="small" onClick={() => setQuery(ex)} disabled={!dataset}>
              {ex}
            </Button>
          ))
        )}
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
            <div style={{ marginTop: 8 }}>
              <Space size={6}>
                {item.stage && (
                  <Tag color={item.stage === 'fix' ? 'orange' : item.stage === 'error' ? 'red' : 'blue'}>
                    {STAGE_LABEL[item.stage] ?? item.stage}
                  </Tag>
                )}
                {item.stageMsg && <Typography.Text type="secondary">{item.stageMsg}</Typography.Text>}
                {item.stage !== 'done' && <Spin size="small" />}
              </Space>
              {item.sql !== undefined && (
                <pre
                  style={{
                    background: '#f6f8fa',
                    padding: 8,
                    borderRadius: 6,
                    marginTop: 8,
                    fontSize: 12,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all',
                    maxHeight: 200,
                    overflow: 'auto',
                    fontFamily: 'Consolas, Menlo, monospace',
                  }}
                >
                  {item.sql}
                  {item.stage === 'sql' ? '▍' : ''}
                </pre>
              )}
              {item.rowCount !== undefined && (
                <Typography.Text type="success">✓ 查询返回 {item.rowCount} 行</Typography.Text>
              )}
            </div>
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
