// [管理コンソール] 社内教育（動画研修＋理解度テスト）。コース・単元（動画のURL・分数・合格点・問題）を作り、公開し、受講の記録を見る。
//   動画は、https のURL（会社が用意した動画ファイルや、限定公開の動画）を入れる。問題の正解は、勤務員には渡らない（採点はDB）。
import { useCallback, useEffect, useState } from 'react'
import { videoSourceOf } from '../../pwa/education/videoSource.js'
import { loadCourses, saveCourse, loadRecords, probeDuration, uploadVideo, emptyCourse, emptyLesson, emptyQuestion, type EduCourse, type EduLesson, type EduQuestion, type EduRecord } from './eduApi.js'

export function PcEduCourses(): JSX.Element {
  const [courses, setCourses] = useState<EduCourse[]>([])
  const [canEdit, setCanEdit] = useState(false)
  const [companyId, setCompanyId] = useState('')
  const [upBusy, setUpBusy] = useState<number | null>(null)
  const [sel, setSel] = useState<number>(-1)       // -1: 新規
  const [draft, setDraft] = useState<EduCourse | null>(null)
  const [records, setRecords] = useState<EduRecord[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)

  const load = useCallback((keepId?: string) => {
    loadCourses().then((r) => {
      setCourses(r.courses); setCanEdit(r.canEdit); setCompanyId(r.companyId); setErr(null)
      const i = keepId !== undefined ? r.courses.findIndex((c) => c.id === keepId) : -1
      if (keepId !== undefined && i >= 0) { setSel(i); setDraft(structuredClone(r.courses[i]!)) }
    }).catch((e: Error) => setErr(e.message))
    loadRecords(null).then(setRecords).catch(() => setRecords([]))
  }, [])
  useEffect(() => { load() }, [load])

  const pick = (i: number): void => {
    if (dirty && !window.confirm('保存していない変更があります。捨てて切り替えますか？')) return
    setSel(i); setDraft(i < 0 ? emptyCourse() : structuredClone(courses[i]!)); setDirty(false); setMsg(null)
  }
  const edit = (f: (c: EduCourse) => EduCourse): void => { if (draft !== null) { setDraft(f(draft)); setDirty(true) } }
  const editLesson = (li: number, f: (l: EduLesson) => EduLesson): void => edit((c) => ({ ...c, lessons: c.lessons.map((l, i) => (i === li ? f(l) : l)) }))
  const editQ = (li: number, qi: number, f: (q: EduQuestion) => EduQuestion): void => editLesson(li, (l) => ({ ...l, questions: l.questions.map((q, i) => (i === qi ? f(q) : q)) }))

  const upload = (li: number, file: File | undefined): void => {
    if (file === undefined) return
    setUpBusy(li); setMsg(null)
    uploadVideo(companyId, file)
      .then((r) => editLesson(li, (x) => ({ ...x, videoUrl: r.url, durationSec: r.durationSec, minutes: Math.max(1, Math.ceil((r.durationSec ?? 60) / 60)) })))
      .catch((e: Error) => setMsg(e.message))
      .finally(() => setUpBusy(null))
  }
  // 動画のURLを手で入れたとき: 長さをメタデータから読む（読めなければ、分数から決める）
  const urlChanged = (li: number, url: string): void => {
    editLesson(li, (x) => ({ ...x, videoUrl: url, durationSec: url.trim() === '' ? null : x.durationSec }))
    if (/^https:\/\/\S+$/.test(url.trim())) void probeDuration(url.trim()).then((d) => { if (d !== null) editLesson(li, (x) => (x.videoUrl === url ? { ...x, durationSec: d, minutes: Math.max(1, Math.ceil(d / 60)) } : x)) })
  }
  const save = (): void => {
    if (draft === null) return
    const bad = draft.lessons.findIndex((l) => l.videoUrl.trim() !== '' && videoSourceOf(l.videoUrl).kind !== 'direct')
    if (bad >= 0) { setMsg(`単元${bad + 1}: YouTube などの埋め込みは、視聴の完了を記録できません。動画ファイルをアップロードするか、動画ファイル（mp4）のURLを入れてください`); return }
    const noLen = draft.lessons.findIndex((l) => l.videoUrl.trim() !== '' && l.durationSec === null)
    if (noLen >= 0) { setMsg(`単元${noLen + 1}: 動画の長さを読み取れていません。少し待ってからもう一度保存するか、動画ファイルをアップロードし直してください`); return }
    setBusy(true); setMsg(null)
    saveCourse(draft)
      .then((id) => { setMsg('保存しました'); setDirty(false); load(id) })
      .catch((e: Error) => setMsg(e.message))
      .finally(() => setBusy(false))
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>社内教育（動画研修・理解度テスト）</h1>
        <span className="muted">コースは、単元（動画＋テスト）の集まりです。公開すると、勤務員アプリの「社内教育」に出ます。</span>
      </header>
      {err !== null && <p className="field-err" role="alert">{err}</p>}

      <div className="edu-layout">
        <section className="card" aria-label="コース一覧">
          <div className="card-h"><h2>コース</h2>{canEdit && <button type="button" className="btn btn-secondary" onClick={() => pick(-1)}>＋ 追加</button>}</div>
          <div className="card-b">
            {courses.length === 0 && <p className="muted">コースはまだありません。</p>}
            <ul className="edu-list">
              {courses.map((c, i) => (
                <li key={c.id ?? i}><button type="button" className={`edu-item${sel === i ? ' is-on' : ''}`} onClick={() => pick(i)}>
                  <b>{c.title}</b><span className="muted">{c.kind}　単元{c.lessons.length}　{c.published ? '公開中' : '非公開'}</span></button></li>
              ))}
            </ul>
          </div>
        </section>

        {draft !== null ? (
          <section className="card" aria-label="コースの編集">
            <div className="card-h"><h2>{draft.id === null ? '新しいコース' : 'コースの編集'}</h2>{dirty && <span className="muted">● 未保存の変更</span>}</div>
            <div className="card-b edu-form">
              <label>コース名<input type="text" value={draft.title} maxLength={80} disabled={!canEdit} onChange={(e) => edit((c) => ({ ...c, title: e.target.value }))} placeholder="例：食品衛生の基本" /></label>
              <label>種類<input type="text" value={draft.kind} maxLength={20} disabled={!canEdit} onChange={(e) => edit((c) => ({ ...c, kind: e.target.value }))} placeholder="例：新人向け" /></label>
              <label>説明（任意）<input type="text" value={draft.description} maxLength={200} disabled={!canEdit} onChange={(e) => edit((c) => ({ ...c, description: e.target.value }))} /></label>
              <label>受講の期限（任意）<input type="date" value={draft.dueOn} disabled={!canEdit} onChange={(e) => edit((c) => ({ ...c, dueOn: e.target.value }))} /></label>
              <label className="edu-check"><input type="checkbox" checked={draft.published} disabled={!canEdit} onChange={(e) => edit((c) => ({ ...c, published: e.target.checked }))} /> 公開する（勤務員アプリに出す）</label>

              {draft.lessons.map((l, li) => (
                <fieldset key={li} className="edu-lesson">
                  <legend>単元 {li + 1}</legend>
                  <label>単元名<input type="text" value={l.title} maxLength={80} disabled={!canEdit} onChange={(e) => editLesson(li, (x) => ({ ...x, title: e.target.value }))} /></label>
                  <label>動画ファイル（mp4・webm・mov、500MBまで）
                    <input type="file" accept="video/mp4,video/webm,video/quicktime" disabled={!canEdit || upBusy !== null} onChange={(e) => { upload(li, e.target.files?.[0]); e.target.value = '' }} />
                  </label>
                  {upBusy === li && <p className="muted" role="status">アップロード中です。閉じずにお待ちください…</p>}
                  <label>または、動画ファイルのURL（https://…mp4）。空なら動画なし<input type="url" value={l.videoUrl} disabled={!canEdit} onChange={(e) => urlChanged(li, e.target.value)} placeholder="https://" /></label>
                  {l.videoUrl !== '' && <p className="muted">{l.durationSec !== null ? `動画の長さ ${Math.floor(l.durationSec / 60)}分${String(l.durationSec % 60).padStart(2, '0')}秒。勤務員が最後まで見るまで、視聴完了になりません。` : '動画の長さを読み取り中です…'}</p>}
                  <div className="edu-row2">
                    <label>動画の長さ（分・自動）<input type="number" min={1} max={600} value={l.minutes} disabled={!canEdit || l.durationSec !== null} onChange={(e) => editLesson(li, (x) => ({ ...x, minutes: Number(e.target.value) }))} /></label>
                    <label>合格点（%）<input type="number" min={1} max={100} value={l.passScore} disabled={!canEdit} onChange={(e) => editLesson(li, (x) => ({ ...x, passScore: Number(e.target.value) }))} /></label>
                  </div>
                  {l.questions.map((q, qi) => (
                    <div key={qi} className="edu-q">
                      <label>問題 {qi + 1}<input type="text" value={q.q} maxLength={200} disabled={!canEdit} onChange={(e) => editQ(li, qi, (x) => ({ ...x, q: e.target.value }))} /></label>
                      {q.choices.map((c, ci) => (
                        <div key={ci} className="edu-choice">
                          <input type="radio" name={`ans-${li}-${qi}`} checked={q.answer === ci} disabled={!canEdit} onChange={() => editQ(li, qi, (x) => ({ ...x, answer: ci }))} aria-label={`選択肢${ci + 1}を正解にする`} />
                          <input type="text" value={c} maxLength={100} disabled={!canEdit} onChange={(e) => editQ(li, qi, (x) => ({ ...x, choices: x.choices.map((y, k) => (k === ci ? e.target.value : y)) }))} placeholder={`選択肢 ${ci + 1}`} />
                        </div>
                      ))}
                      {canEdit && <span className="row-actions">
                        <button type="button" className="btn" disabled={q.choices.length >= 6} onClick={() => editQ(li, qi, (x) => ({ ...x, choices: [...x.choices, ''] }))}>選択肢を足す</button>
                        <button type="button" className="btn" disabled={q.choices.length <= 2} onClick={() => editQ(li, qi, (x) => ({ ...x, choices: x.choices.slice(0, -1), answer: Math.min(x.answer, x.choices.length - 2) }))}>選択肢を減らす</button>
                        <button type="button" className="btn jy-btn-danger" onClick={() => editLesson(li, (x) => ({ ...x, questions: x.questions.filter((_, k) => k !== qi) }))}>この問題を削除</button>
                      </span>}
                    </div>
                  ))}
                  {canEdit && <span className="row-actions">
                    <button type="button" className="btn" disabled={l.questions.length >= 20} onClick={() => editLesson(li, (x) => ({ ...x, questions: [...x.questions, emptyQuestion()] }))}>＋ 問題を足す</button>
                    <button type="button" className="btn jy-btn-danger" onClick={() => edit((c) => ({ ...c, lessons: c.lessons.filter((_, k) => k !== li) }))}>この単元を外す</button>
                  </span>}
                </fieldset>
              ))}
              {canEdit && <button type="button" className="btn" disabled={draft.lessons.length >= 30} onClick={() => edit((c) => ({ ...c, lessons: [...c.lessons, emptyLesson()] }))}>＋ 単元を足す</button>}
              {msg !== null && <p className={msg === '保存しました' ? 'dc-note' : 'field-err'} role="alert">{msg}</p>}
              {canEdit ? <button type="button" className="btn btn-primary" disabled={busy || draft.title.trim() === ''} onClick={save}>{busy ? '保存中…' : '保存する'}</button>
                : <p className="muted">このロールは、研修を見るだけです（作成・変更はできません）。</p>}
              <p className="muted">単元を外しても、勤務員の受講の記録は残ります。</p>
            </div>
          </section>
        ) : <section className="card"><div className="card-b muted">左のコースを選ぶか、「＋ 追加」で新しいコースを作ります。</div></section>}
      </div>

      <section className="card" aria-label="受講記録">
        <div className="card-h"><h2>受講の記録</h2><span className="muted">公開中のコース × 勤務員</span></div>
        <div className="card-b">
          {records.length === 0 ? <p className="muted">記録はまだありません。</p> : (
            <table className="pc-pt">
              <thead><tr><th>No.</th><th>氏名</th><th>コース</th><th>完了した単元</th><th>最後の受講</th></tr></thead>
              <tbody>
                {records.map((r) => (
                  <tr key={`${r.staffId}-${r.courseId}`}>
                    <td>{r.staffNo}</td><td>{r.name}</td><td>{r.courseTitle}</td>
                    <td>{r.lessonsPassed} / {r.lessonsTotal}{r.lessonsTotal > 0 && r.lessonsPassed === r.lessonsTotal ? '　完了' : ''}</td>
                    <td className="muted">{r.lastAt !== null ? new Date(r.lastAt).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' }) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  )
}
