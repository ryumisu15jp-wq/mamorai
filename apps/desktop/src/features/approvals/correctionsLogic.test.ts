import { describe, expect, it } from 'vitest'
import type { CorrectionItem } from './correctionsApi.js'
import { approveLabel, flowOf, queueSummary, stageOf, titleOf } from './correctionsLogic.js'

const c = (o: Partial<CorrectionItem>): CorrectionItem => ({
  id: 'x', staff_no: '1', name: '架空', site_name: '架空現場', work_date: '2026-12-04', type: 'offduty', current_hm: '17:05', requested_hm: '17:35', reason: 'r',
  status: 'pending_lead', created_at: '2026-12-05T01:00:00Z', lead_by: null, lead_at: null, lead_note: null, hq_by: null, hq_at: null, hq_note: null,
  can_lead: true, can_hq: false, ...o,
})

describe('correctionsLogic', () => {
  it('見出し: 訂正と押し忘れ', () => {
    expect(titleOf(c({}))).toBe('12/4 下番の訂正')
    expect(titleOf(c({ current_hm: null, type: 'onduty' }))).toBe('12/4 上番の押し忘れ')
  })
  it('できる段階とボタン: 本社は承認、現場責任者は確認して本社へ', () => {
    expect(stageOf(c({ can_hq: true, can_lead: false, status: 'pending_hq' }))).toBe('hq')
    expect(approveLabel(c({ can_hq: true, can_lead: false, status: 'pending_hq' }))).toBe('承認する')
    expect(stageOf(c({}))).toBe('lead')
    expect(approveLabel(c({}))).toBe('確認して本社へ回す')
    expect(stageOf(c({ can_lead: false }))).toBeNull()
  })
  it('確認の流れ', () => {
    expect(flowOf(c({})).map((s) => s.mark)).toEqual(['done', 'now', 'wait'])
    expect(flowOf(c({ status: 'pending_hq', lead_by: '現場責任者', lead_at: '2026-12-05T02:00:00Z' })).map((s) => s.mark)).toEqual(['done', 'done', 'now'])
    expect(flowOf(c({ status: 'rejected', lead_by: '現場責任者', lead_at: '2026-12-05T02:00:00Z' })).map((s) => s.mark)).toEqual(['done', 'ng', 'wait'])
    expect(flowOf(c({ status: 'rejected', lead_at: 'x', hq_at: '2026-12-06T02:00:00Z', hq_by: '本社' })).map((s) => s.mark)).toEqual(['done', 'done', 'ng'])
    expect(flowOf(c({ status: 'approved', lead_at: '2026-12-05T02:00:00Z', hq_at: '2026-12-06T02:00:00Z' })).map((s) => s.mark)).toEqual(['done', 'done', 'done'])
  })
  it('まとめ: 件数・最も古い日・現場責任者の確認済み', () => {
    const q = queueSummary([c({ created_at: '2026-12-08T01:00:00Z' }), c({ created_at: '2026-12-04T01:00:00Z', status: 'pending_hq' })])
    expect(q).toEqual({ count: 2, oldest: '12/4', leadDone: 1 })
    expect(queueSummary([])).toEqual({ count: 0, oldest: null, leadDone: 0 })
  })
})
