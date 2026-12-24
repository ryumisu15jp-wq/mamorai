// [管理コンソール] シフト管理表。現場×月の勤務表を、区分を選んでセルに塗るだけで作る。
//   勤務時間・週の上限（40時間）・日別の体制は、input-core の summarizeShiftTable（画面側で作り直さない）。
//   保存先は現場PCと同じ shift_snapshots。勤務員の希望（可・夜・休）は、空いているセルにだけ反映する。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { applyHopesToGrid, monthDays, patternHours, summarizeShiftTable, type ShiftPattern } from '@mamorai/input-core'
import { listSites, type JyobanSite } from '../jyoban/jyobanApi.js'
import { loadShiftTable, saveShiftTable, savePatterns, setPublished, type ShiftTableData } from './shiftTableApi.js'

const DOW = ['日', '月', '火', '水', '木', '金', '土']
const jstMonth = (): string => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 7)
const shiftMonth = (ym: string, d: number): string => { const [y, m] = ym.split('-').map(Number); const t = new Date(Date.UTC(y!, m! - 1 + d, 1)); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}` }
const clsOf = (p: ShiftPattern | undefined): string => (p === undefined || p.key === '' ? '' : !p.working ? 'sc-off' : p.end <= p.start ? 'sc-night' : 'sc-day')
const blankPattern = (): ShiftPattern => ({ key: '', label: '', start: '09:00', end: '18:00', breakMin: 60, working: true })

export function PcShiftTable(): JSX.Element {
  const [sites, setSites] = useState<JyobanSite[]>([])
  const [siteId, setSiteId] = useState('')
  const [ym, setYm] = useState(jstMonth)
  const [data, setData] = useState<ShiftTableData | null>(null)
  const [grid, setGrid] = useState<Record<string, string[]>>({})
  const [brush, setBrush] = useState<string>('')        // 塗る区分（空＝消す）
  const [dirty, setDirty] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [editPat, setEditPat] = useState<ShiftPattern[] | null>(null)
  const painting = useRef(false)

  const days = useMemo(() => monthDays(ym), [ym])
  useEffect(() => { listSites().then((s) => { const a = s.filter((x) => x.isActive); setSites(a); setSiteId((p) => (p !== '' ? p : a[0]?.id ?? '')) }).catch((e: Error) => setErr(e.message)) }, [])
  useEffect(() => { const up = (): void => { painting.current = false }; window.addEventListener('mouseup', up); return () => window.removeEventListener('mouseup', up) }, [])

  const load = useCallback(() => {
    if (siteId === '') return
    setData(null); setErr(null); setMsg(null)
    loadShiftTable(siteId, ym).then((d) => {
      const n = monthDays(ym).length
      const g: Record<string, string[]> = {}
      for (const s of d.staff) { const row = [...(d.grid[s.no] ?? [])]; while (row.length < n) row.push(''); g[s.no] = row.slice(0, n) }
      setData(d); setGrid(g); setDirty(false)
      setBrush((b) => (d.patterns.some((p) => p.key === b) ? b : d.patterns.find((p) => p.working)?.key ?? ''))
    }).catch((e: Error) => setErr(e.message))
  }, [siteId, ym])
  useEffect(load, [load])

  const guard = (): boolean => !dirty || window.confirm('保存していない変更があります。捨てて切り替えますか？')
  const patterns = data?.patterns ?? []
  const byKey = useMemo(() => new Map(patterns.map((p) => [p.key, p])), [patterns])
  const sum = useMemo(() => summarizeShiftTable(patterns, days, grid), [patterns, days, grid])
  const canEdit = data?.canEdit === true
  const hopeOf = useMemo(() => { const m = new Map<string, Record<string, string>>(); for (const h of data?.hopes ?? []) m.set(h.staffNo, h.days); return m }, [data])

  const paint = (no: string, i: number): void => {
    if (!canEdit) return
    setGrid((g) => { const row = [...(g[no] ?? [])]; if (row[i] === brush) return g; row[i] = brush; return { ...g, [no]: row } })
    setDirty(true)
  }
  const applyHopes = (): void => {
    const night = patterns.find((p) => p.working && p.end <= p.start)?.key ?? ''
    const day = patterns.find((p) => p.working && p.end > p.start)?.key ?? ''
    const off = patterns.find((p) => !p.working && (p.label.includes('公休') || p.key === '休'))?.key ?? patterns.find((p) => !p.working)?.key ?? ''
    const r = applyHopesToGrid(grid, days.length, (data?.hopes ?? []).map((h) => ({ staffNo: h.staffNo, days: h.days })), { off, night, day })
    setGrid(r.grid); if (r.filled > 0) setDirty(true)
    setMsg(r.filled > 0 ? `勤務員の希望を、空いているセル ${r.filled} 個に入れました（保存はまだです）` : '入れられる希望はありませんでした（希望がない、または、すでに入っています）')
  }
  const save = (): void => {
    setBusy(true); setMsg(null)
    saveShiftTable(siteId, ym, grid).then(() => { setDirty(false); setMsg('保存しました') }).catch((e: Error) => setMsg(e.message)).finally(() => setBusy(false))
  }
  const savePat = (): void => {
    if (editPat === null) return
    setBusy(true); setMsg(null)
    savePatterns(editPat).then(() => { setEditPat(null); load(); setMsg('勤務区分を保存しました') }).catch((e: Error) => setMsg(e.message)).finally(() => setBusy(false))
  }
  const hopeCount = data?.hopes.length ?? 0
  const togglePublish = (): void => {
    if (data === null) return
    if (dirty) { setMsg('先に「保存する」を押してください'); return }
    const next = !data.published
    if (next && !window.confirm('この月の勤務表を、勤務員のアプリに公開します。よろしいですか？（公開後の修正は、すぐ勤務員に見えます）')) return
    setBusy(true); setMsg(null)
    setPublished(siteId, ym, next).then(() => { setData({ ...data, published: next }); setMsg(next ? '勤務員に公開しました' : '公開を取り下げました') }).catch((e: Error) => setMsg(e.message)).finally(() => setBusy(false))
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="page-title">シフト管理表</h1>
        <label className="fl">現場
          <select className="input" value={siteId} onChange={(e) => { if (guard()) setSiteId(e.target.value) }}>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <span className="row-actions">
          <button type="button" className="btn" onClick={() => { if (guard()) setYm(shiftMonth(ym, -1)) }}>◀ 前月</button>
          <b>{ym.replace('-', '年')}月</b>
          <button type="button" className="btn" onClick={() => { if (guard()) setYm(shiftMonth(ym, 1)) }}>次月 ▶</button>
        </span>
      </header>
      {err !== null && <p className="field-err" role="alert">{err}</p>}
      {sites.length === 0 && err === null && <p className="muted">現場がまだありません。「現場の設定」で現場を追加してください。</p>}

      {data !== null && (
        <>
          <section className="card" aria-label="勤務区分">
            <div className="card-b sc-legend">
              {canEdit && <button type="button" className={`sc-chip${brush === '' ? ' is-on' : ''}`} onClick={() => setBrush('')} aria-pressed={brush === ''}>消す</button>}
              {patterns.map((p) => (
                <button key={p.key} type="button" className={`sc-chip ${clsOf(p)}${brush === p.key ? ' is-on' : ''}`} onClick={() => setBrush(p.key)} aria-pressed={brush === p.key} disabled={!canEdit}
                  title={p.working ? `${p.start}〜${p.end}　休憩${p.breakMin}分　実働${patternHours(p)}時間` : '出勤に数えない'}>
                  {p.key}<i>{p.label}{p.working ? `　${patternHours(p)}h` : ''}</i>
                </button>
              ))}
              {canEdit && <button type="button" className="btn" onClick={() => setEditPat(patterns.map((p) => ({ ...p })))}>区分を設定</button>}
              <span className="muted">{canEdit ? '区分を選んで、セルをクリック（ドラッグで続けて塗れます）' : 'このロールは見るだけです'}</span>
            </div>
          </section>

          {editPat !== null && (
            <section className="card" aria-label="勤務区分の設定">
              <div className="card-h"><h2>勤務区分の設定（会社全体）</h2></div>
              <div className="card-b">
                <table className="pc-pt">
                  <thead><tr><th>記号</th><th>名前</th><th>開始</th><th>終了</th><th>休憩(分)</th><th>出勤に数える</th><th></th></tr></thead>
                  <tbody>
                    {editPat.map((p, i) => {
                      const set = (f: Partial<ShiftPattern>): void => setEditPat(editPat.map((x, k) => (k === i ? { ...x, ...f } : x)))
                      return (
                        <tr key={i}>
                          <td><input className="input" style={{ width: 56 }} value={p.key} maxLength={3} onChange={(e) => set({ key: e.target.value })} aria-label="記号" /></td>
                          <td><input className="input" style={{ width: 110 }} value={p.label} maxLength={20} onChange={(e) => set({ label: e.target.value })} aria-label="名前" /></td>
                          <td><input className="input" type="time" value={p.start} disabled={!p.working} onChange={(e) => set({ start: e.target.value })} aria-label="開始" /></td>
                          <td><input className="input" type="time" value={p.end} disabled={!p.working} onChange={(e) => set({ end: e.target.value })} aria-label="終了" /></td>
                          <td><input className="input" type="number" min={0} max={480} style={{ width: 72 }} value={p.breakMin} disabled={!p.working} onChange={(e) => set({ breakMin: Number(e.target.value) })} aria-label="休憩" /></td>
                          <td><input type="checkbox" checked={p.working} onChange={(e) => set({ working: e.target.checked })} aria-label="出勤に数える" /></td>
                          <td><button type="button" className="btn jy-btn-danger" onClick={() => setEditPat(editPat.filter((_, k) => k !== i))}>削除</button></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <span className="row-actions">
                  <button type="button" className="btn" disabled={editPat.length >= 40} onClick={() => setEditPat([...editPat, blankPattern()])}>＋ 区分を足す</button>
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={savePat}>この区分を保存</button>
                  <button type="button" className="btn" onClick={() => setEditPat(null)}>閉じる</button>
                </span>
                <p className="muted">終了が開始より早い（または同じ）ときは、翌日の終了として数えます。使っている区分を消すと、保存済みの勤務表のその記号は「未登録」になり、次の保存でエラーになります。</p>
              </div>
            </section>
          )}

          <section className="card" aria-label="月次シフト表">
            <div className="card-h">
              <h2>{sites.find((s) => s.id === siteId)?.name ?? ''}</h2>
              <span className="muted">{data.staff.length}名 ／ 提出された希望 {hopeCount}名分</span>
              <span className={data.published ? 'chip h-ok' : 'chip'}>{data.published ? '勤務員に公開中' : '未公開（勤務員には見えません）'}</span>
              {dirty && <span className="muted">● 未保存の変更</span>}
              {canEdit && <span className="row-actions" style={{ marginLeft: 'auto' }}>
                <button type="button" className="btn btn-secondary" onClick={applyHopes} disabled={hopeCount === 0}>勤務員の希望を反映</button>
                <button type="button" className="btn" onClick={togglePublish} disabled={busy}>{data.published ? '公開を取り下げる' : '勤務員に公開する'}</button>
                <button type="button" className="btn btn-primary" onClick={save} disabled={busy || !dirty}>{busy ? '保存中…' : '保存する'}</button>
              </span>}
            </div>
            {msg !== null && <p className={msg.startsWith('保存しました') || msg.startsWith('勤務') || msg.startsWith('公開') ? 'dc-note' : 'field-err'} role="status" style={{ padding: '0 16px' }}>{msg}</p>}
            <div className="card-b" style={{ padding: 0 }}>
              {data.staff.length === 0 ? <p className="muted" style={{ padding: 16 }}>この現場に所属する勤務員がいません。勤務員の登録で、担当現場を設定してください。</p> : (
                <div className="sm-scroll">
                  <table className="sm-tbl">
                    <thead>
                      <tr>
                        <th className="sm-name sm-sticky">氏名</th>
                        {days.map((d) => <th key={d.date} className={`sm-d ${d.dow === 0 ? 'sm-sun' : d.dow === 6 ? 'sm-sat' : ''}`}>{d.day}<br /><small>{DOW[d.dow]}</small></th>)}
                        <th className="sm-sum">日数</th><th className="sm-sum">時間</th><th className="sm-sum">週40h</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.staff.map((s) => {
                        const st = sum.staff[s.no]
                        return (
                          <tr key={s.no}>
                            <td className="sm-name sm-sticky">{s.name}<small className="muted"> {s.no}</small></td>
                            {days.map((d, i) => {
                              const k = grid[s.no]?.[i] ?? ''
                              const p = byKey.get(k)
                              const h = hopeOf.get(s.no)?.[String(d.day)]
                              return (
                                <td key={d.date} className={`sm-cell ${clsOf(p)}${k !== '' && p === undefined ? ' sc-x' : ''}${d.dow === 0 ? ' sm-sun-c' : d.dow === 6 ? ' sm-sat-c' : ''}`}
                                  onMouseDown={() => { painting.current = true; paint(s.no, i) }} onMouseEnter={() => { if (painting.current) paint(s.no, i) }}>
                                  <button type="button" className="sm-btn" title={`${s.name} ${d.day}日${h !== undefined ? `（希望: ${h}）` : ''}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); paint(s.no, i) } }}>
                                    {k !== '' ? k : h !== undefined ? <span className="sm-hope">{h}</span> : ''}
                                  </button>
                                </td>
                              )
                            })}
                            <td className="sm-sum">{st?.workDays ?? 0}</td>
                            <td className="sm-sum">{st?.hours ?? 0}</td>
                            <td className="sm-sum">{st?.overWeek === true ? <b className="field-err" title="週40時間を超える週があります">超過</b> : '—'}</td>
                          </tr>
                        )
                      })}
                      <tr className="sm-total">
                        <td className="sm-name sm-sticky">体制（出勤数）</td>
                        {sum.headcount.map((n, i) => <td key={i} className={`sm-hc ${n === 0 ? 'sm-zero' : ''}`}>{n}</td>)}
                        <td className="sm-sum">{sum.headcount.reduce((a, b) => a + b, 0)}</td><td className="sm-sum">{Math.round(sum.dayHours.reduce((a, b) => a + b, 0) * 10) / 10}</td><td />
                      </tr>
                      <tr className="sm-total">
                        <td className="sm-name sm-sticky">総時間（h）</td>
                        {sum.dayHours.map((h, i) => <td key={i} className="sm-hc">{h}</td>)}
                        <td colSpan={3} />
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
          <p className="muted">「週40h」は、月曜始まりの週ごとの合計です。月をまたぐ週は、この月の分だけの目安です（労務ルールの詳しい判定は「労務」画面）。</p>
        </>
      )}
    </div>
  )
}
