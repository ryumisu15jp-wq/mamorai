// [勤務員アプリ] 社内教育: トピック／コース／カタログ → コースの内容 → 単元（動画＋理解度テスト）。集合の現任教育は申込画面へ。
import { useEffect, useState } from 'react'
import type { Staff } from '../staff.js'
import { loadCourses, type CourseRow } from './eduApi.js'
import { categories, courseProgress, dueLabel, filterCourses, nextLesson, STATE_LABEL, topicsOf, videoHours } from './eduLogic.js'
import { EduCourse } from './EduCourse.js'
import { EduLesson } from './EduLesson.js'
import { EduApply } from './EduApply.js'
import { Icon, ICON } from './eduParts.js'
import './edu.css'

type Tab = 'topic' | 'course' | 'cat'
type Nav = { v: 'home' } | { v: 'course'; id: string } | { v: 'lesson'; id: string; courseId: string } | { v: 'apply' }
const TABS: [Tab, string][] = [['topic', 'トピック'], ['course', 'コース'], ['cat', 'カタログ']]

export function EduScreen({ staff, start = 'home' }: { staff: Staff; start?: 'home' | 'apply' }): JSX.Element {
  const [courses, setCourses] = useState<CourseRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [nav, setNav] = useState<Nav>({ v: start })
  const [tab, setTab] = useState<Tab>('topic')
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<string | null>(null)
  const reload = (): void => { loadCourses().then(setCourses).catch((e: Error) => setErr(e.message)) }
  useEffect(reload, [])

  if (err !== null) return <div className="ed"><div className="ed-body"><p className="ed-res ng" role="alert">{err}</p></div></div>
  if (courses === null && nav.v !== 'apply') return <div className="ed"><div className="ed-body"><p className="ed-note">読み込み中…</p></div></div>
  const list = courses ?? []
  const hours = videoHours(list)

  if (nav.v === 'apply') return <EduApply staff={staff} videoHours={hours} onBack={() => setNav({ v: 'home' })} />
  const openCourse = nav.v === 'course' ? list.find((x) => x.id === nav.id) : undefined
  if (openCourse !== undefined) {
    return <EduCourse course={openCourse} onBack={() => { reload(); setNav({ v: 'home' }) }} onOpen={(lid) => setNav({ v: 'lesson', id: lid, courseId: openCourse.id })} />
  }
  if (nav.v === 'lesson') {
    const c = list.find((x) => x.id === nav.courseId)
    const idx = c?.lessons.findIndex((l) => l.id === nav.id) ?? -1
    const goCourse = (): void => { reload(); setNav({ v: 'course', id: nav.courseId }) }
    return <EduLesson id={nav.id} onBack={goCourse} onNext={(id) => setNav({ v: 'lesson', id, courseId: nav.courseId })}
      ctx={{ courseTitle: c?.title ?? '', no: idx + 1, total: c?.lessons.length ?? 0, nextId: c !== undefined ? nextLesson(c, nav.id)?.id ?? null : null }} />
  }

  const topics = topicsOf(list, q, kind)
  const cs = filterCourses(list, q, kind)
  const cats = categories(list, q)
  return (
    <div className="ed">
      <button type="button" className="ed-banner" onClick={() => setNav({ v: 'apply' })}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <small>本社で実施</small>
          <b>現任教育（集合）の申込</b>
          <span className="sub">今年度の動画研修 {hours} 時間</span>
        </span>
        <svg aria-hidden="true" viewBox="0 0 24 24" style={{ width: 20, height: 20, flex: 'none', fill: 'none', stroke: 'currentColor', strokeWidth: 2 }}><path d="M9 5l7 7-7 7" /></svg>
      </button>
      <div role="tablist" className="ed-tabs">
        {TABS.map(([k, label]) => <button key={k} type="button" role="tab" className="ed-tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      <label className="ed-search">
        <svg aria-hidden="true" viewBox="0 0 24 24" style={{ width: 20, height: 20, flex: 'none', fill: 'none', stroke: 'currentColor', strokeWidth: 2 }}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg>
        <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>しぼりこむ</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="単元・トピックをしぼりこむ" />
      </label>
      {kind !== null && <div className="ed-filter">種類：<button type="button" onClick={() => setKind(null)}>{kind} ×</button></div>}

      <div className="ed-body" style={{ paddingTop: 12 }}>
        {list.length === 0 && <p className="ed-note">いま受けられる研修はありません。会社が公開すると、ここに出ます。</p>}

        {tab === 'topic' && topics.map((t) => {
          const due = dueLabel(t.course.dueOn)
          return (
            <article key={t.lesson.id} className="ed-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 14 }}>
                <Icon d={ICON.play} done={t.state === 'done'} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span className="ed-meta" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.course.title}</span>
                    {due !== null && t.state !== 'done' && <span style={{ fontSize: 12, fontWeight: 700, color: '#2F5BEA', whiteSpace: 'nowrap' }}>期限 {due}</span>}
                  </div>
                  <h3 style={{ margin: '2px 0 6px', fontSize: 16, fontWeight: 700, lineHeight: 1.4 }}>{t.lesson.title}</h3>
                  <div style={{ display: 'flex', gap: 6 }}><span className="ed-chip ok">動画</span><span className={`ed-chip${t.state === 'doing' ? ' blue' : ''}`}>{STATE_LABEL[t.state]}</span></div>
                </div>
              </div>
              <div className="ed-meta" style={{ fontSize: 13 }}>{t.no} / {t.course.lessons.length} 単元目 ・ 動画 約{t.lesson.minutes}分{t.lesson.hasTest ? '＋テスト' : ''}</div>
              <button type="button" className={`ed-btn${t.state === 'done' ? ' line' : ''}`} onClick={() => setNav({ v: 'lesson', id: t.lesson.id, courseId: t.course.id })}>{t.state === 'done' ? '見直す' : t.state === 'doing' ? '続ける' : '開始'}</button>
            </article>
          )
        })}
        {tab === 'topic' && list.length > 0 && topics.length === 0 && <p className="ed-note">見つかりませんでした。</p>}

        {tab === 'course' && cs.map((c) => {
          const p = courseProgress(c)
          const due = dueLabel(c.dueOn)
          return (
            <button key={c.id} type="button" className="ed-card" style={{ display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left', cursor: 'pointer', width: '100%' }} onClick={() => setNav({ v: 'course', id: c.id })}>
              <span className="ed-meta">{c.kind}</span>
              <b style={{ fontSize: 16 }}>{c.title}</b>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><div className={`ed-bar${p.pct === 100 ? ' done' : ''}`} style={{ flex: 1 }}><span style={{ width: `${p.pct}%` }} /></div><b style={{ fontSize: 14, minWidth: 40, textAlign: 'right' }}>{p.pct}%</b></div>
              <span className="ed-meta">{p.total}件中{p.done}件完了{due !== null ? ` ・ 期限 ${due}` : ''}</span>
            </button>
          )
        })}
        {tab === 'course' && list.length > 0 && cs.length === 0 && <p className="ed-note">見つかりませんでした。</p>}

        {tab === 'cat' && (
          <div className="ed-card" style={{ padding: 0, overflow: 'hidden' }}>
            {cats.map((c) => <button key={c.name} type="button" className="ed-cat" onClick={() => { setKind(c.name); setTab('topic') }}><span>{c.name}</span><span className="ed-meta" style={{ fontSize: 13 }}>{c.count}件 ›</span></button>)}
            {cats.length === 0 && <p className="ed-note" style={{ padding: 14 }}>見つかりませんでした。</p>}
          </div>
        )}
      </div>
    </div>
  )
}
