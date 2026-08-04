import { Card, Empty, Typography } from 'antd'
import { Responsive, useContainerWidth } from 'react-grid-layout'
import type { Layout } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'

const GRID_LAYOUT: Layout = [
  { i: 'a', x: 0, y: 0, w: 6, h: 4, minW: 3, minH: 2 },
  { i: 'b', x: 6, y: 0, w: 6, h: 4, minW: 3, minH: 2 },
]

/**
 * 仪表盘：react-grid-layout v2 可拖拽缩放网格。
 * 当前为骨架，后续将接入「低代码 / AI 生成图表一键添加到仪表盘」。
 */
export default function DashboardPage() {
  const { width, containerRef, mounted } = useContainerWidth()

  return (
    <div>
      <Card size="small" style={{ marginBottom: 12 }}>
        <Typography.Text type="secondary">
          提示：拖拽卡片调整位置，拖动右下角调整大小。图表卡片接入将在后续迭代完成。
        </Typography.Text>
      </Card>
      <div ref={containerRef}>
        {mounted && (
          <Responsive
            width={width}
            layouts={{ lg: GRID_LAYOUT }}
            breakpoints={{ lg: 1200, md: 996, sm: 768 }}
            cols={{ lg: 12, md: 10, sm: 6 }}
            rowHeight={60}
            dragConfig={{ enabled: true }}
            resizeConfig={{ enabled: true }}
          >
            <div key="a">
              <Card style={{ height: '100%' }}>图表 A（占位）</Card>
            </div>
            <div key="b">
              <Card style={{ height: '100%' }}>图表 B（占位）</Card>
            </div>
          </Responsive>
        )}
      </div>
      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无图表，后续从低代码 / AI 助手添加" />
    </div>
  )
}
