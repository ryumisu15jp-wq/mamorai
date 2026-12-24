// [勤務員アプリ・社内教育] コース一覧・単元・進み具合・理解度テスト。DB（0429 の worker_edu_*）。デモは空。
import { isSupabaseConfigured } from '../../lib/supabaseClient.js'
import { workerRpc } from '../../shared/secureRpc.js'

export interface LessonRow { id: string; title: string; minutes: number; hasTest: boolean; percent: number; videoDone: boolean; passed: boolean; bestScore: number | null; total: number | null }
export interface CourseRow { id: string; title: string; kind: string; description: string | null; dueOn: string | null; lessons: LessonRow[] }
export interface LessonDetail { id: string; title: string; videoUrl: string | null; minutes: number; passScore: number; percent: number; videoDone: boolean; passed: boolean; questions: { q: string; choices: string[] }[] }
export interface SubmitResult { score: number; total: number; passed: boolean; passScore: number; wrong: number[] }

export async function loadCourses(): Promise<CourseRow[]> {
  if (!isSupabaseConfigured()) return []
  const j = await workerRpc<{ id: string; title: string; kind: string; description: string | null; due_on: string | null;
    lessons: { id: string; title: string; minutes: number; has_test: boolean; percent: number; video_done: boolean; passed: boolean; best_score: number | null; total: number | null }[] }[]>('worker_edu_courses')
  return (j ?? []).map((c) => ({ id: c.id, title: c.title, kind: c.kind, description: c.description, dueOn: c.due_on,
    lessons: c.lessons.map((l) => ({ id: l.id, title: l.title, minutes: l.minutes, hasTest: l.has_test, percent: l.percent, videoDone: l.video_done, passed: l.passed, bestScore: l.best_score, total: l.total })) }))
}

export async function loadLesson(id: string): Promise<LessonDetail> {
  const l = await workerRpc<{ id: string; title: string; video_url: string | null; minutes: number; pass_score: number; percent: number; video_done: boolean; passed: boolean; questions: { q: string; choices: string[] }[] }>('worker_edu_lesson', { p_lesson: id })
  return { id: l.id, title: l.title, videoUrl: l.video_url, minutes: l.minutes, passScore: l.pass_score, percent: l.percent, videoDone: l.video_done, passed: l.passed, questions: l.questions }
}

export async function reportProgress(id: string, percent: number, done = false): Promise<{ videoDone: boolean; passed: boolean }> {
  const r = await workerRpc<{ video_done: boolean; passed: boolean }>('worker_edu_progress', { p_lesson: id, p_percent: Math.max(0, Math.min(100, Math.round(percent))), p_done: done })
  return { videoDone: r.video_done, passed: r.passed }
}

export async function submitTest(id: string, answers: number[]): Promise<SubmitResult> {
  const r = await workerRpc<{ score: number; total: number; passed: boolean; pass_score: number; wrong: number[] }>('worker_edu_submit', { p_lesson: id, p_answers: answers })
  return { score: r.score, total: r.total, passed: r.passed, passScore: r.pass_score, wrong: r.wrong }
}
