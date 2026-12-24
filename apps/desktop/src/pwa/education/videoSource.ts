// [社内教育] 動画のURLを、再生の方法に振り分ける（純粋）。
//   direct : 動画ファイル（mp4 など）→ <video>。再生の進み具合を自動で記録できる
//   embed  : YouTube / Vimeo / Google ドライブの共有リンク → 埋め込み。進み具合は取れないので「最後まで見ました」で記録する
//   link   : それ以外のページ → 新しいタブで開く（埋め込みを拒否するサイトがあるため）
export type VideoSource =
  | { kind: 'direct'; url: string }
  | { kind: 'embed'; url: string; provider: 'YouTube' | 'Vimeo' | 'Googleドライブ' }
  | { kind: 'link'; url: string }

const FILE_EXT = /\.(mp4|m4v|mov|webm|ogv|ogg)(\?.*)?$/i

export function videoSourceOf(raw: string): VideoSource {
  const url = raw.trim()
  let u: URL
  try { u = new URL(url) } catch { return { kind: 'link', url } }
  if (u.protocol !== 'https:') return { kind: 'link', url }
  const host = u.hostname.replace(/^www\.|^m\./, '')
  const id = (s: string | null | undefined): string | null => (s !== null && s !== undefined && /^[\w-]{6,20}$/.test(s) ? s : null)

  if (host === 'youtu.be') { const v = id(u.pathname.slice(1)); if (v !== null) return { kind: 'embed', provider: 'YouTube', url: `https://www.youtube-nocookie.com/embed/${v}` } }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const parts = u.pathname.split('/').filter(Boolean)
    const v = id(u.searchParams.get('v')) ?? (['embed', 'shorts', 'live'].includes(parts[0] ?? '') ? id(parts[1]) : null)
    if (v !== null) return { kind: 'embed', provider: 'YouTube', url: `https://www.youtube-nocookie.com/embed/${v}` }
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const n = u.pathname.split('/').filter(Boolean).find((p) => /^\d{5,}$/.test(p))
    if (n !== undefined) return { kind: 'embed', provider: 'Vimeo', url: `https://player.vimeo.com/video/${n}` }
  }
  if (host === 'drive.google.com') {
    const m = /\/file\/d\/([\w-]+)/.exec(u.pathname)
    const v = m !== null ? id(m[1]) : id(u.searchParams.get('id'))
    if (v !== null) return { kind: 'embed', provider: 'Googleドライブ', url: `https://drive.google.com/file/d/${v}/preview` }
  }
  if (FILE_EXT.test(u.pathname + u.search)) return { kind: 'direct', url }
  // 拡張子のないURL（ストレージの署名付きURLなど）は、まず動画として試し、再生できなければリンクに切り替える
  return { kind: 'direct', url }
}
