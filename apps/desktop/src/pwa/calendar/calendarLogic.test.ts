import { describe, expect, it } from 'vitest'
import { dayDate, daysInMonth, dayState, firstWeekday, fmtMinutes, kindOf, shiftMonth } from './calendarLogic.js'
import type { AttendanceDay } from './attendanceApi.js'

const day = (o: Partial<AttendanceDay>): AttendanceDay => ({ date: '2026-12-10', work: false, site: null, slot: null, onduty: null, offduty: null, minutes: null, leave: false, fix: false, ...o })

describe('calendarLogic', () => {
  it('月の移動・日数・1日の曜日', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(daysInMonth('2026-02')).toBe(28)
    expect(daysInMonth('2028-02')).toBe(29)
    expect(firstWeekday('2026-12')).toBe(2) // 2026-12-01 は火曜
    expect(dayDate('2026-12', 5)).toBe('2026-12-05')
  })
  it('日の種類: 依頼中 > 休暇 > 勤務', () => {
    expect(kindOf(undefined)).toBe('none')
    expect(kindOf(day({ work: true }))).toBe('work')
    expect(kindOf(day({ work: true, leave: true }))).toBe('leave')
    expect(kindOf(day({ work: true, fix: true }))).toBe('fix')
  })
  it('実働の表示', () => {
    expect(fmtMinutes(480)).toBe('8時間00分')
    expect(fmtMinutes(565)).toBe('9時間25分')
    expect(fmtMinutes(null)).toBe('—')
  })
  it('日の状態', () => {
    expect(dayState(undefined).label).toBe('記録なし')
    expect(dayState(day({ work: true, onduty: '07:41' })).label).toBe('勤務中')
    expect(dayState(day({ work: true, onduty: '07:41', offduty: '17:06' })).label).toBe('勤務済み')
    expect(dayState(day({ leave: true })).tone).toBe('blue')
    expect(dayState(day({ fix: true })).tone).toBe('warn')
  })
})
