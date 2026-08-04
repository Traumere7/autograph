/** 后端 REST API 客户端 */
import type { DatasetMeta, NLGenerateResponse, UploadResponse } from '../types'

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

/** 后端健康检查 */
export async function healthCheck(): Promise<boolean> {
  try {
    const resp = await request<{ status: string }>('/health')
    return resp.status === 'ok'
  } catch {
    return false
  }
}
