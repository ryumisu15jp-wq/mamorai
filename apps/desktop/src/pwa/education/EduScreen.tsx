// [勤務員アプリ] 社内教育（動画研修＋理解度テスト）。コース → 単元 → 動画を見る → テスト。合格で単元が完了。
import { useEffect, useRef, useState } from 'react'
import { videoSourceOf } from './videoSource.js'
import { loadCourses, loadLesson, reportProgress, submitTest, type CourseRow, type LessonDetail, type SubmitResult } from './eduApi.js'

function Lesson({ id, onBack }: { id: string; onBack: () => void }): JSX.Element {
  const [l, setL] = useState<LessonDetail | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [ans, setAns] = useState<number[]>([])
  const [res, setRes] = useState<SubmitResult | null>(null)
  const [busy, setBusy] = useState(false)
  const lastSent = useRef(0)
  const [playErr, setPlayErr] = useState(false)

  const load = (): void => { loadLesson(id).then((v) => { setL(v); setAns(v.questions.map(() => -1)) }).catch((e: Error) => setErr(e.message)) }
  useEffect(load, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (err !== null) return <div className="pwa-page"><button type="button" className="pwa-btn pwa-btn-sm" onClick={onBack}>戻る</button><p className="pwa-err" role="alert">{err}</p></div>
  if (l === null) return <div className="pwa-page"><p className="pwa-note">読み込み中…</p></div>

  const onTime = (e: React.SyntheticEvent<HTMLVideoElement>): void => {
    const v = e.currentTarget
    if (!(v.duration > 0)) return
    const p = Math.floor((v.currentTime / v.duration) * 100)
    if (p >= lastSent.current + 10 || (p >= 90 && !l.videoDone)) {
      lastSent.current = p
      reportProgress(l.id, p).then((r) => { if (r.videoDone && !l.videoDone) load() }).catch(() => undefined)
    }
  }
  const onEnded = (): void => { reportProgress(l.id, 100, true).then(load).catch(() => undefined) }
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
          return <video className="edu-video" src={src.url} controls playsInline preload="metadata" onTimeUpdate={onTime} onEnded={onEnded} onError={() => setPlayErr(true)}>動画を再生できません</video>
        }
        return (
          <div className="edu-embed">
            {src.kind === 'embed' && (
              <iframe className="edu-frame" src={src.url} title={l.title} allow="fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
            )}
            {src.kind !== 'embed' && <p className="pwa-err" role="alert">{playErr ? 'この端末では動画を再生できませんでした。' : 'この動画は、アプリの中では再生できません。'}</p>}
            <a className="pwa-btn pwa-btn-sm" href={src.url} target="_blank" rel="noopener noreferrer">新しいタブで動画を開く</a>
            {!l.videoDone && (
              <button type="button" className="pwa-btn" onClick={onEnded}>最後まで見ました</button>
            )}
            <p className="pwa-note">この動画は、再生の進み具合を自動では記録できません。最後まで見たら「最後まで見ました」を押すと、テストを受けられます。</p>
          </div>
        )
      })()}
      <p className="pwa-note">動画 約{l.minutes}分　進み {l.percent}%{l.videoDone ? '（視聴済み）' : ''}</p>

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
