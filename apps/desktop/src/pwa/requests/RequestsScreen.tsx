// [勤務員アプリ] 申請。デザインキャンバスの Requests に対応。
//   上下番の訂正（時刻の間違い・押し忘れ）と、休暇・有給。上下番の記録は本人が消せない。訂正は現場責任者・本社が確認して直す。
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Staff } from '../staff.js'
import { listForStaff, submitLeave, subscribe, type LeaveReq } from '../../features/leave/leaveApi.js'
import { loadCorrections, submitCorrection, withdrawCorrection, type Correction, type CorrectionType } from './requestsApi.js'
import { checkCorrection, correctionDiff, correctionSteps, correctionTitle, leaveSteps, mdOf, shiftDays, type Step } from './requestsLogic.js'

type Form = { kind: 'correction'; date: string } | { kind: 'leave' } | null
const todayStr = (): string => new Date().toLocaleDateString('sv-SE')
const msg = (e: unknown, f: string): string => (e instanceof Error ? e.message : f)
const diffDays = (a: string, b: string): number => Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1)

function Steps({ steps }: { steps: Step[] }): JSX.Element {
  return (
    <ul className="dc-steps">
      {steps.map((s) => <li key={s.label}><span className={`mk ${s.mark}`}>{s.text}</span>{s.label}</li>)}
    </ul>
  )
}

export function RequestsScreen({ staff, openCorrection }: { staff: Staff; site: string; openCorrection?: string | null }): JSX.Element {
  const [form, setForm] = useState<Form>(openCorrection ? { kind: 'correction', date: openCorrection } : null)
  const [corr, setCorr] = useState<Correction[]>([])
  const [leaves, setLeaves] = useState<LeaveReq[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // 訂正の入力
  const [cDate, setCDate] = useState(openCorrection ?? shiftDays(todayStr(), -1))
  const [cType, setCType] = useState<CorrectionType>('offduty')
  const [cHm, setCHm] = useState('')
  const [cReason, setCReason] = useState('')
  // 休暇の入力
  const [lFrom, setLFrom] = useState(todayStr())
  const [lTo, setLTo] = useState(todayStr())
  const [lReason, setLReason] = useState('')

  const load = useCallback((): void => {
    void loadCorrections().then(setCorr).catch((e: unknown) => setErr(msg(e, '申請を読み込めませんでした')))
    void listForStaff(staff.no).then(setLeaves).catch((e: unknown) => setErr(msg(e, '申請を読み込めませんでした')))
  }, [staff.no])
  useEffect(() => { load(); return subscribe(load) }, [load])
  useEffect(() => { if (openCorrection) { setForm({ kind: 'correction', date: openCorrection }); setCDate(openCorrection) } }, [openCorrection])

  const run = (okText: string, fn: () => Promise<void>): void => {
    setBusy(true); setErr(null); setOk(null)
    fn().then(() => { setOk(okText); setForm(null); load() }).catch((e: unknown) => setErr(msg(e, '送れませんでした'))).finally(() => setBusy(false))
  }

  const pendingCorr = corr.filter((c) => c.status === 'pending_lead' || c.status === 'pending_hq')
  const doneCorr = corr.filter((c) => c.status === 'approved' || c.status === 'rejected')
  const pendingLeave = leaves.filter((l) => l.status === '申請中' || l.status === '現場承認')
  const doneLeave = leaves.filter((l) => l.status === '会社承認' || l.status === '却下')
  const recent = useMemo(() => [
    ...doneCorr.map((c) => ({ key: c.id, at: c.created_at, text: `${correctionTitle(c)}`, state: c.status === 'approved' ? '訂正済み' : '差し戻し' })),
    ...doneLeave.map((l) => ({ key: l.id, at: l.submittedAt, text: `${mdOf(l.from)} ${l.days > 1 ? `〜${mdOf(l.to)} ` : ''}休暇`, state: l.status === '会社承認' ? '承認済み' : '差し戻し' })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8), [doneCorr, doneLeave])
  const count = pendingCorr.length + pendingLeave.length

  return (
    <div className="dc-page">
      <p className="dc-lead">申請の状況と、承認の進み具合を確認できます。</p>
      {err !== null && <p className="dc-err" role="alert">{err}</p>}
      {ok !== null && <p className="dc-note" role="status" style={{ color: 'var(--mm-ok)', fontWeight: 700 }}>{ok}</p>}

      {form === null && (
        <section className="dc-card dc-new" aria-label="新しい申請">
          <h2 className="dc-h2">新しい申請</h2>
          <div className="dc-new-grid">
            <button type="button" className="dc-new-btn" onClick={() => { setOk(null); setForm({ kind: 'correction', date: cDate }) }}><b>上下番の訂正</b><span>時刻の間違い・押し忘れ</span></button>
            <button type="button" className="dc-new-btn" onClick={() => { setOk(null); setForm({ kind: 'leave' }) }}><b>休暇・有給</b><span>日付と理由を送る</span></button>
          </div>
          <p className="dc-note">上下番の記録は自分では消せません。訂正は現場責任者・本社が確認して直します。</p>
        </section>
      )}

      {form?.kind === 'correction' && (
        <form className="dc-card dc-form" onSubmit={(e) => { e.preventDefault()
          const bad = checkCorrection(cDate, cHm, cReason, todayStr()); if (bad) { setErr(bad); return }
          run('訂正を依頼しました。現場責任者・本社の確認をお待ちください', () => submitCorrection({ workDate: cDate, type: cType, requestedHm: cHm, reason: cReason })) }}>
          <h2 className="dc-h2">上下番の訂正を依頼する</h2>
          <label className="dc-field">日付<input className="dc-input" type="date" value={cDate} max={todayStr()} min={shiftDays(todayStr(), -31)} onChange={(e) => setCDate(e.target.value)} /></label>
          <label className="dc-field">直すもの
            <select className="dc-input" value={cType} onChange={(e) => setCType(e.target.value as CorrectionType)}>
              <option value="onduty">上番</option><option value="offduty">下番</option>
            </select>
          </label>
          <label className="dc-field">直したい時刻<input className="dc-input dc-num" type="time" value={cHm} onChange={(e) => setCHm(e.target.value)} /></label>
          <label className="dc-field">理由<textarea className="dc-input" value={cReason} maxLength={300} onChange={(e) => setCReason(e.target.value)} placeholder="例：残業の指示があったため／押し忘れたため" /></label>
          <p className="dc-note">いまの記録は、送ると自動で添えられます。記録がない日は「押し忘れ」として扱われます。</p>
          <div className="dc-actions">
            <button type="button" className="dc-btn-ghost" onClick={() => { setForm(null); setErr(null) }}>やめる</button>
            <button type="submit" className="dc-btn" disabled={busy}>{busy ? '送信中…' : '訂正を依頼する'}</button>
          </div>
        </form>
      )}

      {form?.kind === 'leave' && (
        <form className="dc-card dc-form" onSubmit={(e) => { e.preventDefault()
          if (lFrom === '' || lTo === '' || lTo < lFrom) { setErr('日付を確認してください（終了日は開始日以降）'); return }
          run('休暇を申請しました。現場責任者・本社の確認をお待ちください', () => submitLeave({ staffNo: staff.no, name: staff.name, dept: staff.dept, from: lFrom, to: lTo, days: diffDays(lFrom, lTo), reason: lReason.trim() || '私用の為' })) }}>
          <h2 className="dc-h2">休暇・有給を申請する</h2>
          <label className="dc-field">開始日<input className="dc-input" type="date" value={lFrom} onChange={(e) => setLFrom(e.target.value)} /></label>
          <label className="dc-field">終了日<input className="dc-input" type="date" value={lTo} min={lFrom} onChange={(e) => setLTo(e.target.value)} /></label>
          <label className="dc-field">理由（任意）<input className="dc-input" value={lReason} onChange={(e) => setLReason(e.target.value)} placeholder="例：通院のため" /></label>
          <p className="dc-note">{lFrom && lTo && lTo >= lFrom ? `${diffDays(lFrom, lTo)}日間の申請です。` : ''}</p>
          <div className="dc-actions">
            <button type="button" className="dc-btn-ghost" onClick={() => { setForm(null); setErr(null) }}>やめる</button>
            <button type="submit" className="dc-btn" disabled={busy}>{busy ? '送信中…' : '申請する'}</button>
          </div>
        </form>
      )}

      <section aria-label="進行中の申請" className="dc-card dc-prog">
        <div className="dc-prog-head"><h2 className="dc-h2">進行中</h2><span className="dc-pill dc-pill-gray">{count}件</span></div>
        {count === 0 && <p className="dc-lead">進行中の申請はありません。</p>}
        {pendingCorr.map((c) => (
          <div key={c.id}>
            <p className="dc-prog-title">{correctionTitle(c)}</p>
            <p className="dc-prog-sub">{correctionDiff(c)}（{c.reason}）</p>
            <Steps steps={correctionSteps(c)} />
            <button type="button" className="dc-btn-sub" style={{ marginTop: 8 }} onClick={() => { if (window.confirm('この依頼を取り下げますか？')) run('取り下げました', () => withdrawCorrection(c.id)) }}>取り下げる</button>
          </div>
        ))}
        {pendingLeave.map((l) => (
          <div key={l.id}>
            <p className="dc-prog-title">{mdOf(l.from)}{l.days > 1 ? `〜${mdOf(l.to)}` : ''} 休暇</p>
            <p className="dc-prog-sub">{l.days}日間（{l.reason}）</p>
            <Steps steps={leaveSteps(l.status)} />
          </div>
        ))}
      </section>

      <section aria-label="最近の申請" className="dc-card dc-recent">
        <h2 className="dc-h2" style={{ padding: '12px 0 4px' }}>最近の申請</h2>
        {recent.length === 0 ? <p className="dc-lead" style={{ padding: '4px 0 12px' }}>まだありません。</p> : (
          <ul style={{ listStyle: 'none' }}>
            {recent.map((r) => <li key={r.key}><span>{r.text}</span><span className={`dc-pill ${r.state === '差し戻し' ? 'dc-pill-danger' : 'dc-pill-ok'}`}>{r.state}</span></li>)}
          </ul>
        )}
      </section>
    </div>
  )
}
