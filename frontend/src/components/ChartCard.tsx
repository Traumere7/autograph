import { useEffect, useRef, useState } from 'react'
import { Button, Card, Input, Popconfirm, Space, Spin, Tag, Tooltip, Typography } from 'antd'
import { DeleteOutlined, DownloadOutlined, EditOutlined } from '@ant-design/icons'
import ReactECharts from 'echarts-for-react'
import type { DashboardCard } from '../store/DashboardContext'
import { useDashboard } from '../store/DashboardContext'
import { registerChartCapture } from '../utils/chartRegistry'
import { downloadDataUrl, timestampedName } from '../utils/export'

interface Props {
  card: DashboardCard
}

/**
 * 看板图表卡片：渲染 ECharts、单卡导出纯净 PNG、删除/重命名、点击数据点触发联动筛选。
 */
export default function ChartCard({ card }: Props) {
  const { removeCard, renameCard, applyFilter } = useDashboard()
  const echartsRef = useRef<ReactECharts>(null)
  const [editing, setEditing] = useState(false)
  const [titleDraft, setTitleDraft] = useState(card.title)

  // 网格尺寸变化时让 ECharts 重新测量容器
  useEffect(() => {
    echartsRef.current?.getEchartsInstance()?.resize()
  }, [card.layout.w, card.layout.h])

  // 注册“纯净截图”回调供整板导出使用（无按钮、无悬浮 tooltip）
  useEffect(() => {
    const unregister = registerChartCapture(card.id, () => {
      const inst = echartsRef.current?.getEchartsInstance()
      if (!inst) return ''
      try {
        inst.dispatchAction({ type: 'hideTip' })
      } catch {
        /* ignore */
      }
      try {
        inst.dispatchAction({ type: 'downplay' })
      } catch {
        /* ignore */
      }
      return inst.getDataURL({ pixelRatio: 3, backgroundColor: '#ffffff' })
    })
    return unregister
  }, [card.id])

  const startEdit = () => {
    setTitleDraft(card.title)
    setEditing(true)
  }
  const commitEdit = () => {
    const t = titleDraft.trim()
    if (t) renameCard(card.id, t)
    setEditing(false)
  }

  const onEvents = {
    click: (params: unknown) => {
      const name = (params as { name?: unknown })?.name
      if (typeof name === 'string' && name) {
        void applyFilter(name, card.id)
      }
    },
  }

  const handleExportPng = () => {
    const inst = echartsRef.current?.getEchartsInstance()
    if (!inst) return
    try {
      inst.dispatchAction({ type: 'hideTip' })
    } catch {
      /* ignore */
    }
    try {
      inst.dispatchAction({ type: 'downplay' })
    } catch {
      /* ignore */
    }
    const url = inst.getDataURL({ pixelRatio: 3, backgroundColor: '#ffffff' })
    downloadDataUrl(url, timestampedName(card.title, 'png'))
  }

  return (
    <Card
      size="small"
      style={{ height: '100%', display: 'flex', flexDirection: 'column' }}
      styles={{ body: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 8 } }}
      title={
        editing ? (
          <Input
            size="small"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onPressEnter={commitEdit}
            onBlur={commitEdit}
            autoFocus
          />
        ) : (
          <Typography.Text ellipsis style={{ maxWidth: 220 }} title={card.title}>
            {card.title}
          </Typography.Text>
        )
      }
      extra={
        <Space size={2}>
          <Tag style={{ marginInlineEnd: 0 }}>{card.chart_type}</Tag>
          <Tooltip title="重命名">
            <Button size="small" type="text" icon={<EditOutlined />} onClick={startEdit} />
          </Tooltip>
          <Tooltip title="导出 PNG">
            <Button size="small" type="text" icon={<DownloadOutlined />} onClick={handleExportPng} />
          </Tooltip>
          <Popconfirm
            title="从看板移除该图表？"
            okText="移除"
            cancelText="取消"
            onConfirm={() => removeCard(card.id)}
          >
            <Button size="small" type="text" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      }
    >
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {card.loading && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(255,255,255,0.65)',
              borderRadius: 8,
            }}
          >
            <Spin description="联动筛选重算中…" />
          </div>
        )}
        <ReactECharts
          ref={echartsRef}
          option={card.echarts_option}
          onEvents={onEvents}
          style={{ height: '100%', minHeight: 160 }}
          notMerge
        />
      </div>
    </Card>
  )
}
