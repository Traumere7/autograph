/** 后端 REST API 客户端 */
import type { ApiSource, DatasetMeta, NLGenerateResponse, UploadResponse } from '../types'

const BASE = '/api'

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${url}`, options)
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const body = await res.json()
      detail = body.detail ?? detail
    } catch {
      /* ignore */
    }
    throw new Error(detail)
  }
  return res.json() as Promise<T>
}

/** 上传 CSV / XLSX / PARQUET 数据集 */
export async function uploadDataset(file: File): Promise<DatasetMeta> {
  const form = new FormData()
  form.append('file', file)
  const resp = await request<UploadResponse>('/dataset/upload', {
    method: 'POST',
    body: form,
  })
  return resp.data
}

/** 获取数据集列表（含完整元数据，可直接用于选择） */
export async function listDatasets(): Promise<DatasetMeta[]> {
  const resp = await request<{ code: number; data: DatasetMeta[] }>('/dataset/list')
  return resp.data
}

/** 删除数据集 */
export async function deleteDataset(datasetId: string): Promise<void> {
  await request<{ code: number }>(`/dataset/${datasetId}`, { method: 'DELETE' })
}

/** 获取内置公开 API 数据源预设 */
export async function listApiSources(): Promise<ApiSource[]> {
  const resp = await request<{ code: number; data: ApiSource[] }>('/dataset/sources')
  return resp.data
}

/** 从公开 API 数据源导入数据集 */
export async function importUrl(
  url: string,
  params: Record<string, string>,
  name?: string,
  maxRows = 50000,
  recordPath?: string,
): Promise<DatasetMeta> {
  const resp = await request<UploadResponse>('/dataset/import-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url,
      params,
      name,
      max_rows: maxRows,
      record_path: recordPath ?? null,
    }),
  })
  return resp.data
}

/** 获取该数据集的自然语言查询示例（AI 助手页一键示例） */
export async function fetchSuggestions(datasetId: string): Promise<string[]> {
  const resp = await request<{ code: number; data: string[] }>(
    `/dataset/suggestions/${datasetId}`,
  )
  return resp.data
}

/** 获取数据集前 N 行预览 */
export async function fetchPreview(datasetId: string, limit = 100): Promise<Record<string, unknown>[]> {
  const resp = await request<{
    code: number
    data: { schema: unknown[]; preview: Record<string, unknown>[] }
  }>(`/dataset/preview/${datasetId}?limit=${limit}`)
  return resp.data.preview
}

/** 拉取数据集行数据（低代码构建器使用，抽样上限 20000 行） */
export async function fetchDataRows(datasetId: string, limit = 5000): Promise<Record<string, unknown>[]> {
  const resp = await request<{ code: number; data: Record<string, unknown>[] }>(
    `/dataset/data/${datasetId}?limit=${limit}`,
  )
  return resp.data
}

/** 自然语言生成 ECharts 配置 */
export async function generateVis(datasetId: string, query: string): Promise<NLGenerateResponse['data']> {
  const resp = await request<NLGenerateResponse>('/vis/generate-nl', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataset_id: datasetId, query }),
  })
  return resp.data
}

export interface StreamHandlers {
  onStage?: (stage: string, message: string) => void
  onToken?: (stream: 'sql' | 'chart', token: string) => void
  onSqlOk?: (sql: string, rowCount: number) => void
  onDone?: (result: NLGenerateResponse['data']) => void
  onError?: (message: string) => void
}

export function handleSseFrame(raw: string, h: StreamHandlers) {
  let event = 'message'
  let data = ''
  for (const line of raw.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) data += (data ? '\n' : '') + line.slice(5).trim()
  }
  if (!data) return
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(data) as Record<string, unknown>
  } catch {
    return
  }
  switch (event) {
    case 'stage':
      h.onStage?.(String(payload.stage ?? ''), String(payload.message ?? ''))
      break
    case 'token':
      h.onToken?.(payload.stream === 'chart' ? 'chart' : 'sql', String(payload.token ?? ''))
      break
    case 'sql_ok':
      h.onSqlOk?.(String(payload.sql ?? ''), Number(payload.row_count ?? 0))
      break
    case 'done':
      h.onDone?.(payload.data as NLGenerateResponse['data'])
      break
    case 'error':
      h.onError?.(String(payload.message ?? '未知错误'))
      break
    default:
      break
  }
}

/** SSE 流式出图：打字机效果展示 SQL 与图表配置生成过程 */
export async function streamGenerateVis(
  datasetId: string,
  query: string,
  handlers: StreamHandlers,
): Promise<void> {
  const res = await fetch(`${BASE}/vis/generate-nl-stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataset_id: datasetId, query }),
  })
  if (!res.ok || !res.body) {
    let detail = `HTTP ${res.status}`
    try {
      const b = await res.json()
      detail = b.detail ?? detail
    } catch {
      /* ignore */
    }
    handlers.onError?.(detail)
    return
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let idx: number
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const raw = buffer.slice(0, idx)
        buffer = buffer.slice(idx + 2)
        handleSseFrame(raw, handlers)
      }
    }
  } catch (e) {
    handlers.onError?.((e as Error).message)
  }
}

/** 后端健康检查 */
export async function healthCheck(): Promise<boolean> {
  try {
    const resp = await request<{ status: string }>('/health')
    return resp.status === 'ok'
  } catch {
    return false
  }
}
