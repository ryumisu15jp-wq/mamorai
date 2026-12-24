// [シフト管理表] 勤務区分（開始・終了・休憩）から、勤務時間・日別の体制・週の上限を集計する（純粋・決定論）。
// 区分は会社が決める（DB: shift_patterns）。ここは「どの区分が何時間か」と「表の集計」だけを持つ。
import { parseHm } from './shiftTimes.js'

export interface ShiftPattern {
  key: string          // セルに出る短い記号（例: 日A / 夜A / 休）
  label: string
  start: string        // 'HH:MM'（勤務のない区分は空）
  end: string          // 'HH:MM'（開始以前なら翌日）
  breakMin: number     // 休憩（分）
  working: boolean     // 出勤として数えるか
}

/** 区分1回の実働時間(h)。勤務なしは0。終了が開始以前なら翌日の終了とみなす。 */
export function patternHours(p: ShiftPattern): number {
  if (!p.working) return 0
  const s = parseHm(p.start); const e = parseHm(p.end)
  if (!Number.isFinite(s) || !Number.isFinite(e)) return 0
  const span = (e > s ? e - s : e + 24 - s) - Math.max(0, p.breakMin) / 60
  return span > 0 ? Math.round(span * 100) / 100 : 0
}

export interface DayInfo { date: string; day: number; dow: number }

/** 'YYYY-MM' の各日。 */
export function monthDays(ym: string): DayInfo[] {
  const [y, m] = ym.split('-').map(Number)
  if (!y || !m) return []
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const out: DayInfo[] = []
  for (let d = 1; d <= n; d++) out.push({ date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, day: d, dow: new Date(Date.UTC(y, m - 1, d)).getUTCDay() })
  return out
}

export interface StaffSummary { workDays: number; hours: number; weekHours: number[]; overWeek: boolean; maxConsecutive: number }
export interface TableSummary { staff: Record<string, StaffSummary>; headcount: number[]; dayHours: number[] }

/** 週（月曜始まり）の番号。月内で 0 から。 */
function weekIndexes(days: DayInfo[]): number[] {
  let w = 0
  return days.map((d, i) => { if (i > 0 && d.dow === 1) w += 1; return w })
}

/**
 * 表の集計。grid は スタッフNo → 日ごとの区分キー（空は未入力）。
 * weekLimit（既定40h）を超える週があれば overWeek。月をまたぐ週は、この月の分だけの合計（目安）。
 */
export function summarizeShiftTable(patterns: ShiftPattern[], days: DayInfo[], grid: Record<string, string[]>, weekLimit = 40): TableSummary {
  const byKey = new Map(patterns.map((p) => [p.key, p]))
  const wk = weekIndexes(days)
  const nWeeks = (wk[wk.length - 1] ?? -1) + 1
  const headcount = days.map(() => 0)
  const dayHours = days.map(() => 0)
  const staff: Record<string, StaffSummary> = {}
  for (const [no, row] of Object.entries(grid)) {
    const weekHours = Array.from({ length: nWeeks }, () => 0)
    let workDays = 0; let hours = 0; let run = 0; let maxRun = 0
    days.forEach((_, i) => {
      const p = byKey.get(row[i] ?? '')
      if (p !== undefined && p.working) {
        const h = patternHours(p)
        workDays += 1; hours += h; weekHours[wk[i]!]! += h; headcount[i]! += 1; dayHours[i]! += h
        run += 1; if (run > maxRun) maxRun = run
      } else run = 0
    })
    const r2 = (x: number): number => Math.round(x * 100) / 100
    staff[no] = { workDays, hours: r2(hours), weekHours: weekHours.map(r2), overWeek: weekHours.some((h) => h > weekLimit), maxConsecutive: maxRun }
  }
  return { staff, headcount, dayHours: dayHours.map((h) => Math.round(h * 100) / 100) }
}

/** 勤務員の希望（可/夜/休）を、空いているセルだけに入れる。既に入っているセルは変えない。 */
export function applyHopesToGrid(
  grid: Record<string, string[]>, days: number, hopes: { staffNo: string; days: Record<string, string> }[],
  map: { off: string; night: string; day: string },
): { grid: Record<string, string[]>; filled: number } {
  const g: Record<string, string[]> = {}
  for (const [k, v] of Object.entries(grid)) g[k] = [...v]
  let filled = 0
  for (const h of hopes) {
    const row = g[h.staffNo]
    if (row === undefined) continue
    while (row.length < days) row.push('')
    for (const [d, v] of Object.entries(h.days)) {
      const i = Number(d) - 1
      if (!Number.isInteger(i) || i < 0 || i >= days || row[i] !== '') continue
      const key = v === '休' ? map.off : v === '夜' ? map.night : v === '可' ? map.day : ''
      if (key !== '') { row[i] = key; filled += 1 }
    }
  }
  return { grid: g, filled }
}
