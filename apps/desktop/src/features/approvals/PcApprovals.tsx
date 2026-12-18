// [管理コンソール] 申請・訂正の承認。デザインキャンバスの PcApprovals に対応。
//   上下番の訂正の依頼を、現場責任者が確認 → 本社が承認する。承認すると、元の記録に「取り消し」が付き、新しい記録が足される（記録は消えない）。
//   会社（本社PC・管理者・支店）と現場PC（現場責任者の確認だけ）で共通。
import { useCallback, useEffect, useMemo, useState } from 'react'
import { listCorrections, decideCorrection, type CorrectionItem, type CorrectionRealm } from './correctionsApi.js'
import { approveLabel, flowOf, stageOf, STATUS_PILL, titleOf, TYPE_JA, whenOf } from './correctionsLogic.js'

type Tab = 'open' | 'recent'

export function PcApprovals({ realm, onBadges }: { realm: CorrectionRealm; onBadges?: (n: number) => void }): JSX.Element {
  const [tab, setTab] = useState<Tab>('open')
  const [open, setOpen] = useState<CorrectionItem[]>([])
  const [recent, setRecent] = useState<CorrectionItem[]>([])
  const [selId, setSelId] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [o, r] = await Promise.all([listCorrections(realm, 'open'), listCorrections(realm, 'recent')])
      setOpen(o); setRecent(r); setErr(null)
    } catch (e) { setErr((e as Error).message) }
  }, [realm])
  useEffect(() => { void load(); const t = setInterval(() => { void load() }, 30000); return () => clearInterval(t) }, [load])
  useEffect(() => { onBadges?.(open.length) }, [open.length, onBadges])

  const list = tab === 'open' ? open : recent
  const sel = useMemo(() => list.find((c) => c.id === selId) ?? list[0] ?? null, [list, selId])
  const stage = sel ? stageOf(sel) : null

  const act = (ok: boolean): void => {
    if (!sel || stage === null) return
    if (!ok && note.trim() === '') { setErr('差し戻しの理由を入力してください（本人に届きます）'); return }
    setBusy(true); setErr(null); setDone(null)
    decideCorrection(realm, sel.id, stage, ok, note)
      .then(() => { setDone(ok ? (stage === 'hq' ? '承認しました。記録を訂正しました' : '確認しました。本社の承認へ回しました') : '差し戻しました'); setNote(''); return load() })
      .catch((e: Error) => setErr(e.message))
      .finally(() => setBusy(false))
  }

  return (
    <div className="pc">
      <header className="pc-head">
        <div className="pc-crumb">管理コンソール <span aria-hidden="true">›</span> <b>申請・訂正の承認</b></div>
        <div className="pc-titlebar">
          <h1>申請・訂正の承認</h1>
          <span className="pc-sub">記録は消さず、訂正は「取り消し」と「追加」として残ります</span>
        </div>
      </header>
      <main className="pc-main pc-approvals">
        {err !== null && <p className="pc-err" role="alert">{err}</p>}
        {done !== null && <p className="pc-okmsg" role="status">{done}</p>}
        <section className="pc-card pc-queue" aria-label="依頼の一覧">
          <div className="pc-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'open'} onClick={() => { setTab('open'); setSelId(null) }}>承認待ち <span className="pc-count">{open.length}</span></button>
            <button type="button" role="tab" aria-selected={tab === 'recent'} onClick={() => { setTab('recent'); setSelId(null) }}>完了</button>
          </div>
          {list.length === 0 && <p className="pc-empty">{tab === 'open' ? '承認待ちの依頼はありません。' : '直近30日の処理済みはありません。'}</p>}
          <ul className="pc-qlist">
            {list.map((c) => (
              <li key={c.id}>
                <button type="button" className="pc-q" aria-current={sel?.id === c.id ? 'true' : undefined} onClick={() => { setSelId(c.id); setNote(''); setErr(null); setDone(null) }}>
                  <span className="pc-q-top"><b>{titleOf(c)}</b><span className={`pc-pill ${c.status === 'rejected' ? 'miss' : c.status === 'approved' ? 'ok' : 'wait'}`}>{STATUS_PILL[c.status]}</span></span>
                  <span className="pc-q-sub">{c.name}（No.{c.staff_no}）{c.site_name ? ` ・ ${c.site_name}` : ''} ・ 申請 {whenOf(c.created_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="pc-card pc-detail" aria-label="依頼の内容">
          {sel === null ? <p className="pc-empty">左の一覧から依頼を選んでください。</p> : (<>
            <div className="pc-d-head">
              <span className="pc-pill info">訂正</span>
              <h2>{titleOf(sel)}</h2>
              <p className="pc-sub">{sel.name}（No.{sel.staff_no}）{sel.site_name ? ` ・ ${sel.site_name}` : ''} ・ 申請 {whenOf(sel.created_at)}</p>
            </div>
            <div className="pc-diff">
              <div><span>いまの記録</span><b className="pc-num">{sel.current_hm ?? '記録なし'}</b><small>{TYPE_JA[sel.type]}</small></div>
              <span aria-hidden="true" className="pc-arrow">→</span>
              <div className="to"><span>直したい時刻</span><b className="pc-num">{sel.requested_hm}</b><small>{TYPE_JA[sel.type]}</small></div>
            </div>
            <p className="pc-note">承認すると、元の記録に「取り消し」が付き、新しい記録が足されます。</p>
            <h3>理由（本人）</h3>
            <p className="pc-reason">{sel.reason}</p>
            <h3>確認の流れ</h3>
            <ol className="pc-flow">
              {flowOf(sel).map((f) => <li key={f.label} className={f.mark}><span className="mk" aria-hidden="true">{f.mark === 'done' ? '✓' : f.mark === 'ng' ? '×' : f.mark === 'now' ? '●' : '○'}</span><b>{f.label}</b><span>{f.note}</span></li>)}
            </ol>
            {(sel.lead_note || sel.hq_note) && <p className="pc-note">コメント: {sel.hq_note ?? sel.lead_note}</p>}
            {stage !== null && sel.status !== 'approved' && sel.status !== 'rejected' ? (<>
              <label className="pc-field">コメント（本人に届きます。差し戻しは必須）
                <textarea value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="例：残業の指示を確認しました" />
              </label>
              <div className="pc-d-act">
                <button type="button" className="pc-btn ghost" disabled={busy} onClick={() => act(false)}>差し戻す</button>
                <button type="button" className="pc-btn primary" disabled={busy} onClick={() => act(true)}>{busy ? '処理中…' : approveLabel(sel)}</button>
              </div>
            </>) : sel.status === 'pending_lead' || sel.status === 'pending_hq' ? <p className="pc-note">この依頼は、いまのあなたの権限では確認できません（{STATUS_PILL[sel.status]}）。</p> : null}
          </>)}
        </section>
      </main>
    </div>
  )
}
