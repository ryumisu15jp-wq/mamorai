// [勤務員アプリ・社内教育] コースの内容: 概要・進み具合・単元の一覧（完了の印つき）。
import { useState } from 'react'
import type { CourseRow } from './eduApi.js'
import { courseProgress, lessonState, nextLesson, dueLabel } from './eduLogic.js'
import { Back, Icon, ICON } from './eduParts.js'

export function EduCourse({ course, onBack, onOpen }: { course: CourseRow; onBack: () => void; onOpen: (lessonId: string) => void }): JSX.Element {
  const [more, setMore] = useState(false)
  const { done, total, pct } = courseProgress(course)
  const next = nextLesson(course)
  const due = dueLabel(course.dueOn)
  return (
    <div className="ed">
      <header className="ed-head blue">
        <Back onClick={onBack} label="社内教育にもどる" />
        <Icon d={ICON.book} small />
        <span className="t"><b>{course.title}</b></span>
      </header>
      <div className="ed-body">
        {course.description !== null && (
          <section aria-label="概要">
            <h2 className="ed-h2" style={{ marginBottom: 4 }}>概要</h2>
            <p className="ed-note" style={{ fontSize: 14, color: '#4B5563', ...(more ? {} : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }) }}>{course.description}</p>
            {course.description.length > 40 && <button type="button" onClick={() => setMore(!more)} style={{ display: 'block', margin: '2px auto 0', minHeight: 40, padding: '0 16px', border: 0, background: 'none', color: '#2F5BEA', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>{more ? 'とじる' : '詳細を表示'}</button>}
          </section>
        )}
        <section className="ed-card" aria-label="進捗">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="ed-meta" style={{ fontSize: 13 }}>進捗</span>
            {due !== null && <span className="ed-chip blue">期限 {due}</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 }}>
            <b style={{ fontSize: 34 }}>{pct}%</b>
            <div style={{ flex: 1 }}>
              <div className={`ed-bar${pct === 100 ? ' done' : ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="コースの進捗" style={{ height: 10 }}><span style={{ width: `${pct}%` }} /></div>
              <span className="ed-meta">{done} / {total} 単元 完了</span>
            </div>
          </div>
        </section>
        <h2 className="ed-h2" style={{ marginTop: 6 }}>内容</h2>
        {course.lessons.length === 0 && <p className="ed-note">このコースには、まだ単元がありません。</p>}
        <ol className="ed-list">
          {course.lessons.map((l, i) => {
            const st = lessonState(l)
            return (
              <li key={l.id} className="ed-li">
                <span className={`ed-dot${st === 'done' ? ' on' : ''}`} role="img" aria-label={st === 'done' ? '完了' : '未完了'}>{st === 'done' && <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9" /></svg>}</span>
                <article className="ed-card" style={{ flex: 1, minWidth: 0, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 12 }}>
                    <Icon d={ICON.play} done={st === 'done'} small />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="ed-meta">第{i + 1}単元</div>
                      <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.4 }}>{l.title}</div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4, flexWrap: 'wrap' }}>
                        <span className="ed-chip ok">動画</span>
                        <span className="ed-meta">{st === 'done' ? '完了' : st === 'doing' ? `視聴 ${l.percent}%` : `約${l.minutes}分${l.hasTest ? '＋テスト' : ''}`}</span>
                      </div>
                    </div>
                  </div>
                  <button type="button" className={`ed-btn${st === 'done' ? ' line' : ''}`} style={{ minHeight: 44 }} onClick={() => onOpen(l.id)}>{st === 'done' ? '見直す' : st === 'doing' ? '続ける' : '開始'}</button>
                </article>
              </li>
            )
          })}
        </ol>
      </div>
      {next !== null && <div className="ed-foot"><button type="button" className="ed-btn" style={{ minHeight: 50 }} onClick={() => onOpen(next.id)}>次の単元へ進む（{next.title}）</button></div>}
    </div>
  )
}
