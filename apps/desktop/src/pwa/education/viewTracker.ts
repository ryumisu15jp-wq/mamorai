// [社内教育] 動画を「飛ばさず・倍速にせず」見た秒数だけを数える（純粋）。サーバー（worker_edu_beat）が、さらに実時間で上限をかける。
export interface TrackerState { maxPlayed: number; lastTime: number | null; pending: number }
export const newTracker = (): TrackerState => ({ maxPlayed: 0, lastTime: null, pending: 0 })

/** timeupdate: 通常の速さで進んだぶんだけ、見た秒数に足す。大きなジャンプ・巻き戻し・倍速は足さない。 */
export function onTime(s: TrackerState, t: number, rate: number): TrackerState {
  let pending = s.pending
  if (s.lastTime !== null && rate <= 1.05) {
    const dt = t - s.lastTime
    if (dt > 0 && dt <= 1.5) pending += dt
  }
  return { maxPlayed: Math.max(s.maxPlayed, t), lastTime: t, pending }
}
/** seeking: これまで再生した位置より先（+1.5秒より先）には飛べない。戻り先を返す（飛べるなら null）。 */
export const seekBack = (s: TrackerState, target: number): number | null => (target > s.maxPlayed + 1.5 ? s.maxPlayed : null)
/** 送る分を取り出す（最大30秒）。残りは次へ。 */
export function takePending(s: TrackerState): { delta: number; next: TrackerState } {
  const delta = Math.min(30, Math.floor(s.pending))
  return { delta, next: { ...s, pending: s.pending - delta } }
}
/** 巻き戻し・ジャンプ後の基準を、いまの位置に合わせる（その間の秒数は足さない）。 */
export const resetLast = (s: TrackerState, t: number): TrackerState => ({ ...s, lastTime: t })
