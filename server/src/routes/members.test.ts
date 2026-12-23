import { describe, it, expect } from 'vitest'
import express from 'express'
import type { AddressInfo } from 'node:net'
import { createMembersRouter, parseCreateMember } from './members.js'

const ENV = { SUPABASE_URL: 'https://x.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' }
const good = { email: 'New.User@Example.com', password: 'abcdefghij1', role: 'hq_operator', siteIds: null }

type Call = { url: string; method: string; auth: string | null }
function fakeFetch(opts: { me?: number; list?: number; mk?: number; add?: number; addMsg?: string }, calls: Call[]): typeof fetch {
  return (async (url: string, init?: RequestInit) => {
    const u = String(url); const h = (init?.headers ?? {}) as Record<string, string>
    calls.push({ url: u, method: init?.method ?? 'GET', auth: h.Authorization ?? null })
    const j = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
    if (u.endsWith('/auth/v1/user')) return j(opts.me ?? 200, { id: 'u1' })
    if (u.endsWith('/rpc/company_list_members')) return (opts.list ?? 200) === 200 ? j(200, []) : j(400, { message: 'no' })
    if (u.endsWith('/auth/v1/admin/users')) return (opts.mk ?? 200) === 200 ? j(200, { id: 'new-id' }) : j(opts.mk!, {})
    if (u.includes('/auth/v1/admin/users/')) return j(200, {})
    if (u.endsWith('/rpc/company_add_member')) return (opts.add ?? 200) === 200 ? j(200, 'new-id') : j(400, { message: opts.addMsg ?? 'ng' })
    return j(404, {})
  }) as unknown as typeof fetch
}
async function post(env: Record<string, string | undefined>, f: typeof fetch, body: unknown, token: string | null = 'tok') {
  const app = express(); app.use(express.json()); app.use('/api/members', createMembersRouter(env, f))
  const srv = app.listen(0); const port = (srv.address() as AddressInfo).port
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/members/create`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })
    return { status: res.status, json: (await res.json()) as Record<string, unknown> }
  } finally { srv.close() }
}

describe('parseCreateMember', () => {
  it('メールは小文字にそろえ、正しい入力を通す', () => {
    const r = parseCreateMember(good)
    expect(r.ok && r.value.email).toBe('new.user@example.com')
  })
  it('メール・パスワード・ロール・担当現場の誤りは日本語で拒否', () => {
    expect(parseCreateMember({ ...good, email: 'x' })).toMatchObject({ ok: false })
    expect(parseCreateMember({ ...good, password: 'short' })).toMatchObject({ ok: false, error: expect.stringContaining('10文字') })
    expect(parseCreateMember({ ...good, role: 'platform_admin' })).toMatchObject({ ok: false })
    expect(parseCreateMember({ ...good, role: 'site_operator' })).toMatchObject({ ok: false })
    expect(parseCreateMember({ ...good, siteIds: ['nope'] })).toMatchObject({ ok: false })
  })
})

describe('POST /api/members/create', () => {
  it('service_role が未設定なら 503（鍵なしでは何もしない）', async () => {
    const calls: Call[] = []
    const r = await post({ SUPABASE_URL: 'https://x.test' }, fakeFetch({}, calls), good)
    expect(r.status).toBe(503); expect(calls).toHaveLength(0)
  })
  it('ログインしていなければ 401', async () => {
    const r = await post(ENV, fakeFetch({}, []), good, null)
    expect(r.status).toBe(401)
  })
  it('本部・本社でなければ 403（アカウントは作らない）', async () => {
    const calls: Call[] = []
    const r = await post(ENV, fakeFetch({ list: 400 }, calls), good)
    expect(r.status).toBe(403)
    expect(calls.some((c) => c.url.endsWith('/auth/v1/admin/users'))).toBe(false)
  })
  it('成功: service_role でアカウントを作り、呼び出し元の権限でロールを結び付ける', async () => {
    const calls: Call[] = []
    const r = await post(ENV, fakeFetch({}, calls), good)
    expect(r.status).toBe(200); expect(r.json).toMatchObject({ ok: true, created: true })
    const mk = calls.find((c) => c.url.endsWith('/auth/v1/admin/users'))!
    expect(mk.auth).toBe('Bearer service')
    const add = calls.find((c) => c.url.endsWith('/rpc/company_add_member'))!
    expect(add.auth).toBe('Bearer tok')   // service_role ではなく、呼び出し元の権限
  })
  it('結び付けに失敗したら、作ったアカウントを消して元に戻す', async () => {
    const calls: Call[] = []
    const r = await post(ENV, fakeFetch({ add: 400, addMsg: '本部のアカウントを追加できるのは本部だけです' }, calls), { ...good, role: 'company_admin' })
    expect(r.status).toBe(400); expect(r.json.error).toContain('本部だけ')
    expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/auth/v1/admin/users/new-id'))).toBe(true)
  })
  it('すでにあるメール（422）は作り直さず、結び付けだけ行う', async () => {
    const calls: Call[] = []
    const r = await post(ENV, fakeFetch({ mk: 422 }, calls), good)
    expect(r.status).toBe(200); expect(r.json).toMatchObject({ created: false })
  })
})
