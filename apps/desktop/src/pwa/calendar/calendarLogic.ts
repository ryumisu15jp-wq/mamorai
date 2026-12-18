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
