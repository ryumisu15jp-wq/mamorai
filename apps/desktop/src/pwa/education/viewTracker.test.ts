import { describe, it, expect } from 'vitest'
import { newTracker, onTime, seekBack, takePending, resetLast } from './viewTracker.js'

describe('[社内教育] 視聴の数え方', () => {
  it('通常の速さで進んだぶんだけ数える', () => {
    let s = newTracker()
    for (const t of [0, 0.25, 0.5, 0.75, 1]) s = onTime(s, t, 1)
    expect(s.pending).toBeCloseTo(1, 5)
    expect(s.maxPlayed).toBe(1)
  })
  it('倍速（1.05倍より速い）・大きなジャンプ・巻き戻しは数えない', () => {
    let s = newTracker()
    s = onTime(s, 0, 1)
    s = onTime(s, 0.5, 2); expect(s.pending).toBe(0)       // 2倍速
    s = onTime(s, 30, 1); expect(s.pending).toBe(0)        // 30秒ジャンプ
    s = onTime(s, 10, 1); expect(s.pending).toBe(0)        // 巻き戻し
  })
  it('これまで見た位置より先へは飛べない。戻り先は、見た最大位置', () => {
    let s = newTracker()
    for (const t of [0, 1, 2, 3, 4, 5]) s = onTime(s, t, 1)
    expect(seekBack(s, 100)).toBe(5)
    expect(seekBack(s, 6)).toBeNull()      // 1.5秒以内は許す
    expect(seekBack(s, 2)).toBeNull()      // 戻るのは自由
  })
  it('送る分は最大30秒。残りは次へ回る', () => {
    const { delta, next } = takePending({ maxPlayed: 0, lastTime: 0, pending: 45.4 })
    expect(delta).toBe(30)
    expect(next.pending).toBeCloseTo(15.4, 5)
    expect(takePending({ maxPlayed: 0, lastTime: 0, pending: 0.9 }).delta).toBe(0)
  })
  it('巻き戻した直後は、その位置から数え直す（戻した秒数を水増ししない）', () => {
    let s = newTracker()
    for (const t of [0, 1, 2, 3]) s = onTime(s, t, 1)
    s = resetLast(s, 1)
    s = onTime(s, 1.5, 1)
    expect(s.pending).toBeCloseTo(3.5, 5)
  })
})
