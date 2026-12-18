import { describe, expect, it } from 'vitest'
import { boardFromJson } from './jyobanBoardApi.js'
import { summarizeBoard } from './boardSummary.js'

const slot = (id: string, start: string, end: string, due: string, roster: [string, string][], reports: [string, string][] = []) => ({
  id, site_id: 's', name: '日勤', work_start: start, work_end: end, departure_required: false, departure_due: null,
  onduty_required: true, onduty_due: due, wakeup_required: false, wakeup_due: null, offduty_required: false, offduty_due: null,
  grace_min: 5, weekdays: [0, 1, 2, 3, 4, 5, 6], is_active: true, required_by_dow: null,
  roster: roster.map(([no, name]) => ({ staff_no: no, name, phone: '09000000000' })), ack: null,
  reports: reports.map(([no, at], i) => ({ id: `${id}-${i}`, type: 'onduty' as const, staff_no: no, staff_name: `架空${no}`, phone: null, other_kind: null, eta: null, note: null,
    received_at: `2026-12-12T${at}`, voided: false, void_reason: null, voided_by: null, entered_by: null, entry_reason: null, geo_status: null, geo_distance_m: null })),
})

// 08:14 時点。現場A: 2名のうち1名だけ上番（締切07:45を過ぎた）。現場B: 全員上番。現場C: 09:00開始でまだ誰も上番していない。現場D: 配置外の人が上番
const data = boardFromJson({
  date: '2026-12-12', now_local: '2026-12-12T08:14',
  sites: [
    { id: 'a', name: '架空現場A', code: 'A', slots: [slot('a1', '08:00', '17:00', '07:45', [['1', '一'], ['2', '二']], [['1', '07:41']])] },
    { id: 'b', name: '架空現場B', code: 'B', slots: [slot('b1', '07:30', '16:30', '07:15', [['3', '三']], [['3', '07:10']])] },
    { id: 'c', name: '架空現場C', code: 'C', slots: [slot('c1', '09:00', '18:00', '08:45', [['4', '四']])] },
    { id: 'd', name: '架空現場D', code: 'D', slots: [slot('d1', '08:00', '17:00', '07:45', [['5', '五']], [['5', '07:40'], ['9', '07:58']])] },
  ],
})

describe('summarizeBoard', () => {
  const s = summarizeBoard(data, '2026-12-12T08:14')
  it('現場ごとの状態: 未上番あり → 上番待ち → 全員上番 の順', () => {
    const byName = Object.fromEntries(s.rows.map((r) => [r.name, r]))
    expect(byName['架空現場A']).toMatchObject({ state: 'miss', onduty: 1, required: 2 })
    expect(byName['架空現場B']).toMatchObject({ state: 'ok', onduty: 1, required: 1 })
    expect(byName['架空現場C']).toMatchObject({ state: 'wait', onduty: 0, notStarted: true })
    expect(s.rows[0]?.state).toBe('miss')
    expect(s.rows.at(-1)?.state).toBe('ok')
  })
  it('指標: 現場数・必要人数・上番済み・未上番・勤務表外', () => {
    expect(s.kpi.sites).toBe(4)
    expect(s.kpi.required).toBe(5)
    expect(s.kpi.onduty).toBe(4)
    expect(s.kpi.missing).toBe(1)
    expect(s.kpi.offRoster).toBe(1)
  })
  it('対応が必要: 未上番（勤務開始からの経過つき）と、勤務表外の上番', () => {
    const miss = s.alerts.find((a) => a.kind === 'missing')
    expect(miss).toMatchObject({ staffNo: '2', siteName: '架空現場A', minutesSince: 14 })
    const off = s.alerts.find((a) => a.kind === 'offroster')
    expect(off).toMatchObject({ staffNo: '9', siteName: '架空現場D', at: '07:58' })
    expect(s.alerts[0]?.kind).toBe('missing')
  })
  it('勤務時間帯と最終更新', () => {
    const a = s.rows.find((r) => r.name === '架空現場A')!
    expect(a.shift).toBe('08:00–17:00')
    expect(a.updatedAt).toBe('07:41')
  })
})
