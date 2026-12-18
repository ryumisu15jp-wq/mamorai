// [申請・訂正の承認] 上下番の訂正の依頼の確認と承認（0420）。会社（本社PC・管理者・支店）と現場PC。
//   現場PCは「現場責任者の確認」だけ。承認（本社）で、元の記録に取り消しが付き、新しい記録が足される。
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient.js'
import { siteRpc } from '../../shared/secureRpc.js'

export type CorrectionRealm = 'company' | 'site'
export type CorrectionStatus = 'pending_lead' | 'pending_hq' | 'approved' | 'rejected' | 'withdrawn'
export interface CorrectionItem {
  id: string; staff_no: string; name: string; site_name: string | null
  work_date: string; type: 'onduty' | 'offduty'
  current_hm: string | null; requested_hm: string; reason: string
  status: CorrectionStatus; created_at: string
  lead_by: string | null; lead_at: string | null; lead_note: string | null
  hq_by: string | null; hq_at: string | null; hq_note: string | null
  can_lead: boolean; can_hq: boolean
}
export type CorrectionStage = 'lead' | 'hq'

async function companyRpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await getSupabase()!.rpc(fn, args)
  if (error !== null) throw new Error(error.message)
  return data as T
}

/** p_view: open＝確認待ち／recent＝直近30日の処理済み。DB未接続のデモでは空。 */
export async function listCorrections(realm: CorrectionRealm, view: 'open' | 'recent'): Promise<CorrectionItem[]> {
  if (!isSupabaseConfigured()) return []
  if (realm === 'site') {
    const all = await siteRpc<CorrectionItem[]>('sitepc_corrections_list')
    return all.filter((c) => (view === 'open' ? c.status === 'pending_lead' || c.status === 'pending_hq' : c.status === 'approved' || c.status === 'rejected'))
  }
  return await companyRpc<CorrectionItem[]>('company_corrections_list', { p_view: view })
}

export async function decideCorrection(realm: CorrectionRealm, id: string, stage: CorrectionStage, ok: boolean, note: string): Promise<void> {
  if (!isSupabaseConfigured()) throw new Error('本番DBに接続していないため、操作できません（デモ表示）')
  const n = note.trim() === '' ? null : note.trim()
  if (realm === 'site') { await siteRpc('sitepc_correction_lead', { p_id: id, p_ok: ok, p_note: n }); return }
  await companyRpc('company_correction_decide', { p_id: id, p_stage: stage, p_ok: ok, p_note: n })
}
