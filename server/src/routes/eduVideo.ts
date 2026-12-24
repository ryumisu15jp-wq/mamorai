// POST /api/edu-video/upload-url — 社内教育の動画を、S3互換ストレージ（使えるねっと など）に直接アップロードするための一時URLを返す。
//   呼び出し: Authorization: Bearer <ログイン中の本部・本社・教育部の Supabase アクセストークン>
//   手順: ①トークンの持ち主を確認 → ②研修の編集権限（DBの company_edu_courses が can_edit）と会社IDを確認 →
//         ③会社のフォルダ（会社ID）に、推測できないランダムな名前で置く期限つきのURLを作る。種類と大きさは署名で固定する。
//   ストレージの鍵はこのサーバーの環境変数だけに置く（ブラウザには出さない）。未設定なら 503（画面は Supabase Storage に切り替える）。
import { Router, type Request, type Response } from 'express'
import { randomUUID } from 'node:crypto'
import { presign } from '../services/s3Presign.js'

type Env = Record<string, string | undefined>
type Fetch = typeof fetch

const TYPES: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }
const EXPIRES_SEC = 900

interface Cfg { endpoint: string; region: string; bucket: string; key: string; secret: string; publicBase: string; pathStyle: boolean; maxBytes: number }
export function readStorageCfg(env: Env): Cfg | null {
  const endpoint = env.STORAGE_ENDPOINT?.replace(/\/+$/, ''), bucket = env.STORAGE_BUCKET, key = env.STORAGE_ACCESS_KEY_ID, secret = env.STORAGE_SECRET_ACCESS_KEY
  if (!endpoint || !bucket || !key || !secret) return null
  const pathStyle = (env.STORAGE_PATH_STYLE ?? 'true') !== 'false'
  const publicBase = (env.STORAGE_PUBLIC_BASE_URL ?? (pathStyle ? `${endpoint}/${bucket}` : endpoint.replace('://', `://${bucket}.`))).replace(/\/+$/, '')
  const maxMb = Number(env.STORAGE_MAX_MB ?? 500)
  return { endpoint, region: env.STORAGE_REGION ?? 'us-east-1', bucket, key, secret, publicBase, pathStyle, maxBytes: (Number.isFinite(maxMb) && maxMb > 0 ? maxMb : 500) * 1024 * 1024 }
}

export function parseUploadReq(body: unknown, maxBytes: number): { ok: true; contentType: string; size: number } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>
  const contentType = typeof b.contentType === 'string' ? b.contentType : ''
  if (TYPES[contentType] === undefined) return { ok: false, error: '動画は、mp4・webm・mov のファイルを選んでください' }
  const size = typeof b.size === 'number' ? b.size : NaN
  if (!Number.isInteger(size) || size < 1) return { ok: false, error: 'ファイルの大きさが正しくありません' }
  if (size > maxBytes) return { ok: false, error: `動画ファイルは${Math.floor(maxBytes / 1024 / 1024)}MBまでです` }
  return { ok: true, contentType, size }
}

export function createEduVideoRouter(env: Env = process.env, f: Fetch = fetch, now: () => Date = () => new Date()): Router {
  const r = Router()
  r.post('/upload-url', async (req: Request, res: Response) => {
    const cfg = readStorageCfg(env)
    const url = env.SUPABASE_URL?.replace(/\/+$/, ''), anon = env.SUPABASE_ANON_KEY
    if (cfg === null || !url || !anon) { res.status(503).json({ error: '動画の保存先が設定されていません（サーバーの STORAGE_* が未設定です）' }); return }
    const token = (req.header('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (token === '') { res.status(401).json({ error: 'ログインが必要です' }); return }
    const parsed = parseUploadReq(req.body, cfg.maxBytes)
    if (!parsed.ok) { res.status(400).json({ error: parsed.error }); return }
    try {
      const me = await f(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${token}` } })
      if (!me.ok) { res.status(401).json({ error: 'ログインの有効期限が切れています。もう一度ログインしてください' }); return }
      const rpc = await f(`${url}/rest/v1/rpc/company_edu_courses`, { method: 'POST', headers: { apikey: anon, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}' })
      const j = (await rpc.json().catch(() => null)) as { can_edit?: boolean; company_id?: string } | null
      if (!rpc.ok || j === null || j.can_edit !== true || typeof j.company_id !== 'string' || !/^[0-9a-f-]{36}$/i.test(j.company_id)) {
        res.status(403).json({ error: '動画を追加できるのは、研修の編集権限がある人だけです' }); return
      }
      const key = `${j.company_id}/${randomUUID()}.${TYPES[parsed.contentType]}`
      const uploadUrl = presign({
        method: 'PUT', endpoint: cfg.endpoint, region: cfg.region, bucket: cfg.bucket, key, accessKeyId: cfg.key, secretAccessKey: cfg.secret,
        expiresSec: EXPIRES_SEC, pathStyle: cfg.pathStyle, now: now(),
        headers: { 'content-type': parsed.contentType, 'content-length': String(parsed.size) },   // 種類と大きさを署名で固定する
      })
      res.json({ uploadUrl, publicUrl: `${cfg.publicBase}/${key}`, contentType: parsed.contentType, expiresInSec: EXPIRES_SEC })
    } catch (e) {
      console.error('[edu-video/upload-url]', e instanceof Error ? e.message : e)
      res.status(500).json({ error: '処理できませんでした' })
    }
  })
  return r
}
