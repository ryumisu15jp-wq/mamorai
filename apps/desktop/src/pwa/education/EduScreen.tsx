// [勤務員アプリ] 社内教育（動画研修＋理解度テスト）。コース → 単元 → 動画を見る → テスト。合格で単元が完了。
import { useEffect, useRef, useState } from 'react'
import { videoSourceOf } from './videoSource.js'
import { newTracker, onTime as trackTime, resetLast, seekBack, takePending, type TrackerState } from './viewTracker.js'
import { loadCourses, loadLesson, reportBeat, submitTest, type CourseRow, type LessonDetail, type SubmitResult } from './eduApi.js'

function Lesson({ id, onBack }: { id: string; onBack: () => void }): JSX.Element {
  const [l, setL] = useState<LessonDetail | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [ans, setAns] = useState<number[]>([])
  const [res, setRes] = useState<SubmitResult | null>(null)
  const [busy, setBusy] = useState(false)
  const lastSent = useRef(0)
  const [playErr, setPlayErr] = useState(false)
  const [watched, setWatched] = useState<number | null>(null)
  const [required, setRequired] = useState<number | null>(null)

  const load = (): void => { loadLesson(id).then((v) => { setL(v); setAns(v.questions.map(() => -1)) }).catch((e: Error) => setErr(e.message)) }
  useEffect(load, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (err !== null) return <div className="pwa-page"><button type="button" className="pwa-btn pwa-btn-sm" onClick={onBack}>戻る</button><p className="pwa-err" role="alert">{err}</p></div>
  if (l === null) return <div className="pwa-page"><p className="pwa-note">読み込み中…</p></div>

  // ── 視聴の記録: 飛ばせない・倍速にできない・見た秒数はサーバーが実時間で数える ──
  const tracker = useRef<TrackerState>(newTracker())
  const video = useRef<HTMLVideoElement | null>(null)
  const sending = useRef(false)
  const flush = (ended: boolean): void => {
    const v = video.current
    const { delta, next } = takePending(tracker.current)
    if (delta === 0 && !ended) return
    if (sending.current) return
    sending.current = true; tracker.current = next
    reportBeat(l.id, delta, ended, v !== null && Number.isFinite(v.duration) ? v.duration : null)
      .then((r) => { setWatched(r.watchedSec); setRequired(r.requiredSec); if (r.videoDone && !l.videoDone) load() })
      .catch(() => { tracker.current = { ...tracker.current, pending: tracker.current.pending + delta } })   // 送れなかった分は、次に回す
      .finally(() => { sending.current = false })
  }
  useEffect(() => {
    const id = window.setInterval(() => { if (video.current !== null && !video.current.paused) flush(false) }, 10_000)
    const hide = (): void => { if (document.hidden) { video.current?.pause(); flush(false) } }   // 画面を離れたら、止めて、そこまでを記録
    document.addEventListener('visibilitychange', hide)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', hide); flush(false) }
  }, [l.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const onPlaying = (): void => { tracker.current = resetLast(tracker.current, video.current?.currentTime ?? 0) }
  const onTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>): void => { const v = e.currentTarget; tracker.current = trackTime(tracker.current, v.currentTime, v.playbackRate) }
  const onSeeking = (e: React.SyntheticEvent<HTMLVideoElement>): void => {
    const v = e.currentTarget
    const back = seekBack(tracker.current, v.currentTime)
    if (back !== null) v.currentTime = back          // 見ていない先へは飛べない
    tracker.current = resetLast(tracker.current, v.currentTime)
  }
  const onRate = (e: React.SyntheticEvent<HTMLVideoElement>): void => { if (e.currentTarget.playbackRate !== 1) e.currentTarget.playbackRate = 1 }
  const onEnded = (): void => flush(true)
  const submit = (): void => {
    setBusy(true); setErr(null)
    submitTest(l.id, ans).then((r) => { setRes(r); load() }).catch((e: Error) => setErr(e.message)).finally(() => setBusy(false))
  }
  const canTest = l.questions.length > 0 && l.videoDone

  return (
    <div className="pwa-page">
      <button type="button" className="pwa-btn pwa-btn-sm" onClick={onBack}>← コース一覧</button>
      <h1 className="pwa-title">{l.title}</h1>
      {l.passed && <p className="edu-done" role="status">この単元は完了しました</p>}
      {l.videoUrl !== null && (() => {
        const src = videoSourceOf(l.videoUrl)
        if (src.kind === 'direct' && !playErr) {
          return (
            <>
              <video ref={video} className="edu-video" src={src.url} controls controlsList="nodownload noplaybackrate" disablePictureInPicture playsInline preload="metadata"
                onPlaying={onPlaying} onTimeUpdate={onTimeUpdate} onSeeking={onSeeking} onRateChange={onRate} onEnded={onEnded} onError={() => setPlayErr(true)}>動画を再生できません</video>
              {!l.videoDone && <p className="pwa-note">この動画は、最後まで見ると視聴完了になります。先へ飛ばすことや、倍速にすることはできません。画面を離れると止まります。</p>}
            </>
          )
        }
        return (
          <div className="edu-embed">
            <p className="pwa-err" role="alert">{playErr ? 'この端末では動画を再生できませんでした。' : 'この動画は、視聴の完了を記録できない形式です。'}会社に連絡してください。</p>
            <a className="pwa-btn pwa-btn-sm" href={src.url} target="_blank" rel="noopener noreferrer">新しいタブで動画を開く（視聴完了にはなりません）</a>
          </div>
        )
      })()}
      <p className="pwa-note">動画 約{l.minutes}分　{l.videoDone ? '視聴済み' : `視聴 ${Math.min(100, Math.round(((watched ?? l.watchedSec) * 100) / Math.max(1, required ?? l.durationSec ?? l.minutes * 60)))}%`}</p>

      {l.questions.length > 0 && (
        <section className="pwa-card" aria-label="理解度テスト">
          <h2 className="pwa-h2">理解度テスト（{l.questions.length}問・{l.passScore}%で合格）</h2>
          {!l.videoDone && <p className="pwa-note">動画を最後まで見ると、テストを受けられます。</p>}
          {res !== null && (
            <p className={res.passed ? 'edu-done' : 'pwa-err'} role="status">
              {res.score} / {res.total} 問正解 — {res.passed ? '合格です' : `不合格です（${res.passScore}%で合格）。間違えた問題：${res.wrong.map((n) => n + 1).join('、')}`}
            </p>
          )}
          {l.questions.map((q, qi) => (
            <fieldset key={qi} className="edu-q" disabled={!canTest}>
              <legend>Q{qi + 1}. {q.q}</legend>
              {q.choices.map((c, ci) => (
                <label key={ci} className={`edu-opt${ans[qi] === ci ? ' is-on' : ''}`}>
                  <input type="radio" name={`q${qi}`} checked={ans[qi] === ci} onChange={() => setAns(ans.map((a, k) => (k === qi ? ci : a)))} /> {c}
                </label>
              ))}
            </fieldset>
          ))}
          <button type="button" className="pwa-btn" disabled={!canTest || busy || ans.some((a) => a < 0)} onClick={submit}>{busy ? '送信中…' : l.passed ? 'もう一度受ける' : 'テストを提出する'}</button>
          {canTest && ans.some((a) => a < 0) && <p className="pwa-note">すべての問題に答えてください。</p>}
        </section>
      )}
    </div>
  )
}

export function EduScreen(): JSX.Element {
  const [courses, setCourses] = useState<CourseRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const reload = (): void => { loadCourses().then(setCourses).catch((e: Error) => setErr(e.message)) }
  useEffect(reload, [])

  if (open !== null) return <Lesson id={open} onBack={() => { setOpen(null); reload() }} />
  if (err !== null) return <div className="pwa-page"><p className="pwa-err" role="alert">{err}</p></div>
  if (courses === null) return <div className="pwa-page"><p className="pwa-note">読み込み中…</p></div>
  return (
    <div className="pwa-page">
      <h1 className="pwa-title">動画研修・理解度テスト</h1>
      {courses.length === 0 && <p className="pwa-note">いま受けられる研修はありません。会社が公開すると、ここに出ます。</p>}
      {courses.map((c) => {
        const done = c.lessons.filter((l) => l.passed).length
        const pct = c.lessons.length === 0 ? 0 : Math.round((done / c.lessons.length) * 100)
        return (
          <section key={c.id} className="pwa-card" aria-label={c.title}>
            <h2 className="pwa-h2">{c.title}{c.dueOn !== null && <span className="chip h-night" style={{ marginLeft: 8 }}>期限 {c.dueOn.slice(5).replace('-', '/')}</span>}</h2>
            {c.description !== null && <p className="pwa-note">{c.description}</p>}
            <div className="edu-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>
            <p className="pwa-note">{done} / {c.lessons.length} 単元 完了（{pct}%）</p>
            <ul className="pwa-list">
              {c.lessons.map((l) => (
                <li key={l.id} className="pwa-list-row">
                  <div>
                    <div className="pwa-list-main">{l.title}</div>
                    <div className="pwa-list-sub">動画 約{l.minutes}分{l.hasTest ? '＋テスト' : ''}　{l.passed ? '完了' : l.percent > 0 ? `視聴 ${l.percent}%` : '未受講'}</div>
                  </div>
                  <button type="button" className="pwa-btn pwa-btn-sm" onClick={() => setOpen(l.id)}>{l.passed ? '見直す' : l.percent > 0 ? '続ける' : '始める'}</button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
