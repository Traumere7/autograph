import { useEffect, useState } from 'react'
import { Alert, Card, Empty, Spin } from 'antd'
import { GraphicWalker } from '@kanaries/graphic-walker'
import type { IRow, IMutField } from '@kanaries/graphic-walker'
import '@kanaries/graphic-walker/dist/style.css'
import type { DatasetMeta } from '../types'
import { schemaToGWFields } from '../utils/field'
import { fetchDataRows } from '../api/client'

interface Props {
  dataset: DatasetMeta | null
}

/**
 * 低代码拖拽构建器：基于 @kanaries/graphic-walker。
 * 说明：GW 需要将数据加载到浏览器端，当前拉取抽样样本（上限 5000 行）。
 * 中文界面：index.html 已设置 localStorage['i18nextLng']=zh-CN，GW 内置语言探测器自动切换。
 */
export default function BuilderPage({ dataset }: Props) {
  const [rows, setRows] = useState<IRow[]>([])
  const [fields, setFields] = useState<IMutField[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!dataset) {
      setRows([])
      setFields([])
      return
    }
    setLoading(true)
    setError('')
    fetchDataRows(dataset.dataset_id, 5000)
      .then((r) => {
        setRows(r)
        setFields(schemaToGWFields(dataset.schema))
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false))
  }, [dataset])

  if (!dataset) {
    return <Empty description="请先在【数据接入】页上传并选择数据集" style={{ marginTop: 80 }} />
  }
  if (loading) {
    return (
      <Card style={{ height: '100%' }}>
        <Spin description="加载数据…" style={{ display: 'block', marginTop: 80 }} />
      </Card>
    )
  }
  if (error) {
    return <Alert type="error" title={error} showIcon />
  }

  return (
    <div style={{ height: '100%' }}>
      <GraphicWalker
        key={dataset.dataset_id}
        data={rows}
        fields={fields}
        keepAlive={dataset.dataset_id}
        i18nLang="zh-CN"
      />
    </div>
  )
}
