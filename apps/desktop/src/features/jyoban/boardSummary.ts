// [上番ボード] 本日の現場一覧のデータを、現場ごとの行・指標・「対応が必要」に集める（純粋関数）。
// 状態・人数・勤務表外の判定は input-core の computeCrewStatus に任せ、ここでは足し合わせるだけ（判定を作り直さない）。
import { computeCrewStatus, localMinutesFrom } from '@mamorai/input-core'
import type { BoardData } from './jyobanBoardApi.js'

export type SiteState = 'miss' | 'wait' | 'ok'
export interface SiteRow {
  siteId: string; name: string
  slots: string[]            // 勤務枠名
  shift: string              // 例 '08:00–17:00'（複数枠なら最も早い開始〜最も遅い終了）
  onduty: number; required: number
  state: SiteState
  /** 開始前＝まだ誰も上番しておらず、遅れてもいない */
  notStarted: boolean
  updatedAt: string | null   // 最後の報告 'HH:MM'
}
export interface BoardAlert {
  kind: 'missing' | 'offroster'
  key: string; staffNo: string; name: string; phone: string | null
  siteId: string; siteName: string; slotName: string; start: string
  /** missing: 勤務開始からの経過（分）／ offroster: null */
  minutesSince: number | null
  /** offroster: 上番した時刻 */
  at: string | null
}
export interface BoardSummary {
  rows: SiteRow[]
  kpi: { sites: number; required: number; onduty: number; missing: number; offRoster: number }
  alerts: BoardAlert[]
}

const hmMin = (s: string): number => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))

export function summarizeBoard(data: BoardData, nowLocal: string): BoardSummary {
  const nowMin = localMinutesFrom(data.date, nowLocal)
  const rows: SiteRow[] = []
  const alerts: BoardAlert[] = []
  let required = 0, onduty = 0, missing = 0, offRoster = 0

  for (const site of data.sites) {
    let req = 0, on = 0, miss = false, allOk = true, anyOnduty = false, any = false
    let start = '', end = '', upd: string | null = null
    const slotNames: string[] = []
    for (const b of site.slots) {
      const crew = computeCrewStatus({ slot: b.slot, workDate: data.date, nowMinutes: nowMin, reports: b.reports, roster: b.roster, acknowledged: b.ack !== null })
      if (crew.status === 'not_scheduled' && crew.people.length === 0) continue
      any = true
      slotNames.push(b.slot.name)
      req += crew.required; on += crew.ondutyCount
      const overdueShort = crew.ondutyOverdue && crew.shortage > 0
      if (crew.status === 'missing' || overdueShort) miss = true
      if (crew.shortage > 0) allOk = false
      if (crew.ondutyCount > 0) anyOnduty = true
      if (overdueShort) missing += crew.shortage
      if (start === '' || hmMin(b.slot.workStart) < hmMin(start)) start = b.slot.workStart
      if (end === '' || hmMin(b.slot.workEnd) > hmMin(end)) end = b.slot.workEnd
      for (const r of b.reports) { const t = r.receivedAt.slice(11, 16); if (upd === null || t > upd) upd = t }
      const sinceStart = nowMin - hmMin(b.slot.workStart)
      for (const p of crew.people) {
        if (p.missingOnduty) {
          alerts.push({ kind: 'missing', key: `m-${b.slot.id}-${p.staffNo}`, staffNo: p.staffNo, name: p.name, phone: p.phone, siteId: site.id, siteName: site.name,
            slotName: b.slot.name, start: b.slot.workStart, minutesSince: Math.max(0, sinceStart), at: null })
        } else if (p.onRoster === false && p.onduty.at !== null) {
          offRoster += 1
          alerts.push({ key: `o-${b.slot.id}-${p.staffNo}`, kind: 'offroster', staffNo: p.staffNo, name: p.name, phone: p.phone, siteId: site.id, siteName: site.name,
            slotName: b.slot.name, start: b.slot.workStart, minutesSince: null, at: p.onduty.at })
        }
      }
    }
    if (!any) continue
    const state: SiteState = miss ? 'miss' : allOk && (on > 0 || req === 0) ? 'ok' : 'wait'
    rows.push({ siteId: site.id, name: site.name, slots: slotNames, shift: `${start}–${end}`, onduty: on, required: req, state, notStarted: !miss && !anyOnduty, updatedAt: upd })
    required += req; onduty += on
  }
  const order: Record<SiteState, number> = { miss: 0, wait: 1, ok: 2 }
  rows.sort((a, b) => order[a.state] - order[b.state] || a.name.localeCompare(b.name, 'ja'))
  alerts.sort((a, b) => (a.kind === b.kind ? (b.minutesSince ?? 0) - (a.minutesSince ?? 0) : a.kind === 'missing' ? -1 : 1))
  return { rows, kpi: { sites: rows.length, required, onduty, missing, offRoster }, alerts }
}

export const STATE_LABEL: Record<SiteState, string> = { miss: '未上番あり', wait: '上番待ち', ok: '全員上番' }
