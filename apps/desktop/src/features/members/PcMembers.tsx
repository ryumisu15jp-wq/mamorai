// [管理コンソール] 社員の追加。本部・本社が、PCにログインできる社員のアカウントを作り、ロールと担当現場を設定する。
//   本社は、本部のアカウントの追加・変更・削除はできない（DBが判定。画面は選択肢を絞るだけ）。
import { useCallback, useEffect, useState } from 'react'
import { listMembers, createMember, setMemberRole, removeMember, generatePassword, MEMBER_ROLE_LABEL, type Member, type MemberRole } from './membersApi.js'
import { listSites, type JyobanSite } from '../jyoban/jyobanApi.js'

export function PcMembers({ isAdmin }: { isAdmin: boolean }): JSX.Element {
  const roles = (Object.keys(MEMBER_ROLE_LABEL) as MemberRole[]).filter((r) => isAdmin || r !== 'company_admin')
  const [members, setMembers] = useState<Member[] | null>(null)
  const [sites, setSites] = useState<JyobanSite[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState(() => generatePassword())
  const [role, setRole] = useState<MemberRole>('hq_operator')
  const [siteIds, setSiteIds] = useState<string[]>([])
  const [shown, setShown] = useState<{ email: string; password: string } | null>(null)

  const load = useCallback(() => {
    listMembers().then((m) => { setMembers(m); setErr(null) }).catch((e: Error) => setErr(e.message))
  }, [])
  useEffect(() => { load(); void listSites().then(setSites).catch(() => undefined) }, [load])

  const siteName = (id: string): string => sites.find((s) => s.id === id)?.name ?? '（不明な現場）'
  const toggleSite = (id: string): void => setSiteIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))

  const add = (): void => {
    setBusy(true); setMsg(null)
    const pw = password
    createMember({ email, password: pw, role, siteIds: role === 'company_manager' && siteIds.length > 0 ? siteIds : null })
      .then((r) => {
        setShown({ email: email.trim().toLowerCase(), password: r.created ? pw : '' })
        setEmail(''); setPassword(generatePassword()); setSiteIds([]); load()
      })
      .catch((e: Error) => setMsg(e.message))
      .finally(() => setBusy(false))
  }
  const change = (m: Member, r: MemberRole): void => {
    if (!window.confirm(`${m.email} のロールを「${MEMBER_ROLE_LABEL[r]}」に変えます。よろしいですか？`)) return
    setBusy(true); setMsg(null)
    setMemberRole(m.userId, r, r === 'company_manager' ? m.siteIds : null).then(() => { setMsg('ロールを変更しました'); load() }).catch((e: Error) => setMsg(e.message)).finally(() => setBusy(false))
  }
  const remove = (m: Member): void => {
    if (!window.confirm(`${m.email} をメンバーから外します。このアカウントは、PCにログインできなくなります。よろしいですか？`)) return
    setBusy(true); setMsg(null)
    removeMember(m.userId).then(() => { setMsg('メンバーから外しました'); load() }).catch((e: Error) => setMsg(e.message)).finally(() => setBusy(false))
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>社員の追加</h1>
        <span className="muted">PCにログインできる社員（{isAdmin ? '本部・本社・管制・教育部' : '本社・管制・教育部'}）のアカウントを作ります。{isAdmin ? '' : '本部のアカウントの追加・変更は、本部だけができます。'}</span>
      </header>

      {shown !== null && (
        <section className="card" aria-label="作成したアカウント">
          <div className="card-b">
            <p className="dc-note"><b>{shown.email}</b> を追加しました。{shown.password !== '' ? '次の初期パスワードを、本人にだけ伝えてください（この画面を閉じると、もう表示されません）。' : 'このメールのアカウントは、すでにあったため、ロールだけを結び付けました（パスワードは変わりません）。'}</p>
            {shown.password !== '' && <p><code className="pc-mem-pw">{shown.password}</code></p>}
            <button type="button" className="btn" onClick={() => setShown(null)}>閉じる</button>
          </div>
        </section>
      )}

      <section className="card" aria-label="社員を追加">
        <div className="card-h"><h2>追加する</h2></div>
        <div className="card-b pc-mem-form">
          <label>メールアドレス<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="off" /></label>
          <label>初期パスワード（10文字以上）
            <span className="pc-mem-pwrow">
              <input type="text" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
              <button type="button" className="btn" onClick={() => setPassword(generatePassword())}>作り直す</button>
            </span>
          </label>
          <label>ロール
            <select value={role} onChange={(e) => setRole(e.target.value as MemberRole)}>
              {roles.map((r) => <option key={r} value={r}>{MEMBER_ROLE_LABEL[r]}</option>)}
            </select>
          </label>
          {role === 'company_manager' && (
            <fieldset className="pc-mem-sites">
              <legend>担当現場（選ばないときは、全現場）</legend>
              {sites.map((s) => <label key={s.id}><input type="checkbox" checked={siteIds.includes(s.id)} onChange={() => toggleSite(s.id)} /> {s.name}</label>)}
            </fieldset>
          )}
          {msg !== null && <p className="field-err" role="alert">{msg}</p>}
          <button type="button" className="btn btn-primary" disabled={busy || email.trim() === '' || password.length < 10} onClick={add}>{busy ? '処理中…' : 'アカウントを作成して追加'}</button>
        </div>
      </section>

      <section className="card" aria-label="メンバー一覧">
        <div className="card-h"><h2>いまのメンバー</h2></div>
        <div className="card-b">
          {err !== null && <p className="field-err">{err}</p>}
          {members === null && err === null && <p className="muted">読み込み中…</p>}
          {members !== null && (
            <table className="pc-mem">
              <thead><tr><th>メール</th><th>ロール</th><th>担当現場</th><th /></tr></thead>
              <tbody>
                {members.map((m) => {
                  const locked = m.isMe || (!isAdmin && m.role === 'company_admin')
                  return (
                    <tr key={m.userId}>
                      <td>{m.email}{m.isMe && <span className="muted">（自分）</span>}</td>
                      <td>
                        <select value={m.role} disabled={busy || locked} onChange={(e) => change(m, e.target.value as MemberRole)} aria-label={`${m.email} のロール`}>
                          {(Object.keys(MEMBER_ROLE_LABEL) as MemberRole[]).filter((r) => isAdmin || r !== 'company_admin' || m.role === r).map((r) => <option key={r} value={r}>{MEMBER_ROLE_LABEL[r]}</option>)}
                        </select>
                      </td>
                      <td className="muted">{m.role === 'company_manager' ? (m.siteIds.length === 0 ? '全現場' : m.siteIds.map(siteName).join('、')) : '—'}</td>
                      <td>{!locked && <button type="button" className="btn jy-btn-danger" disabled={busy} onClick={() => remove(m)}>外す</button>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  )
}
