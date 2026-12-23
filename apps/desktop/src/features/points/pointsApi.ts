// [ポイント付与] 0426。1pt=1円相当・会社付与・期限つき。付与・取り消し・設定は DB の RPC（権限は points_grant / points_budget）。
import { getSupabase } from '../../lib/supabaseClient.js'

export interface PointReason { label: string; points: number }
export interface PointSettings {
  monthlyBudget: number | null; expiryMonths: number; usedThisMonth: number
  canGrant: boolean; canConfigure: boolean; reasons: PointReason[]
}
export interface PointBalance { staffId: string; staffNo: string; name: string; balance: number; grantedThisMonth: number }
export interface PointEntry {
  id: string; staffId: string; staffNo: string; name: string; points: number; kind: 'grant' | 'cancel'
  reason: string; by: string | null; at: string; expiresAt: string | null; cancelled: boolean
}

/** 理由が1件もないときの、初期の候補（保存すると会社の理由になる）。 */
export const DEFAULT_REASONS: PointReason[] = [
  { label: 'お客様・現場から感謝された', points: 10 },
  { label: '他現場への応援', points: 30 },
  { label: '早出・残業などの緊急対応', points: 20 },
  { label: '貢献評価（表彰）', points: 100 },
]

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await getSupabase()!.rpc(fn, args)
  if (error !== null) throw new Error(error.message)
  return data as T
}

export async function loadSettings(): Promise<PointSettings> {
  const j = await rpc<{ monthly_budget: number | null; expiry_months: number; used_this_month: number; can_grant: boolean; can_configure: boolean; reasons: PointReason[] }>('company_points_settings')
  return { monthlyBudget: j.monthly_budget, expiryMonths: j.expiry_months, usedThisMonth: j.used_this_month, canGrant: j.can_grant, canConfigure: j.can_configure, reasons: j.reasons ?? [] }
}
export const saveSettings = (monthlyBudget: number | null, expiryMonths: number, reasons: PointReason[]): Promise<void> =>
  rpc<void>('company_points_set_settings', { p_monthly_budget: monthlyBudget, p_expiry_months: expiryMonths, p_reasons: reasons })

export async function loadBalances(): Promise<PointBalance[]> {
  const rows = await rpc<{ staff_id: string; staff_no: string; name: string; balance: number; granted_this_month: number }[]>('company_points_overview')
  return (rows ?? []).map((r) => ({ staffId: r.staff_id, staffNo: r.staff_no, name: r.name, balance: r.balance, grantedThisMonth: r.granted_this_month }))
}
export async function loadLedger(staffId: string | null, limit = 100): Promise<PointEntry[]> {
  const rows = await rpc<{ id: string; staff_id: string; staff_no: string; name: string; points: number; kind: 'grant' | 'cancel'; reason: string; granted_label: string | null; created_at: string; expires_at: string | null; cancelled: boolean }[]>(
    'company_points_ledger', { p_staff: staffId, p_limit: limit })
  return (rows ?? []).map((r) => ({ id: r.id, staffId: r.staff_id, staffNo: r.staff_no, name: r.name, points: r.points, kind: r.kind, reason: r.reason, by: r.granted_label, at: r.created_at, expiresAt: r.expires_at, cancelled: r.cancelled }))
}
export const grantPoints = (staffId: string, points: number, reason: string): Promise<string> =>
  rpc<string>('company_points_grant', { p_staff: staffId, p_points: points, p_reason: reason })
export const cancelGrant = (ledgerId: string): Promise<void> => rpc<void>('company_points_cancel', { p_ledger_id: ledgerId })
