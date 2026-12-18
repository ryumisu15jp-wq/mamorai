// [管理コンソール] 権限ロール設定。デザインキャンバスの PcRoles に対応。
//   表のセルをクリックして段階を切り替え（編集→担当現場→本人→閲覧→なし）、保存すると RLS とメニューの両方に反映される。
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { loadMatrix, saveChanges, resetAll, nextLevel, LEVEL_LABEL, type Level, type RoleMatrix } from './rolesApi.js'

const key = (role: string, feature: string): string => `${feature}|${role}`

export function PcRoles(): JSX.Element {
  const [m, setM] = useState<RoleMatrix | null>(null)
  const [draft, setDraft] = useState<Record<string, Level>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    try { setM(await loadMatrix()); setDraft({}); setErr(null) } catch (e) { setErr((e as Error).message) }
  }, [])
  useEffect(() => { void load() }, [load])

  const levelOf = (role: string, feature: string): Level => draft[key(role, feature)] ?? m?.current[feature]?.[role] ?? 'N'
  const dirty = useMemo(() => Object.keys(draft).length, [draft])
  const groups = useMemo(() => {
    const g: { name: string; items: RoleMatrix['features'] }[] = []
    for (const f of m?.features ?? []) { const last = g[g.length - 1]; if (last && last.name === f.grp) last.items.push(f); else g.push({ name: f.grp, items: [f] }) }
    return g
  }, [m])

  const click = (role: string, feature: string): void => {
    if (m === null || !m.can_edit) return
    if (role === 'company_admin' && feature === 'roles') return
    const next = nextLevel(levelOf(role, feature))
    const base = m.current[feature]?.[role] ?? 'N'
    setDraft((d) => { const n = { ...d }; if (next === base) delete n[key(role, feature)]; else n[key(role, feature)] = next; return n })
  }
  const save = (): void => {
    const changes = Object.entries(draft).map(([k, level]) => { const [feature, role] = k.split('|'); return { feature: feature!, role: role!, level } })
    setBusy(true); setErr(null); setMsg(null)
    saveChanges(changes).then((n) => { setMsg(`${n}件を保存しました。次にメニューを開いたときから反映されます`); return load() }).catch((e: Error) => setErr(e.message)).finally(() => setBusy(false))
  }
  const reset = (): void => {
    if (!window.confirm('この会社の権限を、すべて初期値に戻します。よろしいですか？')) return
    setBusy(true); setErr(null); setMsg(null)
    resetAll().then((n) => { setMsg(`${n}件を初期値に戻しました`); return load() }).catch((e: Error) => setErr(e.message)).finally(() => setBusy(false))
  }

  return (
    <div className="pc">
      <header className="pc-head">
        <div className="pc-crumb">管理コンソール <span aria-hidden="true">›</span> <b>権限ロール設定</b></div>
        <div className="pc-titlebar">
          <h1>権限ロール設定</h1>
          <span className="pc-sub">{m?.can_edit ? 'セルをクリックして切り替え。保存すると、データの見える範囲とメニューの両方に反映されます' : '閲覧のみ（変更できるのは編集権限のある人）'}</span>
        </div>
      </header>
      <main className="pc-main">
        {err !== null && <p className="pc-err" role="alert">{err}</p>}
        {msg !== null && <p className="pc-okmsg" role="status">{msg}</p>}
        {m === null && err === null && <p className="pc-empty">読み込み中…</p>}
        {m !== null && (
          <>
            <section className="pc-card">
              <div className="pc-roles-scroll">
                <table className="pc-roles" aria-label="権限ロールの表">
                  <thead>
                    <tr>
                      <th scope="col">機能</th>
                      {m.roles.map((r) => (<th scope="col" key={r.key}>{r.label}<small>{r.count}人</small></th>))}
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((g) => (
                      <Fragment key={g.name}>
                        <tr className="pc-roles-grp"><th colSpan={m.roles.length + 1} scope="colgroup">{g.name}</th></tr>
                        {g.items.map((f) => (
                          <tr key={f.key}>
                            <th scope="row">{f.label}</th>
                            {m.roles.map((r) => {
                              const lv = levelOf(r.key, f.key)
                              const changed = draft[key(r.key, f.key)] !== undefined
                              const custom = (m.defaults[f.key]?.[r.key] ?? 'N') !== (m.current[f.key]?.[r.key] ?? 'N')
                              const locked = r.key === 'company_admin' && f.key === 'roles'
                              return (
                                <td key={r.key}>
                                  <button type="button" className={`pc-lv pc-lv-${lv}${changed ? ' is-changed' : ''}${custom ? ' is-custom' : ''}`} disabled={!m.can_edit || locked || busy}
                                    onClick={() => click(r.key, f.key)} aria-label={`${f.label}・${r.label}: ${LEVEL_LABEL[lv]}${locked ? '（固定）' : ''}`}>{LEVEL_LABEL[lv]}</button>
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="pc-roles-legend">編集＝見て変える／担当現場＝自分の担当現場だけ／本人＝自分の分だけ／閲覧＝見るだけ／なし＝使えない。枠が付いたセルは初期値から変えています。</p>
              {m.can_edit && (
                <div className="pc-roles-actions">
                  <span>{dirty > 0 ? `未保存の変更 ${dirty}件` : '変更はありません'}</span>
                  <button type="button" className="pc-btn" disabled={busy || dirty === 0} onClick={() => setDraft({})}>キャンセル</button>
                  <button type="button" className="pc-btn" disabled={busy} onClick={reset}>初期値に戻す</button>
                  <button type="button" className="pc-btn primary" disabled={busy || dirty === 0} onClick={save}>保存</button>
                </div>
              )}
            </section>
            <section className="pc-card">
              <h2 className="pc-h2">変更の履歴</h2>
              {m.history.length === 0 && <p className="pc-empty">変更の履歴はありません。</p>}
              <ul className="pc-roles-hist">
                {m.history.map((h, i) => {
                  const f = m.features.find((x) => x.key === h.feature)?.label ?? h.feature
                  const r = m.roles.find((x) => x.key === h.role)?.label ?? h.role
                  return <li key={i}>{new Date(h.at).toLocaleString('ja-JP')} ・ {h.actor} ・ {f}（{r}）: {LEVEL_LABEL[h.old_level]} → {LEVEL_LABEL[h.new_level]}</li>
                })}
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  )
}
