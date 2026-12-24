import { describe, it, expect } from 'vitest'
import { courseProgress, topicsOf, filterCourses, categories, videoHours, nextLesson, dueLabel, lessonState } from './eduLogic.js'
import type { CourseRow, LessonRow } from './eduApi.js'

const L = (id: string, title: string, o: Partial<LessonRow> = {}): LessonRow => ({ id, title, minutes: 12, hasTest: true, percent: 0, videoDone: false, passed: false, bestScore: null, total: null, ...o })
const C = (id: string, title: string, kind: string, lessons: LessonRow[], dueOn: string | null = null): CourseRow => ({ id, title, kind, description: null, dueOn, lessons })
const courses = [
  C('c1', '現任教育', '現任教育', [L('a', '警備業法', { passed: true }), L('b', '交通誘導', { percent: 40 }), L('c', '応急手当')], '2027-03-31'),
  C('c2', '施設警備', '新任教育', [L('d', '巡回と記録', { minutes: 30, passed: true })]),
]

describe('[社内教育] 画面用の組み替え', () => {
  it('単元の状態: 合格=完了、見始めた=受講中、それ以外=未受講', () => {
    expect(lessonState(L('x', 'x', { passed: true }))).toBe('done')
    expect(lessonState(L('x', 'x', { percent: 5 }))).toBe('doing')
    expect(lessonState(L('x', 'x', { videoDone: true }))).toBe('doing')
    expect(lessonState(L('x', 'x'))).toBe('todo')
  })
  it('コースの進み具合は、合格した単元の割合', () => {
    expect(courseProgress(courses[0]!)).toEqual({ done: 1, total: 3, pct: 33 })
    expect(courseProgress(C('z', 'z', 'k', []))).toEqual({ done: 0, total: 0, pct: 0 })
  })
  it('トピックは 受講中 → 未受講 → 完了 の順', () => {
    expect(topicsOf(courses, '', null).map((t) => t.lesson.id)).toEqual(['b', 'c', 'a', 'd'])
  })
  it('しぼりこみ（単元名・コース名・種類）と、種類での絞り込み', () => {
    expect(topicsOf(courses, '交通', null).map((t) => t.lesson.id)).toEqual(['b'])
    expect(topicsOf(courses, '施設', null).map((t) => t.lesson.id)).toEqual(['d'])
    expect(topicsOf(courses, '', '新任教育').map((t) => t.lesson.id)).toEqual(['d'])
    expect(filterCourses(courses, '応急', null).map((c) => c.id)).toEqual(['c1'])
  })
  it('カタログは種類ごとの単元数', () => {
    expect(categories(courses, '')).toEqual([{ name: '現任教育', count: 3 }, { name: '新任教育', count: 1 }])
    expect(categories(courses, '新任')).toEqual([{ name: '新任教育', count: 1 }])
  })
  it('動画で受けた時間は、合格した単元の分の合計（0.1時間単位）', () => {
    expect(videoHours(courses)).toBe(0.7)   // 12分＋30分＝42分
    expect(videoHours([])).toBe(0)
  })
  it('次の単元: 指定の後ろの未完了。なければ先頭の未完了。全部終われば null', () => {
    const c = courses[0]!
    expect(nextLesson(c)?.id).toBe('b')
    expect(nextLesson(c, 'b')?.id).toBe('c')
    expect(nextLesson(c, 'c')?.id).toBe('b')
    expect(nextLesson(courses[1]!)).toBeNull()
  })
  it('期限は 月/日', () => {
    expect(dueLabel('2027-03-31')).toBe('3/31')
    expect(dueLabel('2026-12-05')).toBe('12/5')
    expect(dueLabel(null)).toBeNull()
  })
})
