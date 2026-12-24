// [勤務員アプリ・カレンダー] 公開された勤務表（本人の予定）と、本人が出した希望。DB（0431 の worker_shift_month）／デモ（なし）。
import { isSupabaseConfigured } from '../../lib/supabaseClient.js'
import { workerRpc } from '../../shared/secureRpc.js'

export interface PatternInfo { key: string; label: string; start: string; end: string; working: boolean }
export interface ShiftMonthData {
  patterns: PatternInfo[]
  days: Record<number, { key: string; site: string }>
  hope: { days: Record<string, string>; note: string | null } | null
}

export async function loadShiftMonth(ym: string): Promise<ShiftMonthData> {
  if (!isSupabaseConfigured()) return { patterns: [], days: {}, hope: null }
  const j = await workerRpc<{ patterns: PatternInfo[]; days: Record<string, { key: string; site: string }>; hope: { days: Record<string, string>; note: string | null } | null }>('worker_shift_month', { p_ym: ym })
  const days: Record<number, { key: string; site: string }> = {}
  for (const [k, v] of Object.entries(j.days ?? {})) days[Number(k)] = v
  return { patterns: j.patterns ?? [], days, hope: j.hope }
}
