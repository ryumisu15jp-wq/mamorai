// [勤務員アプリ] ポイント。本人の残高・今月の付与・いちばん近い期限・履歴。1ポイント＝1円相当（会社からの付与）。
import { useEffect, useState } from 'react'
import { loadPointSummary, type PointSummary } from './pointsApi.js'

const jst = (iso: string, o: Intl.DateTimeFormatOptions): string => new Date(iso).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', ...o })

export function PointsScreen(): JSX.Element {
  const [s, setS] = useState<PointSummary | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    loadPointSummary().then((v) => { if (live) setS(v) }).catch((e: unknown) => { if (live) setErr(e instanceof Error ? e.message : '読み込めませんでした') })
    return () => { live = false }
  }, [])

  if (err !== null) return <div className="pwa-page"><p className="pwa-err" role="alert">{err}</p></div>
  if (s === null) return <div className="pwa-page"><p className="pwa-note">読み込み中…</p></div>
  return (
    <div className="pwa-page">
      <section className="pwa-card pt-hero" aria-label="ポイント残高">
        <span className="pt-hero-label">いまのポイント</span>
        <span className="pt-hero-num"><b>{s.balance.toLocaleString()}</b> pt</span>
        <span className="pt-hero-sub">1ポイント＝1円相当</span>
      </section>
      <div className="pwa-row2">
        <div className="pwa-card"><span className="pt-k">今月の付与</span><b className="pt-v">{s.grantedThisMonth.toLocaleString()} pt</b></div>
        <div className="pwa-card"><span className="pt-k">いちばん近い期限</span><b className="pt-v">{s.nextExpiry !== null ? jst(s.nextExpiry, { year: 'numeric', month: 'numeric', day: 'numeric' }) : '—'}</b></div>
      </div>
      <h2 className="pwa-title" style={{ fontSize: 16 }}>ポイントの履歴</h2>
      {s.entries.length === 0 ? <p className="pwa-note">まだポイントはありません。会社から付与されると、ここに出ます。</p> : (
        <ul className="pwa-list">
          {s.entries.map((e, i) => {
            const expired = e.expiresAt !== null && new Date(e.expiresAt).getTime() <= Date.now()
            return (
              <li key={i} className={`pwa-list-row${expired ? ' pt-expired' : ''}`}>
                <div>
                  <div className="pwa-list-main">{e.reason}</div>
                  <div className="pwa-list-sub">{jst(e.at, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}{e.expiresAt !== null && e.kind === 'grant' ? `　期限 ${jst(e.expiresAt, { year: 'numeric', month: 'numeric', day: 'numeric' })}${expired ? '（期限切れ）' : ''}` : ''}</div>
                </div>
                <b className={e.points > 0 ? 'pt-plus' : 'pt-minus'}>{e.points > 0 ? `+${e.points}` : e.points}</b>
              </li>
            )
          })}
        </ul>
      )}
      <p className="pwa-note">ポイントの付与は、会社が行います。期限は、付与から一定の期間です。</p>
    </div>
  )
}
