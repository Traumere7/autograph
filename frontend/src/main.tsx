import React from 'react'
import ReactDOM from 'react-dom/client'
import { App as AntApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import App from './App'
import { DashboardProvider } from './store/DashboardContext'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfigProvider
      locale={zhCN}
      theme={{
        token: {
          colorPrimary: '#2f54eb',
          borderRadius: 6,
        },
      }}
    >
      <AntApp>
        <DashboardProvider>
          <App />
        </DashboardProvider>
      </AntApp>
    </ConfigProvider>
  </React.StrictMode>,
)
