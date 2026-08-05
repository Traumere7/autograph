/** 与后端 API 对应的 TypeScript 类型定义 */

export interface FieldSchema {
  name: string
  type: string
  role: 'dimension' | 'measure'
  missing: number
  cardinality: number
}

export interface DatasetMeta {
  dataset_id: string
  filename: string
  row_count: number
  column_count: number
  schema: FieldSchema[]
  created_at?: number
  source?: 'api' | 'file'
  source_url?: string
}

export interface ApiSource {
  id: string
  name: string
  description: string
  url: string
  params: Record<string, string>
  record_path?: string | null
  sample_name: string
}

export interface UploadResponse {
  code: number
  message: string
  data: DatasetMeta
}

export interface NLGenerateResult {
  title: string
  chart_type: string
  sql_executed: string
  echarts_option: Record<string, unknown>
}

export interface NLGenerateResponse {
  code: number
  data: NLGenerateResult
}

/** 用于 graphic-walker 的字段定义 */
export interface GWField {
  key: string
  fid: string
  name: string
  analyticType: 'dimension' | 'measure'
  semanticType: 'nominal' | 'ordinal' | 'temporal' | 'quantitative'
  computed?: boolean
}
