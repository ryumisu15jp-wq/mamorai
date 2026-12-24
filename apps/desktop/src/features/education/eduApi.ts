// [社内教育（動画研修＋理解度テスト）] 会社側。0429。コース・単元・問題の作成と、受講の記録。
import { getSupabase, isSupabaseConfigured } from '../../lib/supabaseClient.js'

export interface EduQuestion { q: string; choices: string[]; answer: number }
export interface EduLesson { id: string | null; title: string; videoUrl: string; minutes: number; durationSec: number | null; passScore: number; questions: EduQuestion[] }
export interface EduCourse { id: string | null; title: string; kind: string; description: string; dueOn: string; published: boolean; lessons: EduLesson[] }
export interface EduRecord { staffId: string; staffNo: string; name: string; courseId: string; courseTitle: string; lessonsTotal: number; lessonsPassed: number; lastAt: string | null }

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!isSupabaseConfigured()) throw new Error('社内教育は、本番（データベースにつないだ状態）で使えます')
  const { data, error } = await getSupabase()!.rpc(fn, args)
  if (error !== null) throw new Error(error.message)
  return data as T
}

export const emptyQuestion = (): EduQuestion => ({ q: '', choices: ['', ''], answer: 0 })
export const emptyLesson = (): EduLesson => ({ id: null, title: '', videoUrl: '', minutes: 5, durationSec: null, passScore: 80, questions: [] })
export const emptyCourse = (): EduCourse => ({ id: null, title: '', kind: '社内教育', description: '', dueOn: '', published: false, lessons: [emptyLesson()] })

interface CourseRow { id: string; title: string; kind: string; description: string | null; due_on: string | null; is_published: boolean
  lessons: { id: string; title: string; video_url: string | null; minutes: number; duration_sec: number | null; pass_score: number; questions: EduQuestion[] }[] }

export async function loadCourses(): Promise<{ canEdit: boolean; companyId: string; courses: EduCourse[] }> {
  const j = await rpc<{ can_edit: boolean; company_id: string; courses: CourseRow[] }>('company_edu_courses')
  return {
    canEdit: j.can_edit, companyId: j.company_id,
    courses: j.courses.map((c) => ({
      id: c.id, title: c.title, kind: c.kind, description: c.description ?? '', dueOn: c.due_on ?? '', published: c.is_published,
      lessons: c.lessons.map((l) => ({ id: l.id, title: l.title, videoUrl: l.video_url ?? '', minutes: l.minutes, durationSec: l.duration_sec, passScore: l.pass_score, questions: l.questions })),
    })),
  }
}

export async function saveCourse(c: EduCourse): Promise<string> {
  return rpc<string>('company_edu_save_course', {
    p_id: c.id, p_title: c.title, p_kind: c.kind, p_description: c.description, p_due_on: c.dueOn === '' ? null : c.dueOn, p_published: c.published,
    p_lessons: c.lessons.map((l) => ({ id: l.id, title: l.title, video_url: l.videoUrl, minutes: l.minutes, duration_sec: l.durationSec, pass_score: l.passScore, questions: l.questions })),
  })
}

export async function loadRecords(courseId: string | null): Promise<EduRecord[]> {
  const rows = await rpc<{ staff_id: string; staff_no: string; name: string; course_id: string; course_title: string; lessons_total: number; lessons_passed: number; last_at: string | null }[]>('company_edu_records', { p_course: courseId })
  return (rows ?? []).map((r) => ({ staffId: r.staff_id, staffNo: r.staff_no, name: r.name, courseId: r.course_id, courseTitle: r.course_title, lessonsTotal: r.lessons_total, lessonsPassed: r.lessons_passed, lastAt: r.last_at }))
}

// ── 動画ファイル ──
export const VIDEO_MAX_BYTES = 500 * 1024 * 1024
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime']

/** 動画の長さ（秒）。ファイル／URL のメタデータだけを読む（再生はしない）。読めなければ null。 */
export function probeDuration(src: string): Promise<number | null> {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    const done = (x: number | null): void => { v.removeAttribute('src'); v.load(); resolve(x) }
    const t = window.setTimeout(() => done(null), 15_000)
    v.preload = 'metadata'
    v.onloadedmetadata = () => { window.clearTimeout(t); done(Number.isFinite(v.duration) && v.duration > 0 ? Math.ceil(v.duration) : null) }
    v.onerror = () => { window.clearTimeout(t); done(null) }
    v.src = src
  })
}

function apiBase(): string {
  const e = import.meta.env as Record<string, string | undefined>
  return (e.VITE_API_BASE ?? e.VITE_SHIFT_API_BASE ?? '').replace(/\/+$/, '')
}

/** サーバー（/api/edu-video）が発行した一時URLで、S3互換ストレージ（使えるねっと など）に直接アップロードする。保存先が未設定なら null（Supabase Storage に切り替える）。 */
async function uploadViaServer(file: File): Promise<string | null> {
  const base = apiBase()
  if (base === '') return null
  const { data } = await getSupabase()!.auth.getSession()
  const token = data.session?.access_token
  if (token === undefined) throw new Error('ログインの有効期限が切れています。もう一度ログインしてください')
  let res: Response
  try {
    res = await fetch(`${base}/api/edu-video/upload-url`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ contentType: file.type, size: file.size }) })
  } catch { return null }   // サーバーに届かないときは、Supabase Storage に切り替える
  if (res.status === 503) return null
  const j = (await res.json().catch(() => ({}))) as { error?: string; uploadUrl?: string; publicUrl?: string }
  if (!res.ok || j.uploadUrl === undefined || j.publicUrl === undefined) throw new Error(j.error ?? '動画の保存先を用意できませんでした')
  let put: Response
  try { put = await fetch(j.uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file }) } catch {
    throw new Error('保存先に送れませんでした。保存先の CORS 設定で、このサイトからの PUT を許可してください')
  }
  if (!put.ok) throw new Error(`保存先に送れませんでした（${put.status}）`)
  return j.publicUrl
}

/** 動画ファイルを保存先（S3互換ストレージ。未設定なら Supabase Storage の公開バケット edu-videos / 会社のフォルダ）に上げて、URLと長さを返す。 */
export async function uploadVideo(companyId: string, file: File): Promise<{ url: string; durationSec: number | null }> {
  if (!isSupabaseConfigured()) throw new Error('動画のアップロードは、本番（データベースにつないだ状態）で使えます')
  if (!VIDEO_TYPES.includes(file.type)) throw new Error('動画は、mp4・webm・mov のファイルを選んでください')
  if (file.size > VIDEO_MAX_BYTES) throw new Error('動画ファイルは500MBまでです')
  const objectUrl = URL.createObjectURL(file)
  const durationSec = await probeDuration(objectUrl); URL.revokeObjectURL(objectUrl)
  if (durationSec === null) throw new Error('動画の長さを読み取れませんでした。別の形式（mp4）で書き出してください')
  if (durationSec < 5) throw new Error('動画は5秒以上にしてください')
  const viaServer = await uploadViaServer(file)
  if (viaServer !== null) return { url: viaServer, durationSec }
  const ext = file.type === 'video/webm' ? 'webm' : file.type === 'video/quicktime' ? 'mov' : 'mp4'
  const path = `${companyId}/${crypto.randomUUID()}.${ext}`
  const sb = getSupabase()!
  const { error } = await sb.storage.from('edu-videos').upload(path, file, { contentType: file.type, upsert: false, cacheControl: '31536000' })
  if (error !== null) throw new Error(error.message)
  return { url: sb.storage.from('edu-videos').getPublicUrl(path).data.publicUrl, durationSec }
}
