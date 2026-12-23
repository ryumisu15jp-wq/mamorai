// [勤務員アプリ・ポイント] 本人の残高と履歴。DB（0428 の worker_points_summary）／デモ（ポイントなし）。
import { isSupabaseConfigured } from '../../lib/supabaseClient.js'
import { workerRpc } from '../../shared/secureRpc.js'

export interface PointEntry { at: string; points: number; kind: 'grant' | 'cancel'; reason: string; expiresAt: string | null }
export interface PointSummary { balance: number; grantedThisMonth: number; nextExpiry: string | null; entries: PointEntry[] }

export async function loadPointSummary(): Promise<PointSummary> {
  if (!isSupabaseConfigured()) return { balance: 0, grantedThisMonth: 0, nextExpiry: null, entries: [] }
  const j = await workerRpc<{ balance: number; granted_this_month: number; next_expiry: string | null; entries: { at: string; points: number; kind: 'grant' | 'cancel'; reason: string; expires_at: string | null }[] }>('worker_points_summary')
  return {
    balance: j.balance, grantedThisMonth: j.granted_this_month, nextExpiry: j.next_expiry,
    entries: (j.entries ?? []).map((e) => ({ at: e.at, points: e.points, kind: e.kind, reason: e.reason, expiresAt: e.expires_at })),
  }
}
