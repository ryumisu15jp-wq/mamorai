import { describe, expect, it } from 'vitest'
import { checkCorrection, correctionDiff, correctionSteps, correctionTitle, leaveSteps, shiftDays } from './requestsLogic.js'
import type { Correction } from './requestsApi.js'

const c = (o: Partial<Correction>): Correction => ({
  id: 'x', work_date: '2026-12-04', type: 'offduty', current_hm: '17:05', requested_hm: '17:35', reason: 'r', status: 'pending_lead',
  created_at: '2026-12-05T00:00:00Z', lead_by: null, lead_at: null, hq_by: null, hq_at: null, note: null, ...o,
})

describe('requestsLogic', () => {
  it('訂正の進み具合: 現場責任者の確認中 → 本社の確認中 → 承認', () => {
    expect(correctionSteps(c({})).map((s) => s.mark)).toEqual(['now', 'wait'])
    expect(correctionSteps(c({ status: 'pending_hq', lead_at: 'x', lead_by: '責任者' })).map((s) => s.mark)).toEqual(['done', 'now'])
    expect(correctionSteps(c({ status: 'approved' })).map((s) => s.mark)).toEqual(['done', 'done'])
  })
  it('休暇の進み具合', () => {
    expect(leaveSteps('申請中').map((s) => s.mark)).toEqual(['now', 'wait'])
    expect(leaveSteps('現場承認').map((s) => s.mark)).toEqual(['done', 'now'])
    expect(leaveSteps('会社承認').map((s) => s.mark)).toEqual(['done', 'done'])
    expect(leaveSteps('却下')[0]?.mark).toBe('ng')
  })
  it('見出しと差分の文言', () => {
    expect(correctionTitle(c({}))).toBe('12/4 下番の訂正')
    expect(correctionTitle(c({ current_hm: null, type: 'onduty' }))).toBe('12/4 上番の押し忘れ')
    expect(correctionDiff(c({}))).toBe('下番 17:05 → 17:35')
    expect(correctionDiff(c({ current_hm: null }))).toBe('下番 記録なし → 17:35')
  })
  it('入力チェック: 未来・古すぎる日・時刻・理由', () => {
    const today = '2026-12-12'
    expect(checkCorrection('2026-12-11', '17:35', '残業のため', today)).toBeNull()
    expect(checkCorrection('2026-12-13', '17:35', 'x', today)).toBeTruthy()
    expect(checkCorrection('2026-10-01', '17:35', 'x', today)).toBeTruthy()
    expect(checkCorrection('2026-12-11', '7:35', 'x', today)).toBeTruthy()
    expect(checkCorrection('2026-12-11', '17:35', '  ', today)).toBeTruthy()
    expect(shiftDays('2026-12-01', -1)).toBe('2026-11-30')
  })
})
