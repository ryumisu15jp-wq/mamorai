// [勤務員アプリ・申請] 上下番の訂正の依頼（0419）。休暇は既存の leaveApi を使う。
//   記録は本人が消せない。訂正は「依頼」して、現場責任者・本社が確認すると、元の記録に「取り消し」が付き新しい記録が足される（承認側は PC の画面）。
import { isSupabaseConfigured } from '../../lib/supabaseClient.js'
import { workerRpc } from '../../shared/secureRpc.js'

export type CorrectionType = 'onduty' | 'offduty'
export type CorrectionStatus = 'pending_lead' | 'pending_hq' | 'approved' | 'rejected' | 'withdrawn'
export interface Correction {
  id: string; work_date: string; type: CorrectionType
  current_hm: string | null; requested_hm: string; reason: string
  status: CorrectionStatus; created_at: string
  lead_by: string | null; lead_at: string | null; hq_by: string | null; hq_at: string | null; note: string | null
}
export interface CorrectionInput { workDate: string; type: CorrectionType; requestedHm: string; reason: string }

// デモ（DB未接続）: メモリ上。承認は PC の画面でしかできないので、依頼中のまま残る
const demo: Correction[] = []

export async function loadCorrections(): Promise<Correction[]> {
  if (!isSupabaseConfigured()) return structuredClone(demo)
  return await workerRpc<Correction[]>('worker_corrections_list')
}

export async function submitCorrection(i: CorrectionInput): Promise<void> {
  if (!isSupabaseConfigured()) {
    const at = demo.findIndex((c) => c.work_date === i.workDate && c.type === i.type && c.status.startsWith('pending'))
    if (at >= 0) demo.splice(at, 1)
    demo.unshift({ id: `demo-${Date.now()}`, work_date: i.workDate, type: i.type, current_hm: null, requested_hm: i.requestedHm, reason: i.reason.trim(),
      status: 'pending_lead', created_at: new Date().toISOString(), lead_by: null, lead_at: null, hq_by: null, hq_at: null, note: null })
    return
  }
  await workerRpc('worker_correction_submit', { p_work_date: i.workDate, p_type: i.type, p_requested_hm: i.requestedHm, p_reason: i.reason })
}

export async function withdrawCorrection(id: string): Promise<void> {
  if (!isSupabaseConfigured()) { const at = demo.findIndex((c) => c.id === id); if (at >= 0) demo.splice(at, 1); return }
  await workerRpc('worker_correction_withdraw', { p_id: id })
}
