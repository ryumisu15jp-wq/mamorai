// [勤務員アプリ] 勤怠カレンダー。デザインキャンバスの Calendar に対応。
//   上下番の記録から、日ごとの勤務（上番・下番・実働）がわかる。時刻が違うときは、その日を指定して訂正を依頼する。
import { useEffect, useMemo, useState } from 'react'
import { loadAttendanceMonth, type AttendanceDay } from './attendanceApi.js'
import { dateOf, dayDate, daysInMonth, dayState, firstWeekday, fmtMinutes, kindOf, shiftMonth, ymOf } from './calendarLogic.js'

const WD = ['日', '月', '火', '水', '木', '金', '土']

export function CalendarScreen({ onRequest }: { onRequest: (date: string) => void }): JSX.Element {
  const todayStr = dateOf(new Date())
  const thisYm = ymOf(new Date())
  const [ym, setYm] = useState(thisYm)
  const [rows, setRows] = useState<AttendanceDay[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [sel, setSel] = useState<string>(todayStr)

  useEffect(() => {
    let live = true
    setLoading(true); setErr(null)
    loadAttendanceMonth(ym)
      .then((d) => { if (live) { setRows(d); setLoading(false) } })
      .catch((e: unknown) => { if (live) { setErr(e instanceof Error ? e.message : '読み込めませんでした'); setLoading(false) } })
    return () => { live = false }
  }, [ym])

  const byDate = useMemo(() => new Map(rows.map((r) => [r.date, r])), [rows])
  const blanks = firstWeekday(ym)
  const n = daysInMonth(ym)
  const [y, m] = ym.split('-').map(Number) as [number, number]
  const move = (delta: number): void => {
    const next = shiftMonth(ym, delta)
    setYm(next)
    setSel(next === thisYm ? todayStr : dayDate(next, 1))
  }
  const rec = byDate.get(sel)
  const st = dayState(rec)
  const selDay = Number(sel.slice(8, 10))

  return (
    <div className="dc-page">
      <p className="dc-lead">上下番の記録から、日ごとの勤務がわかります。</p>
      <section className="dc-card dc-cal" aria-label={`${y}年${m}月`}>
        <div className="dc-cal-head">
          <button type="button" className="dc-cal-nav" aria-label="前の月" onClick={() => move(-1)}>‹</button>
          <h2>{y}年{m}月</h2>
          <button type="button" className="dc-cal-nav" aria-label="次の月" disabled={ym >= thisYm} onClick={() => move(1)}>›</button>
        </div>
        <div className="dc-wd" aria-hidden="true">{WD.map((w, i) => <span key={w} className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>{w}</span>)}</div>
        <div className="dc-days">
          {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} aria-hidden="true" />)}
          {Array.from({ length: n }, (_, i) => {
            const d = dayDate(ym, i + 1)
            const kind = kindOf(byDate.get(d))
            return (
              <button key={d} type="button" className={`dc-d${d === todayStr ? ' today' : ''}`} aria-pressed={d === sel}
                aria-label={`${m}月${i + 1}日${kind === 'work' ? ' 勤務' : kind === 'leave' ? ' 休暇' : kind === 'fix' ? ' 訂正の依頼中' : ''}`}
                onClick={() => setSel(d)}>
                <span>{i + 1}</span><i className={kind === 'none' ? '' : kind} />
              </button>
            )
          })}
        </div>
        <div className="dc-legend" aria-hidden="true">
          <span><i style={{ background: 'var(--mm-ok)' }} />勤務</span>
          <span><i style={{ background: 'var(--mm-primary)' }} />休暇</span>
          <span><i style={{ background: 'var(--mm-warn)' }} />訂正の依頼中</span>
        </div>
      </section>

      {err !== null && <p className="dc-err" role="alert">{err}</p>}

      <section className="dc-card dc-day" aria-label="選んだ日の勤務" aria-busy={loading}>
        <div className="dc-day-head">
          <h2>{m}月{selDay}日の勤務</h2>
          <span className={`dc-pill dc-pill-${st.tone === 'ok' ? 'ok' : st.tone === 'blue' ? 'blue' : st.tone === 'warn' ? 'warn' : 'gray'}`}>{st.label}</span>
        </div>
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

      <button type="button" className="dc-btn-sub" onClick={() => onRequest(sel)}>時刻が違うときは訂正を依頼する</button>
    </div>
  )
}
