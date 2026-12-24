// [勤務員アプリ・社内教育] 現任教育（集合）の申込。集合研修は本社で実施。いまの申込データは端末の共有ストア（trainingStore）で、DB結線は次段。
import { useEffect, useState } from 'react'
import type { Staff } from '../staff.js'
import { SEMINARS, submitTraining, listTrainingForStaff, subscribe, type TrainingApp } from '../../shared/trainingStore.js'
import { Back } from './eduParts.js'

const statusChip = (s: TrainingApp['status']): string => (s === '会社受理' ? 'ok' : s === '却下' ? 'warn' : 'blue')

export function EduApply({ staff, videoHours, onBack }: { staff: Staff; videoHours: number; onBack: () => void }): JSX.Element {
  const [mine, setMine] = useState<TrainingApp[]>(() => listTrainingForStaff(staff.no))
  useEffect(() => subscribe(() => setMine(listTrainingForStaff(staff.no))), [staff.no])
  const applied = new Set(mine.filter((m) => m.status !== '却下').map((m) => m.seminarId))
  const open = SEMINARS.filter((s) => !applied.has(s.id))
  const [sel, setSel] = useState<string | null>(open[0]?.id ?? null)
  const [msg, setMsg] = useState<string | null>(null)
  const pick = SEMINARS.find((s) => s.id === sel)
  const apply = (): void => {
    if (pick === undefined) return
    submitTraining({ staffNo: staff.no, name: staff.name, dob: staff.dob, dept: staff.dept, site: staff.sites[0] ?? '', seminarId: pick.id, seminarTitle: pick.title, kind: pick.kind })
    setMsg(`${pick.title} に申し込みました。現場・本社の確認後にお知らせが届きます。`); setSel(null)
  }
  return (
    <div className="ed">
      <header className="ed-head"><Back onClick={onBack} label="社内教育にもどる" /><span className="t"><b>現任教育の申込</b></span></header>
      <div className="ed-body">
        <section className="ed-card" aria-label="今年度の受講状況">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><h2 className="ed-h2" style={{ fontSize: 15 }}>今年度の動画研修</h2><b style={{ fontSize: 14 }}>{videoHours} 時間</b></div>
          <p className="ed-note" style={{ marginTop: 6 }}>合格した単元の動画の長さの合計です。集合で受けた時間は、本社の教育台帳で確認します。</p>
        </section>
        <p className="ed-info">現任教育（集合）は本社で行います。申し込むと本社の担当者が確認し、受講日は勤務表に「教育」として入ります。</p>
        <h2 className="ed-h2" style={{ fontSize: 15, marginTop: 4 }}>日程を選ぶ</h2>
        {open.length === 0 && <p className="ed-note">いま申し込める日程はありません。</p>}
        {open.map((s) => (
          <button key={s.id} type="button" className={`ed-ses${sel === s.id ? ' on' : ''}`} aria-pressed={sel === s.id} onClick={() => setSel(s.id)}>
            <span className="r" aria-hidden="true" />
            <span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 15 }}>{s.title}</b><br /><span className="ed-meta">{s.date.slice(5).replace('-', '/')} ・ {s.place}</span></span>
            <span className="ed-chip ok">定員 {s.capacity}</span>
          </button>
        ))}
        {mine.length > 0 && (
          <>
            <h2 className="ed-h2" style={{ fontSize: 15, marginTop: 4 }}>申込の状況</h2>
            <ul className="ed-list">
              {mine.map((m) => (
                <li key={m.id} className="ed-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '12px 14px' }}>
                  <span><b style={{ fontSize: 14 }}>{m.seminarTitle}</b><br /><span className="ed-meta">{m.kind}</span></span>
                  <span className={`ed-chip ${statusChip(m.status)}`}>{m.status}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="ed-foot" style={{ flexDirection: 'column', gap: 8 }}>
        <p className="ed-note" role="status" style={{ textAlign: 'center', color: msg !== null ? '#0F5A2C' : undefined, fontWeight: msg !== null ? 700 : undefined }}>{msg ?? (pick !== undefined ? `${pick.title}（${pick.date.slice(5).replace('-', '/')}）に申し込みます` : '日程を選んでください')}</p>
        <button type="button" className="ed-btn blue" style={{ minHeight: 50 }} disabled={pick === undefined} onClick={apply}>申し込む</button>
      </div>
    </div>
  )
}
