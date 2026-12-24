import { describe, it, expect } from 'vitest'
import { presign } from './s3Presign.js'

describe('S3互換の一時URL（Signature V4）', () => {
  it('AWS公式ドキュメントの例と、署名が一致する', () => {
    // https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html
    const url = presign({
      method: 'GET', endpoint: 'https://s3.amazonaws.com', region: 'us-east-1', bucket: 'examplebucket', key: 'test.txt',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', expiresSec: 86400,
      now: new Date('2013-05-24T00:00:00Z'), pathStyle: false,
    })
    expect(url).toContain('X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404')
    expect(url.startsWith('https://examplebucket.s3.amazonaws.com/test.txt?')).toBe(true)
  })
  it('パス形式では https://エンドポイント/バケット/キー になり、署名するヘッダに種類と大きさが入る', () => {
    const url = presign({
      method: 'PUT', endpoint: 'https://s3.example.jp', region: 'us-east-1', bucket: 'b', key: 'co/uuid.mp4',
      accessKeyId: 'AK', secretAccessKey: 'SK', expiresSec: 900, headers: { 'Content-Type': 'video/mp4', 'Content-Length': '123' },
      now: new Date('2026-01-01T00:00:00Z'),
    })
    expect(url.startsWith('https://s3.example.jp/b/co/uuid.mp4?')).toBe(true)
    expect(url).toContain('X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost')
    expect(url).toContain('X-Amz-Expires=900')
  })
  it('同じ入力なら同じURL。キーや大きさが違えば署名が変わる', () => {
    const base = { method: 'PUT' as const, endpoint: 'https://s3.example.jp', region: 'r', bucket: 'b', accessKeyId: 'AK', secretAccessKey: 'SK', expiresSec: 60, now: new Date('2026-01-01T00:00:00Z') }
    const a = presign({ ...base, key: 'k1', headers: { 'content-length': '1' } })
    expect(presign({ ...base, key: 'k1', headers: { 'content-length': '1' } })).toBe(a)
    expect(presign({ ...base, key: 'k2', headers: { 'content-length': '1' } })).not.toBe(a)
    expect(presign({ ...base, key: 'k1', headers: { 'content-length': '2' } })).not.toBe(a)
  })
})
