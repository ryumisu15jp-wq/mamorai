// S3互換ストレージ（使えるねっと・AWS S3・Cloudflare R2 など）への「アップロード用の一時URL」を作る（AWS Signature V4・クエリ署名）。
//   秘密鍵はこの層の環境変数だけに置く。ブラウザには、期限つきの一時URLだけを渡す。外部ライブラリには頼らない。
import { createHash, createHmac } from 'node:crypto'

export interface PresignInput {
  method: 'GET' | 'PUT'
  /** 例: https://s3.example.jp （末尾の / は不要） */
  endpoint: string
  region: string
  bucket: string
  key: string
  accessKeyId: string
  secretAccessKey: string
  /** 一時URLの有効秒数（1〜604800） */
  expiresSec: number
  /** 署名に含めるヘッダ（小文字）。PUT では content-type / content-length を入れて、種類と大きさを縛る */
  headers?: Record<string, string>
  now?: Date
  /** true: https://endpoint/bucket/key（既定）、false: https://bucket.endpoint/key */
  pathStyle?: boolean
}

const hex = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex')
const hmac = (k: Buffer | string, d: string): Buffer => createHmac('sha256', k).update(d).digest()
/** RFC3986 に沿ったエンコード（S3 の規則）。スラッシュを残すかどうかを選ぶ */
const enc = (s: string, keepSlash = false): string => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).replace(/%2F/g, keepSlash ? '/' : '%2F')

export function presign(i: PresignInput): string {
  const u = new URL(i.endpoint)
  const pathStyle = i.pathStyle ?? true
  const host = pathStyle ? u.host : `${i.bucket}.${u.host}`
  const path = `${pathStyle ? `/${i.bucket}` : ''}/${i.key}`
  const canonPath = path.split('/').map((s) => enc(s)).join('/')
  const t = (i.now ?? new Date()).toISOString().replace(/[-:]|\.\d{3}/g, '')   // 20130524T000000Z
  const day = t.slice(0, 8)
  const scope = `${day}/${i.region}/s3/aws4_request`
  const hdr: Record<string, string> = { host, ...Object.fromEntries(Object.entries(i.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v.trim()])) }
  const names = Object.keys(hdr).sort()
  const q: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${i.accessKeyId}/${scope}`,
    'X-Amz-Date': t,
    'X-Amz-Expires': String(Math.min(604800, Math.max(1, Math.floor(i.expiresSec)))),
    'X-Amz-SignedHeaders': names.join(';'),
  }
  const canonQuery = Object.keys(q).sort().map((k) => `${enc(k)}=${enc(q[k] as string)}`).join('&')
  const canonical = [i.method, canonPath, canonQuery, names.map((n) => `${n}:${hdr[n]}\n`).join(''), names.join(';'), 'UNSIGNED-PAYLOAD'].join('\n')
  const toSign = ['AWS4-HMAC-SHA256', t, scope, hex(canonical)].join('\n')
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${i.secretAccessKey}`, day), i.region), 's3'), 'aws4_request')
  const sig = createHmac('sha256', kSigning).update(toSign).digest('hex')
  return `${u.protocol}//${host}${canonPath}?${canonQuery}&X-Amz-Signature=${sig}`
}
