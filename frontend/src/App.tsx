import { useState } from 'react'
import { Layout, Menu } from 'antd'
import {
  CloudUploadOutlined,
  DragOutlined,
  RobotOutlined,
  DashboardOutlined,
} from '@ant-design/icons'
import DataPage from './pages/DataPage'
import BuilderPage from './pages/BuilderPage'
import AssistantPage from './pages/AssistantPage'
import DashboardPage from './pages/DashboardPage'
import type { DatasetMeta } from './types'

const { Header, Sider, Content } = Layout

type PageKey = 'data' | 'builder' | 'assistant' | 'dashboard'

const MENU_ITEMS = [
  { key: 'data', icon: <CloudUploadOutlined />, label: '数据接入' },
  { key: 'builder', icon: <DragOutlined />, label: '低代码构建' },
  { key: 'assistant', icon: <RobotOutlined />, label: 'AI 助手' },
  { key: 'dashboard', icon: <DashboardOutlined />, label: '仪表盘' },
]

export default function App() {
  const [page, setPage] = useState<PageKey>('data')
  const [currentDataset, setCurrentDataset] = useState<DatasetMeta | null>(null)

  return (
    <Layout style={{ height: '100vh' }}>
      <Sider width={200} theme="dark">
        <div
          style={{
            height: 48,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            fontWeight: 600,
            fontSize: 16,
            letterSpacing: 1,
          }}
        >
          AutoGraph
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[page]}
          items={MENU_ITEMS}
          onClick={({ key }) => setPage(key as PageKey)}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            background: '#fff',
            padding: '0 24px',
            display: 'flex',
            alignItems: 'center',
            boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
          }}
        >
          <span style={{ fontSize: 15, fontWeight: 600 }}>
            {currentDataset ? `当前数据集：${currentDataset.filename}（${currentDataset.row_count} 行）` : '未选择数据集'}
          </span>
        </Header>
        <Content style={{ padding: 16, overflow: 'auto' }}>
          {page === 'data' && <DataPage onSelect={setCurrentDataset} />}
          {page === 'builder' && <BuilderPage dataset={currentDataset} />}
          {page === 'assistant' && <AssistantPage dataset={currentDataset} />}
          {page === 'dashboard' && <DashboardPage />}
        </Content>
      </Layout>
    </Layout>
  )
}
