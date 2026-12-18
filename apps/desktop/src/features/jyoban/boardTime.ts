// [上番ボード] サーバ時刻 + 経過時間で「いま」を進める（端末の時計ずれに左右されない）。
/** nowLocal 'YYYY-MM-DDTHH:MM' に ms ミリ秒を足す */
export function advance(nowLocal: string, ms: number): string {
  const [d, t] = nowLocal.split('T') as [string, string]
  const [y, mo, da] = d.split('-').map(Number) as [number, number, number]
  const [h, mi] = t.split(':').map(Number) as [number, number]
  const x = new Date(Date.UTC(y, mo - 1, da, h, mi) + ms)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${x.getUTCFullYear()}-${p(x.getUTCMonth() + 1)}-${p(x.getUTCDate())}T${p(x.getUTCHours())}:${p(x.getUTCMinutes())}`
}
