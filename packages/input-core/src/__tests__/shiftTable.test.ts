import { describe, it, expect } from 'vitest'
import { patternHours, monthDays, summarizeShiftTable, applyHopesToGrid, type ShiftPattern } from '../shift/shiftTable.js'

const P: ShiftPattern[] = [
  { key: '日A', label: '日勤A', start: '08:00', end: '17:00', breakMin: 60, working: true },
  { key: '夜A', label: '夜勤A', start: '21:00', end: '09:00', breakMin: 120, working: true },
  { key: '休', label: '公休', start: '', end: '', breakMin: 0, working: false },
]

describe('[シフト管理表] 勤務時間', () => {
  it('日勤は 休憩を引いて8時間、夜勤は 日をまたいで10時間、休みは0', () => {
    expect(patternHours(P[0]!)).toBe(8)
    expect(patternHours(P[1]!)).toBe(10)
    expect(patternHours(P[2]!)).toBe(0)
  })
  it('時刻が不正な区分は0時間（落ちない）', () => {
    expect(patternHours({ key: 'x', label: '', start: 'zz', end: '', breakMin: 0, working: true })).toBe(0)
  })
  it('月の日数と曜日（2026-02は28日・1日は日曜）', () => {
    const d = monthDays('2026-02')
    expect(d).toHaveLength(28)
    expect(d[0]!.dow).toBe(0)
    expect(monthDays('x')).toEqual([])
  })
})

describe('[シフト管理表] 集計', () => {
  const days = monthDays('2026-02') // 2/1(日) 〜 2/28(土): 週は 日 / 月〜日 ×3 / 月〜土
  it('出勤日数・時間・日別の体制を数える（区分が未登録のキーは勤務なし）', () => {
    const grid = { a: ['日A', '日A', '休', '夜A', '??', ...Array(23).fill('')], b: ['', '日A', ...Array(26).fill('')] }
    const s = summarizeShiftTable(P, days, grid)
    expect(s.staff.a).toMatchObject({ workDays: 3, hours: 26, maxConsecutive: 2 })
    expect(s.headcount.slice(0, 5)).toEqual([1, 2, 0, 1, 0])
    expect(s.dayHours[1]).toBe(16)
  })
  it('週40時間を超える週があれば overWeek（月曜始まり）', () => {
    const row = Array(28).fill('')
    for (const i of [1, 2, 3, 4, 5, 6]) row[i] = '日A'   // 2/2(月)〜2/7(土) = 6日×8h = 48h
    const s = summarizeShiftTable(P, days, { a: row })
    expect(s.staff.a!.overWeek).toBe(true)
    expect(s.staff.a!.weekHours[1]).toBe(48)
    const ok = Array(28).fill(''); for (const i of [1, 2, 3, 4, 5]) ok[i] = '日A'   // 5日×8h=40h は超過ではない
    expect(summarizeShiftTable(P, days, { a: ok }).staff.a!.overWeek).toBe(false)
  })
})

describe('[シフト管理表] 希望の反映', () => {
  it('空いているセルだけに入れ、入っているセルは変えない。名簿にない人は無視', () => {
    const grid = { a: ['日A', '', ''] as string[] }
    const r = applyHopesToGrid(grid, 3, [{ staffNo: 'a', days: { '1': '休', '2': '休', '3': '夜' } }, { staffNo: 'zz', days: { '1': '休' } }], { off: '休', night: '夜A', day: '日A' })
    expect(r.grid.a).toEqual(['日A', '休', '夜A'])
    expect(r.filled).toBe(2)
    expect(grid.a).toEqual(['日A', '', ''])    // 元は変えない
  })
})
