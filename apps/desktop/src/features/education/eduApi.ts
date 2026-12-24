// [社内教育（動画研修＋理解度テスト）] 会社側。0429。コース・単元・問題の作成と、受講の記録。
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient.js'

export interface EduQuestion { q: string; choices: string[]; answer: number }
export interface EduLesson { id: string | null; title: string; videoUrl: string; minutes: number; passScore: number; questions: EduQuestion[] }
export interface EduCourse { id: string | null; title: string; kind: string; description: string; dueOn: string; published: boolean; lessons: EduLesson[] }
export interface EduRecord { staffId: string; staffNo: string; name: string; courseId: string; courseTitle: string; lessonsTotal: number; lessonsPassed: number; lastAt: string | null }

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!isSupabaseConfigured()) throw new Error('社内教育は、本番（データベースにつないだ状態）で使えます')
  const { data, error } = await getSupabase()!.rpc(fn, args)
  if (error !== null) throw new Error(error.message)
  return data as T
}

export const emptyQuestion = (): EduQuestion => ({ q: '', choices: ['', ''], answer: 0 })
export const emptyLesson = (): EduLesson => ({ id: null, title: '', videoUrl: '', minutes: 5, passScore: 80, questions: [] })
export const emptyCourse = (): EduCourse => ({ id: null, title: '', kind: '社内教育', description: '', dueOn: '', published: false, lessons: [emptyLesson()] })

interface CourseRow { id: string; title: string; kind: string; description: string | null; due_on: string | null; is_published: boolean
  lessons: { id: string; title: string; video_url: string | null; minutes: number; pass_score: number; questions: EduQuestion[] }[] }

export async function loadCourses(): Promise<{ canEdit: boolean; courses: EduCourse[] }> {
  const j = await rpc<{ can_edit: boolean; courses: CourseRow[] }>('company_edu_courses')
  return {
    canEdit: j.can_edit,
    courses: j.courses.map((c) => ({
      id: c.id, title: c.title, kind: c.kind, description: c.description ?? '', dueOn: c.due_on ?? '', published: c.is_published,
      lessons: c.lessons.map((l) => ({ id: l.id, title: l.title, videoUrl: l.video_url ?? '', minutes: l.minutes, passScore: l.pass_score, questions: l.questions })),
    })),
  }
}

export async function saveCourse(c: EduCourse): Promise<string> {
  return rpc<string>('company_edu_save_course', {
    p_id: c.id, p_title: c.title, p_kind: c.kind, p_description: c.description, p_due_on: c.dueOn === '' ? null : c.dueOn, p_published: c.published,
    p_lessons: c.lessons.map((l) => ({ id: l.id, title: l.title, video_url: l.videoUrl, minutes: l.minutes, pass_score: l.passScore, questions: l.questions })),
  })
}

export async function loadRecords(courseId: string | null): Promise<EduRecord[]> {
  const rows = await rpc<{ staff_id: string; staff_no: string; name: string; course_id: string; course_title: string; lessons_total: number; lessons_passed: number; last_at: string | null }[]>('company_edu_records', { p_course: courseId })
  return (rows ?? []).map((r) => ({ staffId: r.staff_id, staffNo: r.staff_no, name: r.name, courseId: r.course_id, courseTitle: r.course_title, lessonsTotal: r.lessons_total, lessonsPassed: r.lessons_passed, lastAt: r.last_at }))
}
