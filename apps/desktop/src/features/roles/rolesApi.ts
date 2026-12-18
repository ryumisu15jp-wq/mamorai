// [権限ロール設定] 0421。表の初期値（DB）＋会社ごとの上書き。変更は「role_permission_audit」に残る。
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient.js'
import { siteRpc } from '../../shared/secureRpc.js'

export type Level = 'E' | 'S' | 'M' | 'V' | 'N'
export const LEVELS: Level[] = ['E', 'S', 'M', 'V', 'N']
export const LEVEL_LABEL: Record<Level, string> = { E: '編集', S: '担当現場', M: '本人', V: '閲覧', N: 'なし' }

export interface RoleMatrix {
  can_edit: boolean
  roles: { key: string; label: string; note: string | null; count: number }[]
  features: { key: string; label: string; grp: string }[]
  defaults: Record<string, Record<string, Level>>
  current: Record<string, Record<string, Level>>
  history: { at: string; actor: string; feature: string; role: string; old_level: Level; new_level: Level }[]
}
export interface Change { role: string; feature: string; level: Level }

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await getSupabase()!.rpc(fn, args)
  if (error !== null) throw new Error(error.message)
  return data as T
}

export const loadMatrix = (): Promise<RoleMatrix> => rpc<RoleMatrix>('company_role_matrix')
export const saveChanges = (changes: Change[]): Promise<number> => rpc<number>('company_set_role_permissions', { p_changes: changes })
export const resetAll = (): Promise<number> => rpc<number>('company_reset_role_permissions')

/** 自分の権限（メニューの出し分け用）。DB未接続・取得失敗は null（ロール固定のメニューのまま）。 */
export async function loadMyPermissions(realm: 'company' | 'site'): Promise<Record<string, string> | null> {
  if (!isSupabaseConfigured()) return null
  try {
    const j = realm === 'site' ? await siteRpc<{ features?: Record<string, string> }>('sitepc_my_permissions') : await rpc<{ features?: Record<string, string> } | null>('company_my_permissions')
    return j?.features ?? null
  } catch { return null }
}

/** 次の段階（クリックで E→S→M→V→N→E）。 */
export const nextLevel = (l: Level): Level => LEVELS[(LEVELS.indexOf(l) + 1) % LEVELS.length]!
