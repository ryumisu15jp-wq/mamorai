import { describe, it, expect } from 'vitest'
import express from 'express'
import type { AddressInfo } from 'node:net'
import { createEduVideoRouter, parseUploadReq, readStorageCfg } from './eduVideo.js'

const CO = 'a0000000-0000-0000-0000-00000000000a'
const ENV = { SUPABASE_URL: 'https://x.test', SUPABASE_ANON_KEY: 'anon', STORAGE_ENDPOINT: 'https://s3.example.jp', STORAGE_BUCKET: 'edu', STORAGE_ACCESS_KEY_ID: 'AK', STORAGE_SECRET_ACCESS_KEY: 'SK' }
const body = { contentType: 'video/mp4', size: 30_000_000 }

function fakeFetch(opts: { me?: number; canEdit?: boolean; rpc?: number }): typeof fetch {
  return (async (url: string) => {
    const u = String(url); const j = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s })
    if (u.endsWith('/auth/v1/user')) return j(opts.me ?? 200, { id: 'u1' })
    if (u.endsWith('/rpc/company_edu_courses')) return (opts.rpc ?? 200) === 200 ? j(200, { can_edit: opts.canEdit ?? true, company_id: CO, courses: [] }) : j(opts.rpc!, {})
    return j(404, {})
  }) as unknown as typeof fetch
}
async function post(env: Record<string, string | undefined>, f: typeof fetch, b: unknown, token: string | null = 'tok') {
  const app = express(); app.use(express.json()); app.use('/api/edu-video', createEduVideoRouter(env, f))
  const srv = app.listen(0); const port = (srv.address() as AddressInfo).port
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/edu-video/upload-url`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(b) })
    return { status: res.status, json: (await res.json()) as Record<string, unknown> }
  } finally { srv.close() }
}

describe('入力の検査', () => {
  it('mp4・webm・mov だけ。大きさは1以上で上限まで', () => {
    expect(parseUploadReq(body, 500 * 1024 * 1024)).toMatchObject({ ok: true })
    expect(parseUploadReq({ ...body, contentType: 'application/pdf' }, 1e9)).toMatchObject({ ok: false })
    expect(parseUploadReq({ ...body, size: 0 }, 1e9)).toMatchObject({ ok: false })
    expect(parseUploadReq({ ...body, size: 'x' }, 1e9)).toMatchObject({ ok: false })
    expect(parseUploadReq({ ...body, size: 600 * 1024 * 1024 }, 500 * 1024 * 1024)).toMatchObject({ ok: false, error: expect.stringContaining('500MB') })
  })
  it('環境変数: 4つそろわなければ null。公開URLの既定は エンドポイント/バケット', () => {
    expect(readStorageCfg({ ...ENV, STORAGE_BUCKET: undefined })).toBeNull()
    expect(readStorageCfg(ENV)?.publicBase).toBe('https://s3.example.jp/edu')
    expect(readStorageCfg({ ...ENV, STORAGE_PATH_STYLE: 'false' })?.publicBase).toBe('https://edu.s3.example.jp')
    expect(readStorageCfg({ ...ENV, STORAGE_PUBLIC_BASE_URL: 'https://cdn.example.jp/v/' })?.publicBase).toBe('https://cdn.example.jp/v')
  })
})

describe('POST /api/edu-video/upload-url', () => {
  it('保存先が未設定なら 503', async () => {
    expect((await post({ SUPABASE_URL: 'https://x.test', SUPABASE_ANON_KEY: 'a' }, fakeFetch({}), body)).status).toBe(503)
  })
  it('トークンなし 401 / 期限切れ 401 / 編集権限なし 403 / 入力の誤り 400', async () => {
    expect((await post(ENV, fakeFetch({}), body, null)).status).toBe(401)
    expect((await post(ENV, fakeFetch({ me: 401 }), body)).status).toBe(401)
    expect((await post(ENV, fakeFetch({ canEdit: false }), body)).status).toBe(403)
    expect((await post(ENV, fakeFetch({ rpc: 400 }), body)).status).toBe(403)
    expect((await post(ENV, fakeFetch({}), { ...body, contentType: 'text/html' })).status).toBe(400)
  })
  it('権限があれば、会社フォルダ配下のランダムな名前への一時URLを返す。種類と大きさが署名に入る', async () => {
    const r = await post(ENV, fakeFetch({}), body)
    expect(r.status).toBe(200)
    const up = String(r.json.uploadUrl), pub = String(r.json.publicUrl)
    expect(up).toMatch(new RegExp(`^https://s3\\.example\\.jp/edu/${CO}/[0-9a-f-]{36}\\.mp4\\?`))
    expect(up).toContain('X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost')
    expect(up).not.toContain('SK')                                  // 秘密鍵は出さない
    expect(pub).toMatch(new RegExp(`^https://s3\\.example\\.jp/edu/${CO}/[0-9a-f-]{36}\\.mp4$`))
    const again = await post(ENV, fakeFetch({}), body)
    expect(String(again.json.publicUrl)).not.toBe(pub)               // 毎回ちがう名前
  })
})
