// [勤務員アプリ・社内教育] 単元: 動画を最後まで見る → 理解度テスト（1問ずつ）。視聴完了と合格の判定は DB（worker_edu_beat / worker_edu_submit）。
import { useEffect, useRef, useState } from 'react'
import { videoSourceOf } from './videoSource.js'
import { newTracker, onTime as trackTime, resetLast, seekBack, takePending, type TrackerState } from './viewTracker.js'
import { loadLesson, reportBeat, submitTest, type LessonDetail, type SubmitResult } from './eduApi.js'
import { Back } from './eduParts.js'

export interface LessonCtx { courseTitle: string; no: number; total: number; nextId: string | null }

function Body({ l, ctx, reload, onBack, onNext }: { l: LessonDetail; ctx: LessonCtx; reload: () => void; onBack: () => void; onNext: (id: string) => void }): JSX.Element {
  const [err, setErr] = useState<string | null>(null)
  const [playErr, setPlayErr] = useState(false)
  const [watched, setWatched] = useState<number | null>(null)
  const [required, setRequired] = useState<number | null>(null)
  const [ans, setAns] = useState<number[]>(() => l.questions.map(() => -1))
  const [qi, setQi] = useState(0)
  const [res, setRes] = useState<SubmitResult | null>(null)
  const [busy, setBusy] = useState(false)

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
      .then((r) => { setWatched(r.watchedSec); setRequired(r.requiredSec); if (r.videoDone && !l.videoDone) reload() })
      .catch(() => { tracker.current = { ...tracker.current, pending: tracker.current.pending + delta } })   // 送れなかった分は、次に回す
      .finally(() => { sending.current = false })
  }
  useEffect(() => {
    const t = window.setInterval(() => { if (video.current !== null && !video.current.paused) flush(false) }, 10_000)
    const hide = (): void => { if (document.hidden) { video.current?.pause(); flush(false) } }   // 画面を離れたら、止めて、そこまでを記録
    document.addEventListener('visibilitychange', hide)
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', hide); flush(false) }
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

  const total = Math.max(1, required ?? l.durationSec ?? l.minutes * 60)
  const pct = l.videoDone ? 100 : Math.min(100, Math.round(((watched ?? l.watchedSec) * 100) / total))
  const hasTest = l.questions.length > 0
  const canTest = hasTest && l.videoDone
  const lastQ = qi === l.questions.length - 1
  const submit = (): void => {
    setBusy(true); setErr(null)
    submitTest(l.id, ans).then((r) => { setRes(r); reload() }).catch((e: Error) => setErr(e.message)).finally(() => setBusy(false))
  }
  const retry = (): void => { setRes(null); setAns(l.questions.map(() => -1)); setQi(0) }
  const q = l.questions[qi]

  return (
    <div className="ed">
      <header className="ed-head">
        <Back onClick={onBack} label="コースにもどる" />
        <span className="t"><small>第{ctx.no}単元 ・ {ctx.courseTitle}</small><b>{l.title}</b></span>
        <span className="n">{ctx.no} / {ctx.total}</span>
      </header>
      {l.videoUrl !== null && (() => {
        const src = videoSourceOf(l.videoUrl)
        if (src.kind === 'direct' && !playErr) {
          return (
            <section aria-label="動画">
              <video ref={video} className="ed-video" src={src.url} controls controlsList="nodownload noplaybackrate" disablePictureInPicture playsInline preload="metadata"
                onPlaying={onPlaying} onTimeUpdate={onTimeUpdate} onSeeking={onSeeking} onRateChange={onRate} onEnded={() => flush(true)} onError={() => setPlayErr(true)}>動画を再生できません</video>
              <div className="ed-vbar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="視聴の進み具合"><span style={{ width: `${pct}%` }} /></div>
            </section>
          )
        }
        return (
          <div className="ed-body">
            <p className="ed-res ng" role="alert">{playErr ? 'この端末では動画を再生できませんでした。' : 'この動画は、視聴の完了を記録できない形式です。'}会社に連絡してください。</p>
            <a className="ed-btn line" href={src.url} target="_blank" rel="noopener noreferrer">新しいタブで動画を開く（視聴完了にはなりません）</a>
          </div>
        )
      })()}
      <div className="ed-body">
        <p className="ed-note">動画 約{l.minutes}分 ・ {l.videoDone ? '視聴済み' : `視聴 ${pct}%`}{!l.videoDone && l.videoUrl !== null && '。最後まで見ると完了になります（先へ飛ばす・倍速・画面を離れての再生はできません）'}</p>
        {l.passed && <p className="ed-res ok" role="status">この単元は完了しました</p>}
        {err !== null && <p className="ed-res ng" role="alert">{err}</p>}

        {hasTest && (
          <section className="ed-card" aria-label="理解度テスト" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="ed-h2" style={{ fontSize: 15 }}>理解度テスト</h2>
              <span className="ed-meta">{res === null ? `問 ${qi + 1} / ${l.questions.length} ・ ${l.passScore}%で合格` : '結果'}</span>
            </div>
            {!canTest && <p className="ed-note">動画を最後まで見ると、テストを受けられます。</p>}
            {res !== null ? (
              <>
                <p className={`ed-res ${res.passed ? 'ok' : 'ng'}`} role="status">
                  {res.score} / {res.total} 問正解 — {res.passed ? '合格です。この単元は完了しました。' : `不合格です（${res.passScore}%で合格）。間違えた問題：${res.wrong.map((n) => n + 1).join('、')}`}
                </p>
                {!res.passed && <button type="button" className="ed-btn blue" onClick={retry}>もう一度受ける</button>}
              </>
            ) : q !== undefined && (
              <fieldset disabled={!canTest} style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <legend style={{ fontSize: 14, lineHeight: 1.6, marginBottom: 8, padding: 0 }}>{q.q}</legend>
                {q.choices.map((c, ci) => (
                  <button key={ci} type="button" className={`ed-opt${ans[qi] === ci ? ' on' : ''}`} aria-pressed={ans[qi] === ci} onClick={() => setAns(ans.map((a, k) => (k === qi ? ci : a)))}>
                    <span className="r" aria-hidden="true" />{c}
                  </button>
                ))}
              </fieldset>
            )}
          </section>
        )}
        {!hasTest && l.videoDone && <p className="ed-res ok" role="status">動画を最後まで見ました。この単元は完了です。</p>}
      </div>
      <div className="ed-foot">
        <button type="button" className="ed-btn line" style={{ flex: 1 }} onClick={onBack}>一覧へ</button>
        {res === null && hasTest && !l.passed && (
          lastQ
            ? <button type="button" className="ed-btn blue" style={{ flex: 2 }} disabled={!canTest || busy || ans.some((a) => a < 0)} onClick={submit}>{busy ? '送信中…' : '提出する'}</button>
            : <button type="button" className="ed-btn blue" style={{ flex: 2 }} disabled={!canTest || ans[qi] === -1} onClick={() => setQi(qi + 1)}>次の問題へ</button>
        )}
        {(l.passed || res?.passed === true) && ctx.nextId !== null && <button type="button" className="ed-btn blue" style={{ flex: 2 }} onClick={() => onNext(ctx.nextId as string)}>次の単元へ</button>}
      </div>
    </div>
  )
}

export function EduLesson({ id, ctx, onBack, onNext }: { id: string; ctx: LessonCtx; onBack: () => void; onNext: (id: string) => void }): JSX.Element {
  const [l, setL] = useState<LessonDetail | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { setL(null); loadLesson(id).then(setL).catch((e: Error) => setErr(e.message)) }, [id])
  const reload = (): void => { loadLesson(id).then(setL).catch(() => undefined) }
  if (err !== null) return <div className="ed"><header className="ed-head"><Back onClick={onBack} label="もどる" /></header><div className="ed-body"><p className="ed-res ng" role="alert">{err}</p></div></div>
  if (l === null) return <div className="ed"><div className="ed-body"><p className="ed-note">読み込み中…</p></div></div>
  // 再読み込みでも、テストの途中の回答を壊さないよう Body は l.id だけで作り直す
  return <Body key={l.id} l={l} ctx={ctx} reload={reload} onBack={onBack} onNext={onNext} />
}
