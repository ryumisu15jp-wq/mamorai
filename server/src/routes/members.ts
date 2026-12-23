// POST /api/members/create — PCにログインする社員のアカウントを作り、ロールと担当現場を結び付ける
//   呼び出し: Authorization: Bearer <ログイン中の本部・本社の Supabase アクセストークン>
//   手順: ①トークンの持ち主を確認 → ②本部・本社か確認（DBの company_list_members が通るか）→
//         ③service_role でアカウント作成 → ④呼び出し元の権限で company_add_member（ロールの規則はDBが決める）。
//         ④が失敗したら、③で作ったアカウントを削除して元に戻す。
//   service_role キーはこのサーバーの環境変数だけに置く（ブラウザには出さない）。未設定なら 503。
import { Router, type Request, type Response } from 'express'

type Env = Record<string, string | undefined>
type Fetch = typeof fetch

const ROLES = ['company_admin', 'hq_operator', 'company_manager', 'education_center'] as const
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface CreateMemberInput { email: string; password: string; role: (typeof ROLES)[number]; siteIds: string[] | null }

/** 入力の検査。誤りは日本語のメッセージで返す。 */
export function parseCreateMember(body: unknown): { ok: true; value: CreateMemberInput } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : ''
  if (!EMAIL_RE.test(email) || email.length > 200) return { ok: false, error: 'メールアドレスの形式が正しくありません' }
  const password = typeof b.password === 'string' ? b.password : ''
  if (password.length < 10) return { ok: false, error: '初期パスワードは10文字以上にしてください' }
  if (password.length > 72) return { ok: false, error: '初期パスワードは72文字以内にしてください' }
  if (!ROLES.includes(b.role as never)) return { ok: false, error: 'ロールが正しくありません' }
  let siteIds: string[] | null = null
  if (b.siteIds !== undefined && b.siteIds !== null) {
    if (!Array.isArray(b.siteIds) || b.siteIds.length > 200 || !b.siteIds.every((x) => typeof x === 'string' && UUID_RE.test(x))) {
      return { ok: false, error: '担当現場の指定が正しくありません' }
    }
    siteIds = b.siteIds as string[]
  }
  return { ok: true, value: { email, password, role: b.role as CreateMemberInput['role'], siteIds } }
}

interface Cfg { url: string; anon: string; service: string }
function readCfg(env: Env): Cfg | null {
  const url = env.SUPABASE_URL?.replace(/\/+$/, ''), anon = env.SUPABASE_ANON_KEY, service = env.SUPABASE_SERVICE_ROLE_KEY
  return url && anon && service ? { url, anon, service } : null
}

async function rpcAsUser(f: Fetch, c: Cfg, token: string, fn: string, args: Record<string, unknown>): Promise<{ ok: boolean; status: number; body: unknown }> {
  const res = await f(`${c.url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: c.anon, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  let body: unknown = null
  try { body = await res.json() } catch { /* 本文なし */ }
  return { ok: res.ok, status: res.status, body }
}

const msgOf = (b: unknown): string => {
  const m = (b as { message?: unknown } | null)?.message
  return typeof m === 'string' && m !== '' ? m : '処理できませんでした'
}

export function createMembersRouter(env: Env = process.env, f: Fetch = fetch): Router {
  const r = Router()
  r.post('/create', async (req: Request, res: Response) => {
    const cfg = readCfg(env)
    if (cfg === null) { res.status(503).json({ error: 'アカウント作成の準備ができていません（サーバーの SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY が未設定です）' }); return }
    const token = (req.header('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (token === '') { res.status(401).json({ error: 'ログインが必要です' }); return }
    const parsed = parseCreateMember(req.body)
    if (!parsed.ok) { res.status(400).json({ error: parsed.error }); return }
    const { email, password, role, siteIds } = parsed.value

    try {
      // ① トークンの持ち主
      const me = await f(`${cfg.url}/auth/v1/user`, { headers: { apikey: cfg.anon, Authorization: `Bearer ${token}` } })
      if (!me.ok) { res.status(401).json({ error: 'ログインの有効期限が切れています。もう一度ログインしてください' }); return }
      // ② 本部・本社か（アカウント管理の権限がなければ、DBが例外を返す）
      const chk = await rpcAsUser(f, cfg, token, 'company_list_members', {})
      if (!chk.ok) { res.status(403).json({ error: 'アカウントを追加できるのは、本部と本社だけです' }); return }

      // ③ アカウント作成（すでにあるメールは作らず、そのまま結び付ける）
      let created = false, newId: string | null = null
      const mk = await f(`${cfg.url}/auth/v1/admin/users`, {
        method: 'POST',
        headers: { apikey: cfg.service, Authorization: `Bearer ${cfg.service}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, email_confirm: true }),
      })
      if (mk.ok) {
        created = true
        newId = ((await mk.json()) as { id?: string }).id ?? null
      } else if (mk.status !== 422 && mk.status !== 409) {
        res.status(502).json({ error: 'アカウントを作成できませんでした' }); return
      }

      // ④ 呼び出し元の権限で、ロールと担当現場を結び付ける
      const add = await rpcAsUser(f, cfg, token, 'company_add_member', { p_email: email, p_role: role, p_site_ids: siteIds })
      if (!add.ok) {
        if (created && newId !== null) {
          await f(`${cfg.url}/auth/v1/admin/users/${newId}`, { method: 'DELETE', headers: { apikey: cfg.service, Authorization: `Bearer ${cfg.service}` } }).catch(() => undefined)
        }
        res.status(400).json({ error: msgOf(add.body) }); return
      }
      res.json({ ok: true, created, userId: add.body })
    } catch (e) {
      console.error('[members/create]', e instanceof Error ? e.message : e)
      res.status(500).json({ error: '処理できませんでした' })
    }
  })
  return r
}
