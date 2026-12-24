// [勤務員アプリ・社内教育] 画面に出す形への組み替え（純粋）。判定は DB 側（視聴完了・合格）。ここでは並べ替えと集計だけ。
import type { CourseRow, LessonRow } from './eduApi.js'

export type LessonState = 'done' | 'doing' | 'todo'
export const lessonState = (l: LessonRow): LessonState => (l.passed ? 'done' : l.percent > 0 || l.videoDone ? 'doing' : 'todo')
export const STATE_LABEL: Record<LessonState, string> = { done: '完了', doing: '受講中', todo: '未受講' }

export interface Topic { lesson: LessonRow; course: CourseRow; state: LessonState; no: number }

export function courseProgress(c: CourseRow): { done: number; total: number; pct: number } {
  const total = c.lessons.length
  const done = c.lessons.filter((l) => l.passed).length
  return { done, total, pct: total === 0 ? 0 : Math.round((done / total) * 100) }
}

const ORDER: Record<LessonState, number> = { doing: 0, todo: 1, done: 2 }
/** 単元の一覧（トピック）。受講中 → 未受講 → 完了 の順。同じ状態は、コースの並びのまま。 */
export function topicsOf(courses: CourseRow[], query: string, kind: string | null): Topic[] {
  const q = query.trim().toLowerCase()
  const all: Topic[] = courses
    .filter((c) => kind === null || c.kind === kind)
    .flatMap((c) => c.lessons.map((lesson, i) => ({ lesson, course: c, state: lessonState(lesson), no: i + 1 })))
    .filter((t) => q === '' || `${t.lesson.title} ${t.course.title} ${t.course.kind}`.toLowerCase().includes(q))
  return all.map((t, i) => ({ t, i })).sort((a, b) => ORDER[a.t.state] - ORDER[b.t.state] || a.i - b.i).map((x) => x.t)
}

export function filterCourses(courses: CourseRow[], query: string, kind: string | null): CourseRow[] {
  const q = query.trim().toLowerCase()
  return courses.filter((c) => (kind === null || c.kind === kind) && (q === '' || `${c.title} ${c.kind} ${c.lessons.map((l) => l.title).join(' ')}`.toLowerCase().includes(q)))
}

export function categories(courses: CourseRow[], query: string): { name: string; count: number }[] {
  const q = query.trim().toLowerCase()
  const m = new Map<string, number>()
  for (const c of courses) if (q === '' || c.kind.toLowerCase().includes(q)) m.set(c.kind, (m.get(c.kind) ?? 0) + c.lessons.length)
  return [...m].map(([name, count]) => ({ name, count }))
}

/** 動画研修で受けた時間（時間）。合格した単元の「動画の長さ」の合計。0.1時間単位。 */
export function videoHours(courses: CourseRow[]): number {
  const min = courses.flatMap((c) => c.lessons).filter((l) => l.passed).reduce((s, l) => s + l.minutes, 0)
  return Math.round((min / 60) * 10) / 10
}

/** 次に受ける単元。afterId があれば、その後ろから探し、なければ先頭から。全部終わっていれば null。 */
export function nextLesson(c: CourseRow, afterId?: string): LessonRow | null {
  const start = afterId === undefined ? 0 : c.lessons.findIndex((l) => l.id === afterId) + 1
  return c.lessons.slice(start).find((l) => !l.passed) ?? c.lessons.find((l) => !l.passed && l.id !== afterId) ?? null
}

export const dueLabel = (dueOn: string | null): string | null => (dueOn === null ? null : `${Number(dueOn.slice(5, 7))}/${Number(dueOn.slice(8, 10))}`)
