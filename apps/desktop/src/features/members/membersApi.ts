// [社員の追加] PCにログインできる社員（本部・本社・管制・教育部）の一覧・追加・ロール変更・削除。
//   一覧・ロール変更・削除は Supabase の RPC（0424）。アカウントの作成は、サーバー（/api/members/create）が service_role で行う。
import { getSupabase } from '../../lib/supabaseClient.js'

export type MemberRole = 'company_admin' | 'hq_operator' | 'company_manager' | 'education_center'
export const MEMBER_ROLE_LABEL: Record<MemberRole, string> = {
  company_admin: '本部', hq_operator: '本社', company_manager: '管制', education_center: '教育部',
}
export interface Member { userId: string; email: string; role: MemberRole; siteIds: string[]; isMe: boolean }

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await getSupabase()!.rpc(fn, args)
  if (error !== null) throw new Error(error.message)
  return data as T
}

export async function listMembers(): Promise<Member[]> {
  const rows = await rpc<{ user_id: string; email: string | null; role: MemberRole; site_ids: string[]; is_me: boolean }[]>('company_list_members')
  return (rows ?? []).map((r) => ({ userId: r.user_id, email: r.email ?? '（メール不明）', role: r.role, siteIds: r.site_ids ?? [], isMe: r.is_me }))
}
export const setMemberRole = (userId: string, role: MemberRole, siteIds: string[] | null): Promise<void> =>
  rpc<void>('company_set_member_role', { p_user_id: userId, p_role: role, p_site_ids: siteIds })
export const removeMember = (userId: string): Promise<void> => rpc<void>('company_remove_member', { p_user_id: userId })

function apiBase(): string {
  const e = import.meta.env as Record<string, string | undefined>
  return (e.VITE_API_BASE ?? e.VITE_SHIFT_API_BASE ?? '').replace(/\/+$/, '')
}

/** アカウントを作って、ロールと担当現場を結び付ける（サーバー経由）。誤りは日本語のメッセージで例外にする。 */
export async function createMember(input: { email: string; password: string; role: MemberRole; siteIds: string[] | null }): Promise<{ created: boolean }> {
  const { data } = await getSupabase()!.auth.getSession()
  const token = data.session?.access_token
  if (token === undefined) throw new Error('ログインの有効期限が切れています。もう一度ログインしてください')
  const base = apiBase()
  if (base === '') throw new Error('アカウント作成のサーバーが設定されていません（VITE_API_BASE）')
  let res: Response
  try {
    res = await fetch(`${base}/api/members/create`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(input),
    })
  } catch { throw new Error('サーバーに接続できません。しばらくしてからもう一度お試しください') }
  const j = (await res.json().catch(() => ({}))) as { error?: string; created?: boolean }
  if (!res.ok) throw new Error(j.error ?? 'アカウントを作成できませんでした')
  return { created: j.created ?? true }
}

/** 初期パスワード（紛らわしい文字を除いた14文字）。ブラウザの乱数で作る。 */
export function generatePassword(len = 14): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const buf = new Uint32Array(len); crypto.getRandomValues(buf)
  return Array.from(buf, (n) => chars[n % chars.length]).join('')
}
