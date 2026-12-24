// [勤務員アプリ] 勤怠カレンダー。デザインキャンバスの Calendar に対応。
//   上下番の記録から、日ごとの勤務（上番・下番・実働）がわかる。時刻が違うときは、その日を指定して訂正を依頼する。
import { useEffect, useMemo, useState } from 'react'
import { loadAttendanceMonth, type AttendanceDay } from './attendanceApi.js'
import { loadShiftMonth, type ShiftMonthData } from './shiftMonthApi.js'
import { submitHope, type HopeCode } from '../../features/shift/shiftHopeApi.js'
import type { Staff } from '../staff.js'
import { HOPE_LABEL, dateOf, dayDate, daysInMonth, dayState, firstWeekday, fmtMinutes, hopeCounts, hopeEditable, hopesFromDb, kindOf, maxMonth, nextHope, patternLine, shiftMonth, ymOf, type Hope } from './calendarLogic.js'

const WD = ['日', '月', '火', '水', '木', '金', '土']

export function CalendarScreen({ onRequest, staff, site }: { onRequest: (date: string) => void; staff: Staff; site: string }): JSX.Element {
  const todayStr = dateOf(new Date())
  const thisYm = ymOf(new Date())
  const [ym, setYm] = useState(thisYm)
  const [rows, setRows] = useState<AttendanceDay[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [sel, setSel] = useState<string>(todayStr)
  const [mode, setMode] = useState<'record' | 'hope'>('record')
  const [sm, setSm] = useState<ShiftMonthData>({ patterns: [], days: {}, hope: null })
  const [hopes, setHopes] = useState<Record<number, Hope>>({})
  const [note, setNote] = useState('')
  const [dirty, setDirty] = useState(false)
  const [sent, setSent] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    setLoading(true); setErr(null)
    loadAttendanceMonth(ym)
      .then((d) => { if (live) { setRows(d); setLoading(false) } })
      .catch((e: unknown) => { if (live) { setErr(e instanceof Error ? e.message : '読み込めませんでした'); setLoading(false) } })
    return () => { live = false }
  }, [ym])

  // 予定（公開された勤務表）と、出した希望。月を替えるたびに読み直す
  useEffect(() => {
    let live = true
    setDirty(false); setSent(null)
    loadShiftMonth(ym).then((d) => { if (live) { setSm(d); setHopes(hopesFromDb(d.hope?.days, daysInMonth(ym))); setNote(d.hope?.note ?? '') } })
      .catch(() => { if (live) { setSm({ patterns: [], days: {}, hope: null }); setHopes({}); setNote('') } })
    return () => { live = false }
  }, [ym])

  const byDate = useMemo(() => new Map(rows.map((r) => [r.date, r])), [rows])
  const blanks = firstWeekday(ym)
  const n = daysInMonth(ym)
  const [y, m] = ym.split('-').map(Number) as [number, number]
  const move = (delta: number): void => {
    if (dirty && !window.confirm('提出していない希望があります。捨てて月を変えますか？')) return
    const next = shiftMonth(ym, delta)
    setYm(next)
    setSel(next === thisYm ? todayStr : dayDate(next, 1))
  }
  const rec = byDate.get(sel)
  const pat = useMemo(() => new Map(sm.patterns.map((p) => [p.key, p])), [sm.patterns])
  const counts = hopeCounts(hopes)
  const tapDay = (d: string, dn: number): void => {
    setSel(d)
    if (mode !== 'hope' || !hopeEditable(d, todayStr)) return
    setHopes((p) => ({ ...p, [dn]: nextHope(p[dn] ?? '') }))
    setDirty(true); setSent(null)
  }
  const submit = (): void => {
    const days: Record<number, HopeCode> = {}
    for (const [k, v] of Object.entries(hopes)) if (v !== '') days[Number(k)] = v as HopeCode
    void submitHope({ staffNo: staff.no, name: staff.name, site, ym, days, note, submittedAt: ym })
      .then(() => { setDirty(false); setSent(`${m}月の希望を提出しました（勤務可${counts.ok}・夜勤${counts.night}・休み${counts.off}）。出し直すと上書きされます。`) })
      .catch((e: unknown) => setSent(e instanceof Error && e.message !== '' ? `提出できませんでした：${e.message}` : '提出に失敗しました。通信状況をご確認ください。'))
  }
  const st = dayState(rec)
  const selDay = Number(sel.slice(8, 10))

  return (
    <div className="dc-page">
      <div className="dc-seg" role="tablist" aria-label="表示">
        <button type="button" role="tab" aria-selected={mode === 'record'} onClick={() => setMode('record')}>勤務の記録・予定</button>
        <button type="button" role="tab" aria-selected={mode === 'hope'} onClick={() => setMode('hope')}>勤務希望を出す</button>
      </div>
      <p className="dc-lead">{mode === 'record' ? '上下番の記録と、会社が公開した勤務の予定がわかります。' : '日付をタップして、勤務可 → 夜勤希望 → 休み希望 → なし の順に切り替えます。'}</p>
      <section className="dc-card dc-cal" aria-label={`${y}年${m}月`}>
        <div className="dc-cal-head">
          <button type="button" className="dc-cal-nav" aria-label="前の月" onClick={() => move(-1)}>‹</button>
          <h2>{y}年{m}月</h2>
          <button type="button" className="dc-cal-nav" aria-label="次の月" disabled={ym >= maxMonth(thisYm)} onClick={() => move(1)}>›</button>
        </div>
        <div className="dc-wd" aria-hidden="true">{WD.map((w, i) => <span key={w} className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>{w}</span>)}</div>
        <div className="dc-days">
          {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} aria-hidden="true" />)}
          {Array.from({ length: n }, (_, i) => {
            const d = dayDate(ym, i + 1)
            const kind = kindOf(byDate.get(d))
            const sk = sm.days[i + 1]?.key
            const hp = hopes[i + 1] ?? ''
            const editable = mode === 'hope' && hopeEditable(d, todayStr)
            return (
              <button key={d} type="button" className={`dc-d${d === todayStr ? ' today' : ''}${mode === 'hope' && hp !== '' ? ` hp-${hp}` : ''}${mode === 'hope' && !editable ? ' locked' : ''}`} aria-pressed={d === sel}
                aria-label={`${m}月${i + 1}日${sk !== undefined ? ` 予定 ${pat.get(sk)?.label ?? sk}` : ''}${mode === 'hope' && hp !== '' ? ` 希望 ${HOPE_LABEL[hp]}` : ''}${kind === 'work' ? ' 勤務' : kind === 'leave' ? ' 休暇' : kind === 'fix' ? ' 訂正の依頼中' : ''}`}
                onClick={() => tapDay(d, i + 1)}>
                <span>{i + 1}</span>
                {mode === 'hope' ? <em className="dc-sk">{hp !== '' ? hp : ''}</em> : <em className="dc-sk">{sk ?? ''}</em>}
                {mode === 'record' ? <i className={kind === 'none' ? '' : kind} /> : <i />}
              </button>
            )
          })}
        </div>
        {mode === 'record' ? (
          <div className="dc-legend" aria-hidden="true">
            <span><i style={{ background: 'var(--mm-ok)' }} />勤務</span>
            <span><i style={{ background: 'var(--mm-primary)' }} />休暇</span>
            <span><i style={{ background: 'var(--mm-warn)' }} />訂正の依頼中</span>
            <span>日の下の記号＝予定</span>
          </div>
        ) : (
          <div className="dc-legend" aria-hidden="true"><span>可＝勤務可</span><span>夜＝夜勤希望</span><span>休＝休み希望</span></div>
        )}
      </section>

      {err !== null && <p className="dc-err" role="alert">{err}</p>}

      {mode === 'hope' ? (
        <section className="dc-card dc-day" aria-label="勤務希望の提出">
          <div className="dc-day-head"><h2>{m}月の希望</h2><span className="dc-pill dc-pill-gray">勤務可{counts.ok}・夜勤{counts.night}・休み{counts.off}</span></div>
          <label className="dc-note-l">備考（任意）
            <input className="dc-note-i" value={note} maxLength={200} onChange={(e) => { setNote(e.target.value); setDirty(true); setSent(null) }} placeholder="連続勤務の希望・通院日 など" />
          </label>
          <button type="button" className="dc-btn" disabled={!dirty} onClick={submit}>この内容で提出する</button>
          {sent !== null && <p className="dc-lead" role="status">{sent}</p>}
          {sm.hope !== null && !dirty && sent === null && <p className="dc-lead">提出済みです。変えたいときは、直して、もう一度提出してください。</p>}
        </section>
      ) : (
      <section className="dc-card dc-day" aria-label="選んだ日の勤務" aria-busy={loading}>
        <div className="dc-day-head">
          <h2>{m}月{selDay}日の勤務</h2>
          <span className={`dc-pill dc-pill-${st.tone === 'ok' ? 'ok' : st.tone === 'blue' ? 'blue' : st.tone === 'warn' ? 'warn' : 'gray'}`}>{st.label}</span>
        </div>
        {sm.days[selDay] !== undefined && (
          <div className="dc-kv"><span>予定</span><span>{patternLine(pat.get(sm.days[selDay]!.key), sm.days[selDay]!.key)}　{sm.days[selDay]!.site}</span></div>
        )}
        {rec === undefined || (!rec.work && !rec.leave) ? (
          <p className="dc-lead">{loading ? '読み込み中…' : 'この日の上下番の記録はありません。押し忘れなどは、訂正を依頼できます。'}</p>
        ) : (<>
          {rec.work && (<>
            <div className="dc-kv"><span>現場・勤務枠</span><span>{[rec.site, rec.slot].filter(Boolean).join(' ')}</span></div>
            <div className="dc-kv"><span>上番</span><span className="dc-num">{rec.onduty ?? '—'}</span></div>
            <div className="dc-kv"><span>下番</span><span className="dc-num">{rec.offduty ?? '—'}</span></div>
            <div className="dc-kv"><span>実働</span><b className="dc-num">{fmtMinutes(rec.minutes)}</b></div>
          </>)}
          {rec.leave && <div className="dc-kv"><span>休暇</span><span>承認済み</span></div>}
        </>)}
      </section>
      )}

      {mode === 'record' && <button type="button" className="dc-btn-sub" onClick={() => onRequest(sel)}>時刻が違うときは訂正を依頼する</button>}
    </div>
  )
}
