import { useCallback, useEffect, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Popconfirm,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
  Upload,
} from 'antd'
import { DeleteOutlined, DownloadOutlined, InboxOutlined, ReloadOutlined } from '@ant-design/icons'
import type { ApiSource, DatasetMeta, FieldSchema } from '../types'
import {
  deleteDataset,
  fetchPreview,
  importUrl,
  listApiSources,
  listDatasets,
  uploadDataset,
} from '../api/client'

const { Dragger } = Upload
const { Title, Text } = Typography

interface Props {
  onSelect: (d: DatasetMeta | null) => void
}

const SCHEMA_COLUMNS = [
  { title: '字段名', dataIndex: 'name', key: 'name' },
  { title: '类型', dataIndex: 'type', key: 'type', render: (v: string) => <Tag>{v}</Tag> },
  {
    title: '角色',
    dataIndex: 'role',
    key: 'role',
    render: (v: string) => (v === 'measure' ? <Tag color="blue">度量</Tag> : <Tag>维度</Tag>),
  },
  {
    title: '缺失率',
    dataIndex: 'missing',
    key: 'missing',
    render: (v: number) => `${(v * 100).toFixed(2)}%`,
  },
  { title: '基数', dataIndex: 'cardinality', key: 'cardinality' },
]

export default function DataPage({ onSelect }: Props) {
  const [datasets, setDatasets] = useState<DatasetMeta[]>([])
  const [selected, setSelected] = useState<DatasetMeta | null>(null)
  const [preview, setPreview] = useState<Record<string, unknown>[]>([])
  const [previewLoading, setPreviewLoading] = useState(false)
  const [error, setError] = useState('')

  // 公开 API 数据源导入
  const [apiSources, setApiSources] = useState<ApiSource[]>([])
  const [apiPreset, setApiPreset] = useState<string | undefined>()
  const [customUrl, setCustomUrl] = useState('')
  const [apiName, setApiName] = useState('')
  const [apiImporting, setApiImporting] = useState(false)
  const [apiError, setApiError] = useState('')

  const refresh = useCallback(async () => {
    try {
      setDatasets(await listDatasets())
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    listApiSources()
      .then(setApiSources)
      .catch(() => setApiSources([]))
  }, [])

  // 选中数据集后拉取前 100 行预览
  useEffect(() => {
    if (!selected) {
      setPreview([])
      return
    }
    setPreviewLoading(true)
    fetchPreview(selected.dataset_id, 100)
      .then((rows) => setPreview(rows.map((r, i) => ({ ...r, __key: i }))))
      .catch(() => setPreview([]))
      .finally(() => setPreviewLoading(false))
  }, [selected])

  const handleUpload = async (file: File) => {
    setError('')
    try {
      const meta = await uploadDataset(file)
      setSelected(meta)
      onSelect(meta)
      void refresh()
    } catch (e) {
      setError((e as Error).message)
    }
    return false // 阻止 antd Upload 默认上传行为
  }

  const handleSelect = (meta: DatasetMeta) => {
    setError('')
    setSelected(meta)
    onSelect(meta)
  }

  const handleDelete = async (meta: DatasetMeta) => {
    setError('')
    try {
      await deleteDataset(meta.dataset_id)
      if (selected?.dataset_id === meta.dataset_id) {
        setSelected(null)
        onSelect(null)
      }
      void refresh()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const handleApiImport = async () => {
    const preset = apiSources.find((s) => s.id === apiPreset)
    const url = customUrl.trim() || preset?.url
    if (!url) {
      setApiError('请选择预设数据源或填写 API 地址')
      return
    }
    setApiError('')
    setApiImporting(true)
    try {
      const meta = await importUrl(
        url,
        preset?.params ?? {},
        apiName.trim() || preset?.sample_name || undefined,
        50000,
        preset?.record_path ?? undefined,
      )
      setSelected(meta)
      onSelect(meta)
      void refresh()
      setCustomUrl('')
      setApiName('')
      setApiPreset(undefined)
    } catch (e) {
      setApiError((e as Error).message)
    } finally {
      setApiImporting(false)
    }
  }

  const previewColumns = selected
    ? selected.schema.map((f: FieldSchema) => ({
        title: `${f.name} (${f.type})`,
        dataIndex: f.name,
        key: f.name,
        ellipsis: true,
        width: 180,
      }))
    : []

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Card>
        <Title level={5}>上传数据集</Title>
        <Dragger
          accept=".csv,.xlsx,.xls,.parquet"
          showUploadList={false}
          beforeUpload={(file) => handleUpload(file as unknown as File)}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined />
          </p>
          <p className="ant-upload-text">点击或拖拽文件到此处上传</p>
          <p className="ant-upload-hint">支持 CSV / XLSX / PARQUET（≤50MB），后端自动识别编码与字段类型</p>
        </Dragger>
        {error && <Alert type="error" title={error} showIcon style={{ marginTop: 12 }} />}
      </Card>

      <Card title="从公开 API 导入数据集">
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Text type="secondary">
            拉取公开数据源（如气象、宏观经济等）生成数据集，免费无需 Key；也可直接填写任意公开 API 地址。
          </Text>
          <Select
            style={{ width: '100%' }}
            placeholder="选择预设数据源（可选）"
            value={apiPreset}
            onChange={setApiPreset}
            allowClear
            options={apiSources.map((s) => ({
              value: s.id,
              label: `${s.name}（${s.description}）`,
            }))}
          />
          <Input
            placeholder="或直接填写公开 API URL（如 https://api.example.com/v1/data）"
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
          />
          <Input
            placeholder="数据集名称（可选，默认取源名称）"
            value={apiName}
            onChange={(e) => setApiName(e.target.value)}
          />
          <Button
            type="primary"
            icon={<DownloadOutlined />}
            loading={apiImporting}
            onClick={() => void handleApiImport()}
            disabled={!apiPreset && !customUrl.trim()}
          >
            拉取并导入
          </Button>
          {apiError && <Alert type="error" title={apiError} showIcon />}
        </Space>
      </Card>

      <Card
        title="已加载数据集"
        extra={
          <Button size="small" icon={<ReloadOutlined />} onClick={() => void refresh()}>
            刷新
          </Button>
        }
      >
        {datasets.length === 0 ? (
          <Empty description="暂无数据集" />
        ) : (
          <Table<DatasetMeta>
            rowKey="dataset_id"
            size="small"
            pagination={false}
            dataSource={datasets}
            rowClassName={(r) => (selected?.dataset_id === r.dataset_id ? 'ant-table-row-selected' : '')}
            columns={[
              { title: '数据集 ID', dataIndex: 'dataset_id', key: 'dataset_id' },
              { title: '文件名', dataIndex: 'filename', key: 'filename' },
              {
                title: '来源',
                dataIndex: 'source',
                key: 'source',
                render: (v?: string) =>
                  v === 'api' ? <Tag color="green">API</Tag> : <Tag>文件</Tag>,
              },
              { title: '行数', dataIndex: 'row_count', key: 'row_count' },
              { title: '列数', dataIndex: 'column_count', key: 'column_count' },
              {
                title: '操作',
                key: 'action',
                width: 150,
                render: (_, record) => (
                  <Space size={4}>
                    <Button
                      size="small"
                      type={selected?.dataset_id === record.dataset_id ? 'primary' : 'default'}
                      onClick={() => handleSelect(record)}
                    >
                      使用
                    </Button>
                    <Popconfirm
                      title="确定删除该数据集？"
                      okText="删除"
                      cancelText="取消"
                      onConfirm={() => void handleDelete(record)}
                    >
                      <Button size="small" danger icon={<DeleteOutlined />}>
                        删除
                      </Button>
                    </Popconfirm>
                  </Space>
                ),
              },
            ]}
          />
        )}
      </Card>

      {selected && (
        <Card title={`数据集结构：${selected.filename}`}>
          <Text type="secondary">
            {selected.row_count} 行 × {selected.column_count} 列
          </Text>
          <Table<FieldSchema>
            rowKey="name"
            size="small"
            style={{ marginTop: 12 }}
            dataSource={selected.schema}
            columns={SCHEMA_COLUMNS}
            pagination={false}
          />
          <Title level={5} style={{ marginTop: 16 }}>
            数据预览（前 100 行）
          </Title>
          {previewLoading ? (
            <Spin />
          ) : preview.length === 0 ? (
            <Empty description="暂无预览数据" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : (
            <Table
              rowKey="__key"
              size="small"
              scroll={{ x: 'max-content' }}
              dataSource={preview}
              columns={previewColumns}
              pagination={false}
            />
          )}
        </Card>
      )}
    </Space>
  )
}
