import { useRef } from 'react'
import { Button, Card, Empty, Popconfirm, Space, Tag, Typography } from 'antd'
import { ClearOutlined, FileImageOutlined, FilePdfOutlined, FilterOutlined, PlayCircleOutlined } from '@ant-design/icons'
import { Responsive, useContainerWidth } from 'react-grid-layout'
import type { Layout } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import { useDashboard } from '../store/DashboardContext'
import ChartCard from '../components/ChartCard'
import { exportDashboardToPng, exportElementToPdf, timestampedName } from '../utils/export'

/**
 * 仪表盘：react-grid-layout v2 可拖拽缩放网格 + 导出 + 交叉联动。
 */
export default function DashboardPage() {
  const { cards, clearAll, updateLayout, filterValue, clearFilter, loadDemo } = useDashboard()
  const { width, containerRef, mounted } = useContainerWidth()
  const gridRef = useRef<HTMLDivElement>(null)

  const layout: Layout = cards.map((c) => ({ i: c.id, ...c.layout }))

  const handleLayoutChange = (current: Layout) => {
    for (const item of current) {
      updateLayout(item.i, { x: item.x, y: item.y, w: item.w, h: item.h })
    }
  }

  const handleExportPng = () => {
    if (gridRef.current) void exportDashboardToPng(gridRef.current, timestampedName('dashboard', 'png'))
  }
  const handleExportPdf = () => {
    if (gridRef.current) void exportElementToPdf(gridRef.current, timestampedName('dashboard', 'pdf'))
  }

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Card size="small">
        <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
          <Space>
            <Typography.Text type="secondary">
              共 {cards.length} 个图表 · 拖拽调整位置，右下角调整大小，点击数据点触发联动筛选
            </Typography.Text>
            {filterValue && (
              <Tag color="processing" icon={<FilterOutlined />} closable onClose={clearFilter}>
                筛选：{filterValue}
              </Tag>
            )}
          </Space>
          <Space wrap>
            <Button size="small" icon={<PlayCircleOutlined />} onClick={loadDemo}>
              载入演示
            </Button>
            <Button
              size="small"
              icon={<FileImageOutlined />}
              disabled={cards.length === 0}
              onClick={handleExportPng}
            >
              导出 PNG
            </Button>
            <Button
              size="small"
              icon={<FilePdfOutlined />}
              disabled={cards.length === 0}
              onClick={handleExportPdf}
            >
              导出 PDF
            </Button>
            <Popconfirm
              title="清空看板所有图表？"
              okText="清空"
              cancelText="取消"
              disabled={cards.length === 0}
              onConfirm={clearAll}
            >
              <Button size="small" danger icon={<ClearOutlined />} disabled={cards.length === 0}>
                清空看板
              </Button>
            </Popconfirm>
          </Space>
        </Space>
      </Card>

      {cards.length === 0 ? (
        <Empty
          description="暂无图表，到【AI 助手】生成图表后点击「加入仪表盘」"
          style={{ marginTop: 60 }}
        />
      ) : (
        <div ref={gridRef} style={{ background: '#fff', padding: 12, borderRadius: 8, minHeight: 300 }}>
          <div ref={containerRef}>
            {mounted && (
              <Responsive
                width={width}
                layouts={{ lg: layout }}
                breakpoints={{ lg: 1200, md: 996, sm: 768 }}
                cols={{ lg: 12, md: 10, sm: 6 }}
                rowHeight={60}
                margin={[12, 12]}
                dragConfig={{ enabled: true }}
                resizeConfig={{ enabled: true }}
                onLayoutChange={handleLayoutChange}
              >
                {cards.map((card) => (
                  <div key={card.id} data-card-id={card.id}>
                    <ChartCard card={card} />
                  </div>
                ))}
              </Responsive>
            )}
          </div>
        </div>
      )}
    </Space>
  )
}
