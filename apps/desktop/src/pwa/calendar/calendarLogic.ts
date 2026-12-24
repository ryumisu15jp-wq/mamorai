// [勤務員アプリ・勤怠カレンダー] 月の並べ方と表示用の整形（純粋関数）。
import type { AttendanceDay } from './attendanceApi.js'

export const ymOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
export const dateOf = (d: Date): string => `${ymOf(d)}-${String(d.getDate()).padStart(2, '0')}`
export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  return ymOf(new Date(y, m - 1 + delta, 1))
}
export function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  return new Date(y, m, 0).getDate()
}
/** 1日の曜日（0=日）。月の先頭に入れる空白の数にも使う。 */
export function firstWeekday(ym: string): number {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  return new Date(y, m - 1, 1).getDay()
}
export const dayDate = (ym: string, n: number): string => `${ym}-${String(n).padStart(2, '0')}`

export type DayKind = 'work' | 'leave' | 'fix' | 'none'
/** 日の点の色。訂正の依頼中を最優先で見せる。 */
export function kindOf(d: AttendanceDay | undefined): DayKind {
  if (d === undefined) return 'none'
  if (d.fix) return 'fix'
  if (d.leave) return 'leave'
  if (d.work) return 'work'
  return 'none'
}
/** 実働（分）→「8時間00分」 */
export function fmtMinutes(min: number | null): string {
  if (min === null) return '—'
  return `${Math.floor(min / 60)}時間${String(min % 60).padStart(2, '0')}分`
}
/** 選んだ日の見出しの状態 */
export function dayState(d: AttendanceDay | undefined): { label: string; tone: 'ok' | 'blue' | 'warn' | 'gray' } {
  if (d === undefined) return { label: '記録なし', tone: 'gray' }
  if (d.fix) return { label: '訂正の依頼中', tone: 'warn' }
  if (d.leave) return { label: '休暇', tone: 'blue' }
  if (d.work && d.offduty !== null) return { label: '勤務済み', tone: 'ok' }
  if (d.work) return { label: '勤務中', tone: 'ok' }
  return { label: '記録なし', tone: 'gray' }
}

// ── 勤務希望と予定（カレンダーに重ねる） ──
export type Hope = '' | '可' | '夜' | '休'
const HOPE_CYCLE: Hope[] = ['', '可', '夜', '休']
/** 日をタップするたびに 未入力 → 可 → 夜 → 休 → 未入力。 */
export const nextHope = (h: Hope): Hope => HOPE_CYCLE[(HOPE_CYCLE.indexOf(h) + 1) % HOPE_CYCLE.length]!
export const HOPE_LABEL: Record<Hope, string> = { '': '—', '可': '勤務可', '夜': '夜勤希望', '休': '休み希望' }
/** 希望を変えられる日か。今日以降だけ（過去の日は変えられない）。 */
export const hopeEditable = (date: string, today: string): boolean => date >= today
/** 希望の件数。 */
export function hopeCounts(h: Record<number, Hope>): { ok: number; night: number; off: number } {
  let ok = 0; let night = 0; let off = 0
  for (const v of Object.values(h)) { if (v === '可') ok++; else if (v === '夜') night++; else if (v === '休') off++ }
  return { ok, night, off }
}
/** DBから来た希望（日→文字）を、日→Hope に整える。不正な値・範囲外の日は捨てる。 */
export function hopesFromDb(raw: Record<string, string> | null | undefined, n: number): Record<number, Hope> {
  const out: Record<number, Hope> = {}
  for (const [k, v] of Object.entries(raw ?? {})) {
    const d = Number(k)
    if (Number.isInteger(d) && d >= 1 && d <= n && (v === '可' || v === '夜' || v === '休')) out[d] = v
  }
  return out
}
/** 区分の表示用。勤務なしの区分は時刻を出さない。 */
export function patternLine(p: { label: string; start: string; end: string; working: boolean } | undefined, key: string): string {
  if (p === undefined) return key
  return p.working && p.start !== '' ? `${p.label}　${p.start}〜${p.end}` : p.label
}
/** カレンダーを動かせる最後の月（今月の2か月先まで。希望は来月分を出すため）。 */
export const maxMonth = (thisYm: string): string => shiftMonth(thisYm, 2)
