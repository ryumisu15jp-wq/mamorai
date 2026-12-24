import { describe, it, expect } from 'vitest'
import { videoSourceOf } from './videoSource.js'

describe('[社内教育] 動画URLの振り分け', () => {
  it('YouTube の各形式を、埋め込み用URLにそろえる', () => {
    for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://m.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ']) {
      expect(videoSourceOf(u)).toEqual({ kind: 'embed', provider: 'YouTube', url: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ' })
    }
  })
  it('Vimeo・Googleドライブの共有リンクも埋め込みにする', () => {
    expect(videoSourceOf('https://vimeo.com/123456789')).toEqual({ kind: 'embed', provider: 'Vimeo', url: 'https://player.vimeo.com/video/123456789' })
    expect(videoSourceOf('https://drive.google.com/file/d/1AbCdEfGhIjKlMn/view?usp=sharing')).toEqual({ kind: 'embed', provider: 'Googleドライブ', url: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMn/preview' })
  })
  it('動画ファイルは直接再生。拡張子のないURLもまず直接再生を試す', () => {
    expect(videoSourceOf('https://example.com/a/b.mp4?x=1').kind).toBe('direct')
    expect(videoSourceOf('https://example.com/stream/abc').kind).toBe('direct')
  })
  it('https 以外・URLでない文字列は、埋め込まずリンク扱い（javascript: などを埋め込まない）', () => {
    expect(videoSourceOf('http://www.youtube.com/watch?v=dQw4w9WgXcQ').kind).toBe('link')
    expect(videoSourceOf('javascript:alert(1)').kind).toBe('link')
    expect(videoSourceOf('abc').kind).toBe('link')
  })
  it('YouTube のURLでも動画IDがなければ（チャンネルなど）直接再生扱いにならず落ちない', () => {
    expect(() => videoSourceOf('https://www.youtube.com/@channel')).not.toThrow()
  })
})
