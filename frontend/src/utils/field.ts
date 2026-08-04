import type { IMutField, ISemanticType } from '@kanaries/graphic-walker'
import type { FieldSchema } from '../types'

const NUMERIC_TYPES = new Set([
  'DOUBLE', 'FLOAT', 'REAL', 'DECIMAL',
  'BIGINT', 'INTEGER', 'SMALLINT', 'TINYINT', 'HUGEINT', 'UBIGINT',
])

function semanticType(type: string): ISemanticType {
  const upper = type.toUpperCase()
  if (upper.includes('DATE') || upper.includes('TIME')) return 'temporal'
  if (NUMERIC_TYPES.has(upper)) return 'quantitative'
  return 'nominal'
}

/** 后端 Schema 字段 → graphic-walker 字段定义 */
export function schemaToGWFields(schema: FieldSchema[]): IMutField[] {
  return schema.map((f) => ({
    fid: f.name,
    name: f.name,
    semanticType: semanticType(f.type),
    analyticType: f.role === 'measure' ? 'measure' : 'dimension',
  }))
}
