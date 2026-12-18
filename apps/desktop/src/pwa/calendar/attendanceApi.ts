// [勤務員アプリ・勤怠カレンダー] 本人の月の記録。DB（0419 の worker_attendance_month）／デモ（記録なし）。
import { isSupabaseConfigured } from '../../lib/supabaseClient.js'
import { workerRpc } from '../../shared/secureRpc.js'

export interface AttendanceDay {
  date: string               // 'YYYY-MM-DD'
  work: boolean              // 上番の記録がある
  site: string | null
  slot: string | null
  onduty: string | null      // 'HH:MM'（日本時間）
  offduty: string | null
  minutes: number | null     // 実働（分）。上番と下番がそろったときだけ
  leave: boolean             // 承認済みの休暇
  fix: boolean               // 訂正の依頼中
}

export async function loadAttendanceMonth(ym: string): Promise<AttendanceDay[]> {
  if (!isSupabaseConfigured()) return []
  const j = await workerRpc<{ days: AttendanceDay[] }>('worker_attendance_month', { p_ym: ym })
  return j.days ?? []
}
