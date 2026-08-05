/** client.ts 的 SSE 帧解析纯函数单测（不依赖 fetch）。 */
import { describe, expect, it, vi } from 'vitest'
import { handleSseFrame } from './client'
import type { StreamHandlers } from './client'

describe('handleSseFrame', () => {
  it('解析 stage 事件', () => {
    const h: StreamHandlers = { onStage: vi.fn() }
    handleSseFrame('event: stage\ndata: {"stage":"sql","message":"正在生成 SQL 查询…"}', h)
    expect(h.onStage).toHaveBeenCalledWith('sql', '正在生成 SQL 查询…')
  })

  it('解析 token 事件并区分 sql / chart 流', () => {
    const h: StreamHandlers = { onToken: vi.fn() }
    handleSseFrame('event: token\ndata: {"stream":"sql","token":"SELECT"}', h)
    expect(h.onToken).toHaveBeenCalledWith('sql', 'SELECT')
    handleSseFrame('event: token\ndata: {"stream":"chart","token":"{"}', h)
    expect(h.onToken).toHaveBeenCalledWith('chart', '{')
  })

  it('解析 sql_ok / done / error 事件', () => {
    const h: StreamHandlers = { onSqlOk: vi.fn(), onDone: vi.fn(), onError: vi.fn() }
    handleSseFrame('event: sql_ok\ndata: {"sql":"SELECT 1","row_count":3}', h)
    expect(h.onSqlOk).toHaveBeenCalledWith('SELECT 1', 3)
    handleSseFrame('event: done\ndata: {"data":{"title":"趋势图"}}', h)
    expect(h.onDone).toHaveBeenCalledWith({ title: '趋势图' })
    handleSseFrame('event: error\ndata: {"message":"生成失败"}', h)
    expect(h.onError).toHaveBeenCalledWith('生成失败')
  })

  it('忽略无 data 或非法 JSON 的帧', () => {
    const h: StreamHandlers = { onStage: vi.fn(), onToken: vi.fn() }
    handleSseFrame('event: stage\ndata:', h)
    handleSseFrame('data: not-json', h)
    expect(h.onStage).not.toHaveBeenCalled()
    expect(h.onToken).not.toHaveBeenCalled()
  })
})
