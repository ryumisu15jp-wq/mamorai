// [管理コンソール] 上番ボード（本社・管制・本部・支店）。デザインキャンバスの PcBoard に対応。
//   今日の現場ごとの上番の状況、指標、「対応が必要」。現場の行を押すと、現場の今日（勤務枠ごとの詳細・訂正）を開く。
//   判定は input-core の computeCrewStatus に任せ、足し合わせるだけ（boardSummary.ts）。30秒ごとに読み直す。
import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchBoard, type BoardData } from './jyobanBoardApi.js'
import { advance } from './boardTime.js'
import { summarizeBoard, STATE_LABEL, type SiteState } from './boardSummary.js'
import { listCorrections } from '../approvals/correctionsApi.js'
import { queueSummary } from '../approvals/correctionsLogic.js'

type Filter = 'all' | SiteState
const hmOf = (iso: string): string => iso.slice(11, 16)
const mdw = (date: string): string => { const d = new Date(`${date}T00:00:00`); return `${d.getMonth() + 1}月${d.getDate()}日（${'日月火水木金土'[d.getDay()]}）` }

export function PcBoard({ onOpenSite, onOpenApprovals, onBadges }: {
  onOpenSite: (siteId: string) => void
  onOpenApprovals: () => void
  onBadges?: (b: { board: number; approvals: number }) => void
}): JSX.Element {
  const [data, setData] = useState<BoardData | null>(null)
  const [fetchedAt, setFetchedAt] = useState(0)
  const [tick, setTick] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [appr, setAppr] = useState({ count: 0, oldest: null as string | null, leadDone: 0 })

  const load = useCallback(async () => {
    try { const d = await fetchBoard('company'); setData(d); setFetchedAt(Date.now()); setErr(null) }
    catch (e) { setErr((e as Error).message) }
    try { setAppr(queueSummary(await listCorrections('company', 'open'))) } catch { /* 承認待ちの件数が取れなくても、ボードは出す */ }
  }, [])
  useEffect(() => { void load(); const t = setInterval(() => { void load() }, 30000); return () => clearInterval(t) }, [load])
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 60000); return () => clearInterval(t) }, [])

  const now = data === null ? '' : advance(data.nowLocal, Math.max(0, Date.now() - fetchedAt))
  const sum = useMemo(() => (data === null ? null : summarizeBoard(data, now)), [data, now, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (sum && onBadges) onBadges({ board: sum.kpi.missing, approvals: appr.count }) }, [sum, appr.count, onBadges])

  const term = q.trim()
  const rows = (sum?.rows ?? []).filter((r) => (filter === 'all' || r.state === filter) && (term === '' || r.name.includes(term) || r.slots.some((s) => s.includes(term))))
  const alerts = (sum?.alerts ?? []).filter((a) => term === '' || a.name.includes(term) || a.siteName.includes(term))
  const count = (s: SiteState): number => (sum?.rows ?? []).filter((r) => r.state === s).length
  const FILTERS: [Filter, string][] = [['all', `すべて ${sum?.rows.length ?? 0}`], ['miss', `未上番あり ${count('miss')}`], ['wait', `上番待ち ${count('wait')}`], ['ok', `全員上番 ${count('ok')}`]]

  return (
    <div className="pc">
      <header className="pc-head">
        <div className="pc-crumb">管理コンソール <span aria-hidden="true">›</span> <b>上番ボード</b></div>
        <div className="pc-titlebar">
          <h1>上番ボード</h1>
          <span className="pc-num pc-sub">{data ? `${mdw(data.date)} ${hmOf(now)}` : '読み込み中…'}</span>
          <span className="pc-live"><i aria-hidden="true" />30秒ごとに更新</span>
          <label className="pc-search"><span className="pc-sr">検索</span><input type="search" placeholder="現場名・氏名で検索" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        </div>
      </header>
      <main className="pc-main">
        {err !== null && <p className="pc-err" role="alert">読み込めませんでした: {err}</p>}
        <div className="pc-kpis">
          <div className="pc-card pc-kpi"><span>今日の現場</span><b>{sum?.kpi.sites ?? '—'}</b></div>
          <div className="pc-card pc-kpi"><span>必要人数</span><b>{sum?.kpi.required ?? '—'}</b></div>
          <div className="pc-card pc-kpi"><span>上番済み</span><b className="ok">{sum?.kpi.onduty ?? '—'}</b></div>
          <div className={`pc-card pc-kpi${(sum?.kpi.missing ?? 0) > 0 ? ' alert' : ''}`}><span>未上番</span><b className="danger">{sum?.kpi.missing ?? '—'}</b></div>
          <div className="pc-card pc-kpi"><span>勤務表外の上番</span><b className="warn">{sum?.kpi.offRoster ?? '—'}</b></div>
          <div className="pc-card pc-kpi"><span>承認待ちの訂正</span><b>{appr.count}</b></div>
        </div>
        <div className="pc-cols">
          <section className="pc-card pc-table-card" aria-label="現場ごとの上番状況">
            <div className="pc-filters" role="group" aria-label="状態で絞り込み">
              {FILTERS.map(([k, label]) => <button key={k} type="button" className="pc-fl" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>)}
            </div>
            <table className="pc-table">
              <thead><tr><th>現場</th><th>勤務帯</th><th className="w200">上番</th><th>状態</th><th className="r">最終更新</th></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={5} className="pc-empty">{data ? '該当する現場はありません' : '読み込み中…'}</td></tr>}
                {rows.map((r) => (
                  <tr key={r.siteId} className={`pc-rw${r.state === 'miss' ? ' miss' : ''}`}>
                    <td><button type="button" className="pc-link" onClick={() => onOpenSite(r.siteId)}><b>{r.name}</b><span>{r.slots.join('・')}</span></button></td>
                    <td className="pc-num">{r.shift}</td>
                    <td><div className="pc-bar-wrap"><div className="pc-bar"><div className={`pc-bar-fill ${r.state}`} style={{ width: `${r.required === 0 ? 0 : Math.min(100, Math.round((r.onduty / r.required) * 100))}%` }} /></div><b className="pc-num">{r.onduty} / {r.required}</b></div></td>
                    <td><span className={`pc-pill ${r.state}`}>{r.state === 'wait' && r.notStarted ? '開始前' : STATE_LABEL[r.state]}</span></td>
                    <td className="pc-num r pc-sub">{r.updatedAt ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <aside className="pc-card pc-alerts" aria-label="対応が必要なこと">
            <div className="pc-alerts-head"><h2>対応が必要</h2><span className="pc-num pc-sub">{alerts.length + (appr.count > 0 ? 1 : 0)}件</span></div>
            {alerts.length === 0 && appr.count === 0 && <p className="pc-empty">いま対応が必要なことはありません。</p>}
            {alerts.map((a) => (
              <div key={a.key} className={`pc-al ${a.kind === 'missing' ? 'danger' : 'warn'}`}>
                <div className="pc-al-top">
                  <b>{a.kind === 'missing' ? `未上番 ・ ${a.name}` : `勤務表外の上番 ・ ${a.name}`}</b>
                  <span className="pc-num pc-sub">{a.kind === 'missing' ? `開始から${a.minutesSince}分` : a.at}</span>
                </div>
                <p>{a.siteName} {a.start}〜{a.kind === 'offroster' ? ` で上番（勤務表に入っていません）` : ` ・ ${a.slotName}`}</p>
                <div className="pc-al-act">
                  {a.phone && <a className={`pc-sb${a.kind === 'missing' ? ' danger' : ''}`} href={`tel:${a.phone}`}>{a.kind === 'missing' ? '電話する' : '本人に電話'}</a>}
                  <button type="button" className="pc-sb" onClick={() => onOpenSite(a.siteId)}>{a.kind === 'missing' ? '現場を開く（代わりを手配）' : '現場を開く'}</button>
                </div>
              </div>
            ))}
            {appr.count > 0 && (
              <div className="pc-al info">
                <div className="pc-al-top"><b>訂正の承認 ・ {appr.count}件</b><span className="pc-num pc-sub">最も古い {appr.oldest}</span></div>
                <p>{appr.leadDone > 0 ? `現場責任者の確認済みが${appr.leadDone}件あります` : '現場責任者の確認待ちです'}</p>
                <div className="pc-al-act"><button type="button" className="pc-sb primary-line" onClick={onOpenApprovals}>承認へ進む</button></div>
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  )
}
