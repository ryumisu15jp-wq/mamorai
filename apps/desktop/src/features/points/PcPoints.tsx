// [管理コンソール] ポイント付与。理由のプリセットから選んで付与し、残高と履歴を見る。月の予算・期限・理由の設定もここ。
//   1pt=1円相当。付与できる範囲（全員／担当現場）と、設定を変えられるかは、権限ロール設定（points_grant / points_budget）で決まる。
import { useCallback, useEffect, useMemo, useState } from 'react'
import { isSupabaseConfigured } from '../../lib/supabaseClient.js'
import {
  loadSettings, saveSettings, loadBalances, loadLedger, grantPoints, cancelGrant, DEFAULT_REASONS,
  type PointSettings, type PointBalance, type PointEntry, type PointReason,
} from './pointsApi.js'

const fmtDate = (iso: string): string => new Date(iso).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const fmtDay = (iso: string): string => new Date(iso).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' })

export function PcPoints(): JSX.Element {
  const [settings, setSettings] = useState<PointSettings | null>(null)
  const [balances, setBalances] = useState<PointBalance[]>([])
  const [ledger, setLedger] = useState<PointEntry[]>([])
  const [filter, setFilter] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // 付与フォーム
  const [staffId, setStaffId] = useState('')
  const [reasonKey, setReasonKey] = useState('')
  const [reasonText, setReasonText] = useState('')
  const [points, setPoints] = useState('')
  // 設定フォーム
  const [budget, setBudget] = useState('')
  const [expiry, setExpiry] = useState('12')
  const [reasons, setReasons] = useState<PointReason[]>([])

  const load = useCallback(() => {
    if (!isSupabaseConfigured()) { setErr('ポイントは、本番（データベースにつないだ状態）で使えます'); return }
    Promise.all([loadSettings(), loadBalances(), loadLedger(filter)])
      .then(([s, b, l]) => {
        setSettings(s); setBalances(b); setLedger(l); setErr(null)
        setBudget(s.monthlyBudget === null ? '' : String(s.monthlyBudget)); setExpiry(String(s.expiryMonths))
        setReasons(s.reasons.length > 0 ? s.reasons : DEFAULT_REASONS)
      })
      .catch((e: Error) => setErr(e.message))
  }, [filter])
  useEffect(() => { load() }, [load])

  const presets = settings !== null && settings.reasons.length > 0 ? settings.reasons : DEFAULT_REASONS
  const remaining = settings === null || settings.monthlyBudget === null ? null : Math.max(0, settings.monthlyBudget - settings.usedThisMonth)
  const pickReason = (key: string): void => {
    setReasonKey(key)
    const p = presets.find((r) => r.label === key)
    if (p !== undefined) { setReasonText(p.label); setPoints(String(p.points)) }
  }
  const pts = Number(points)
  const canSubmit = !busy && staffId !== '' && reasonText.trim() !== '' && Number.isInteger(pts) && pts >= 1 && pts <= 1000

  const run = (fn: () => Promise<unknown>, done: string): void => {
    setBusy(true); setMsg(null)
    fn().then(() => { setMsg(done); load() }).catch((e: Error) => setMsg(e.message)).finally(() => setBusy(false))
  }
  const grant = (): void => {
    const name = balances.find((b) => b.staffId === staffId)?.name ?? ''
    run(() => grantPoints(staffId, pts, reasonText.trim()).then(() => { setPoints(''); setReasonKey(''); setReasonText('') }), `${name} さんに ${pts} ポイントを付与しました`)
  }
  const cancel = (e: PointEntry): void => {
    if (!window.confirm(`${e.name} さんの「${e.reason}」${e.points}ポイントの付与を取り消します。よろしいですか？`)) return
    run(() => cancelGrant(e.id), '付与を取り消しました')
  }
  const save = (): void => {
    const b = budget.trim() === '' ? null : Number(budget)
    const x = Number(expiry)
    if (b !== null && (!Number.isInteger(b) || b < 0)) { setMsg('月の予算は、0以上の整数で入れてください（空にすると上限なし）'); return }
    if (!Number.isInteger(x) || x < 1 || x > 60) { setMsg('期限は、1〜60か月で入れてください'); return }
    run(() => saveSettings(b, x, reasons.filter((r) => r.label.trim() !== '')), '設定を保存しました')
  }
  const names = useMemo(() => new Map(balances.map((b) => [b.staffId, b])), [balances])

  return (
    <div className="page">
      <header className="page-head">
        <h1>ポイント付与</h1>
        <span className="muted">1ポイント＝1円相当。会社から勤務員へ付与します。</span>
      </header>
      {err !== null && <p className="field-err" role="alert">{err}</p>}
      {msg !== null && <p className="dc-note" role="status">{msg}</p>}

      {settings !== null && (
        <section className="card" aria-label="今月の予算">
          <div className="card-b pc-pt-summary">
            <div><span className="muted">今月の付与</span><b>{settings.usedThisMonth.toLocaleString()} pt</b></div>
            <div><span className="muted">月の予算</span><b>{settings.monthlyBudget === null ? '上限なし' : `${settings.monthlyBudget.toLocaleString()} pt`}</b></div>
            <div><span className="muted">今月あと</span><b>{remaining === null ? '—' : `${remaining.toLocaleString()} pt`}</b></div>
            <div><span className="muted">有効期限</span><b>付与から{settings.expiryMonths}か月</b></div>
          </div>
        </section>
      )}

      {settings?.canGrant === true && (
        <section className="card" aria-label="ポイントを付与">
          <div className="card-h"><h2>付与する</h2></div>
          <div className="card-b pc-pt-form">
            <label>勤務員
              <select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                <option value="">選んでください</option>
                {balances.map((b) => <option key={b.staffId} value={b.staffId}>{b.staffNo}　{b.name}（残高 {b.balance} pt）</option>)}
              </select>
            </label>
            <label>理由のプリセット
              <select value={reasonKey} onChange={(e) => pickReason(e.target.value)}>
                <option value="">（自由に入力）</option>
                {presets.map((r) => <option key={r.label} value={r.label}>{r.label}（{r.points} pt）</option>)}
              </select>
            </label>
            <label>理由<input type="text" value={reasonText} maxLength={60} onChange={(e) => { setReasonText(e.target.value); setReasonKey('') }} placeholder="例：他現場への応援" /></label>
            <label>ポイント（1〜1000）<input type="number" min={1} max={1000} value={points} onChange={(e) => setPoints(e.target.value)} /></label>
            <button type="button" className="btn btn-primary" disabled={!canSubmit} onClick={grant}>{busy ? '処理中…' : '付与する'}</button>
          </div>
        </section>
      )}

      <section className="card" aria-label="残高">
        <div className="card-h"><h2>勤務員ごとの残高</h2><span className="muted">{balances.length}人</span></div>
        <div className="card-b">
          <table className="pc-pt">
            <thead><tr><th>No.</th><th>氏名</th><th>残高</th><th>今月の付与</th><th /></tr></thead>
            <tbody>
              {balances.map((b) => (
                <tr key={b.staffId} className={filter === b.staffId ? 'is-on' : ''}>
                  <td>{b.staffNo}</td><td>{b.name}</td><td><b>{b.balance.toLocaleString()}</b> pt</td><td>{b.grantedThisMonth} pt</td>
                  <td><button type="button" className="btn" onClick={() => setFilter(filter === b.staffId ? null : b.staffId)}>{filter === b.staffId ? '全員の履歴に戻す' : '履歴を見る'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" aria-label="履歴">
        <div className="card-h"><h2>付与の履歴</h2><span className="muted">{filter !== null ? `${names.get(filter)?.name ?? ''} さんのみ` : '直近100件'}</span></div>
        <div className="card-b">
          {ledger.length === 0 ? <p className="muted">まだ履歴がありません。</p> : (
            <table className="pc-pt">
              <thead><tr><th>日時</th><th>勤務員</th><th>理由</th><th>pt</th><th>付与者</th><th>期限</th><th /></tr></thead>
              <tbody>
                {ledger.map((e) => (
                  <tr key={e.id} className={e.kind === 'cancel' || e.cancelled ? 'is-void' : ''}>
                    <td>{fmtDate(e.at)}</td><td>{e.name}</td><td>{e.reason}{e.cancelled ? '（取り消し済み）' : ''}</td>
                    <td>{e.points > 0 ? `+${e.points}` : e.points}</td><td className="muted">{e.by ?? '—'}</td>
                    <td className="muted">{e.expiresAt !== null ? fmtDay(e.expiresAt) : '—'}</td>
                    <td>{settings?.canGrant === true && e.kind === 'grant' && !e.cancelled && <button type="button" className="btn jy-btn-danger" disabled={busy} onClick={() => cancel(e)}>取り消す</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {settings?.canConfigure === true && (
        <section className="card" aria-label="予算と理由の設定">
          <div className="card-h"><h2>予算・期限・理由の設定</h2></div>
          <div className="card-b pc-pt-form">
            <label>月の予算（pt。空にすると上限なし）<input type="number" min={0} value={budget} onChange={(e) => setBudget(e.target.value)} /></label>
            <label>有効期限（付与から何か月）<input type="number" min={1} max={60} value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
            <fieldset className="pc-pt-reasons">
              <legend>理由のプリセット（付与の画面で選べる）</legend>
              {reasons.map((r, i) => (
                <div key={i} className="pc-pt-reason">
                  <input type="text" value={r.label} maxLength={60} onChange={(e) => setReasons(reasons.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} aria-label={`理由 ${i + 1}`} />
                  <input type="number" min={1} max={1000} value={r.points} onChange={(e) => setReasons(reasons.map((x, j) => (j === i ? { ...x, points: Number(e.target.value) } : x)))} aria-label={`ポイント ${i + 1}`} />
                  <button type="button" className="btn" onClick={() => setReasons(reasons.filter((_, j) => j !== i))}>削除</button>
                </div>
              ))}
              <button type="button" className="btn" disabled={reasons.length >= 30} onClick={() => setReasons([...reasons, { label: '', points: 10 }])}>理由を足す</button>
            </fieldset>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>設定を保存</button>
          </div>
        </section>
      )}
    </div>
  )
}
