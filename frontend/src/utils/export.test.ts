/** export.ts 纯函数单测：时间戳文件名 / PDF 整图分页算法。 */
import { describe, expect, it } from 'vitest'
import { computePdfBands, timestampedName } from './export'
import type { ChartShot } from './export'

describe('timestampedName', () => {
  it('生成 base-YYYYMMDDHHmm.ext 格式', () => {
    const name = timestampedName('dashboard', 'pdf')
    expect(name).toMatch(/^dashboard-\d{12}\.pdf$/)
  })

  it('清洗非法字符并合并连续分隔符', () => {
    const name = timestampedName('a/b*c?d', 'png')
    expect(name).toMatch(/^a-b-c-d-\d{12}\.png$/)
  })

  it('空白 base 用 chart 兜底', () => {
    const name = timestampedName('   ', 'png')
    expect(name).toMatch(/^chart-\d{12}\.png$/)
  })
})

describe('computePdfBands', () => {
  const shot = (top: number, height: number): ChartShot => ({
    url: 'data',
    left: 0,
    top,
    width: 100,
    height,
  })

  it('总高不超页高时合并为一页', () => {
    const bands = computePdfBands([shot(0, 100), shot(120, 80)], 500)
    expect(bands.length).toBe(1)
    expect(bands[0].cards.length).toBe(2)
  })

  it('超出页高时按整图不截断分页', () => {
    const bands = computePdfBands([shot(0, 100), shot(400, 100)], 300)
    expect(bands.length).toBe(2)
    expect(bands[0].cards).toHaveLength(1)
    expect(bands[1].cards).toHaveLength(1)
  })

  it('按 top 排序并过滤高度为 0 的图表', () => {
    const bands = computePdfBands([shot(200, 50), shot(0, 0), shot(0, 50)], 300)
    expect(bands).toHaveLength(1)
    expect(bands[0].cards).toHaveLength(2)
  })
})
