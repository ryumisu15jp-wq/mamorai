// [勤務員アプリ] 上下番（ホーム）。デザインキャンバスの Main に対応。
//   今日の勤務（現場・勤務枠・締切）、本人確認の状態、いまの状態（上番前／勤務中／勤務済み）、大きな主ボタン、今日の報告（起床・出発・上番・下番）。
//   現場の登録は QR の読み取り（NFC タグには QR と同じURLを書き込んでおけば、かざすだけで /app/r/<トークン> が開く）。
//   押すと既存の報告フロー（JyobanApp: 位置確認・送信待ち・共用端末の本人確認）の確認シートが開く。判定のロジックはここで作り直さない。
import { useCallback, useEffect, useMemo, useState } from 'react'
import { reportButtons } from '@mamorai/input-core'
import { JyobanApp } from './JyobanApp.js'
import { QrScanner } from './QrScanner.js'
import {
  fetchContext, rememberSite, forgetSite, pruneStaleSites, recentSites, localNow, NetworkError,
  type RecentSite, type ReportContext, type ReportType, type CtxSlot,
} from './reportApi.js'
import { DcIcon } from '../icons.js'
import './jyoban.css'

type View = { kind: 'home' } | { kind: 'scan' } | { kind: 'report'; token: string; slotId?: string; confirm?: ReportType }

const hm = (s: string): string => s.replace(/^0(\d):/, '$1:')
const mdw = (date: string): string => {
  const d = new Date(`${date}T00:00:00`)
  return `${d.getMonth() + 1}月${d.getDate()}日（${'日月火水木金土'[d.getDay()]}）`
}
const MAIN_LABEL: Record<string, string> = { wakeup: '起床を連絡する', departure: '出発を連絡する', onduty: '上番する', offduty: '下番する' }

export function JyobanTab({ deviceError, staffName }: { deviceError: string | null; staffName: string }): JSX.Element {
  const [view, setView] = useState<View>({ kind: 'home' })
  const [sites, setSites] = useState<RecentSite[]>(() => recentSites())
  const [token, setToken] = useState<string | null>(() => recentSites()[0]?.token ?? null)
  const [ctx, setCtx] = useState<ReportContext | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [slotId, setSlotId] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(localNow())

  useEffect(() => { const t = setInterval(() => setNow(localNow()), 15000); return () => clearInterval(t) }, [])

  const load = useCallback((): void => {
    if (token === null) { setCtx(null); return }
    fetchContext(token)
      .then((c) => {
        setCtx(c); setLoadErr(null)
        void pruneStaleSites(token, c.site.name).then((r) => { if (r) setSites(recentSites()) })
        setSlotId((cur) => (cur !== null && c.slots.some((s) => s.id === cur) ? cur : c.slots[0]?.id ?? null))
      })
      .catch((e: Error) => {
        // QRが再発行されて使えなくなった現場は一覧から外し、ほかに覚えている現場があればそちらを開く
        if (!(e instanceof NetworkError) && e.message.startsWith('QRコードが無効')) {
          forgetSite(token)
          const rest = recentSites(); setSites(rest); setToken(rest[0]?.token ?? null)
          setMsg({ ok: false, text: 'この現場のQRは使えなくなりました（再発行されています）。現場に掲示された新しいQRを読み取ってください。' })
          return
        }
        setLoadErr(e instanceof NetworkError ? '通信できません。電波の良い場所で開き直してください' : e.message)
      })
  }, [token])
  useEffect(() => { if (view.kind === 'home') load() }, [load, view.kind])

  const register = (t: string): void => {
    setBusy(true); setMsg(null)
    fetchContext(t)
      .then((c) => {
        rememberSite(t, c.site.name)
        setSites(recentSites()); setToken(t)
        void pruneStaleSites(t, c.site.name).then((r) => { if (r) setSites(recentSites()) })
        setMsg({ ok: true, text: `${c.site.name} を登録しました` })
        setView({ kind: 'home' })
      })
      .catch((e: Error) => {
        setView({ kind: 'home' })
        setMsg({ ok: false, text: e instanceof NetworkError ? '通信できないため登録できませんでした。電波の良い場所でもう一度読み取ってください' : e.message })
      })
      .finally(() => setBusy(false))
  }

  const slot: CtxSlot | undefined = useMemo(() => ctx?.slots.find((s) => s.id === slotId), [ctx, slotId])
  const buttons = useMemo(() => (slot ? reportButtons(slot, slot.workDate, slot.reports) : []), [slot])

  if (view.kind === 'report') {
    return <JyobanApp initialToken={view.token} initialSlotId={view.slotId} initialConfirm={view.confirm} onExit={() => { setSites(recentSites()); setView({ kind: 'home' }) }} />
  }
  if (view.kind === 'scan') {
    return <div className="jy-app"><main className="jy-main"><QrScanner onToken={register} onCancel={() => setView({ kind: 'home' })} /></main></div>
  }

  const onduty = buttons.find((b) => b.type === 'onduty')
  const offduty = buttons.find((b) => b.type === 'offduty')
  const primary = buttons.find((b) => b.primary)
  const state: 'before' | 'working' | 'done' = offduty?.done ? 'done' : onduty?.done ? 'working' : 'before'
  const statusLabel = state === 'done' ? '● 勤務済み' : state === 'working' ? `● 勤務中（上番 ${hm(onduty?.doneAt ?? '')}）` : '● 上番前'
  const today = (ctx?.now ?? now).slice(0, 10)
  const clock = (ctx?.now ?? now).slice(11, 16)
  const hour = Number(clock.slice(0, 2))
  const greet = hour < 11 ? 'おはようございます' : hour < 17 ? 'こんにちは' : 'お疲れさまです'

  return (
    <div className="dc-home">
      <main className="dc-page">
        <div>
          <p className="dc-hello-date">{mdw(today)}</p>
          <p className="dc-hello">{greet}、{staffName}さん</p>
        </div>

        {deviceError !== null && <p className="dc-err" role="alert">上番報告の準備ができませんでした（{deviceError}）。いったんログアウトして、もう一度ログインしてください。</p>}
        {msg !== null && <p className={msg.ok ? 'dc-note' : 'dc-err'} role="status">{msg.text}</p>}

        {token === null || sites.length === 0 ? (
          <section className="dc-card dc-empty" aria-label="現場の登録">
            <p className="dc-h2">勤務する現場を登録します</p>
            <p className="dc-lead">現場に掲示された「MAMOR-AI 上番報告」のQRを読み取ってください。現場のタグにスマホをかざして開いても登録できます。</p>
            <button type="button" className="dc-btn" disabled={busy || deviceError !== null} onClick={() => { setMsg(null); setView({ kind: 'scan' }) }}>{busy ? '確認中…' : '現場のQRを読み取る'}</button>
          </section>
        ) : (<>
          {sites.length > 1 && (
            <div className="dc-picker" role="group" aria-label="現場を選ぶ">
              {sites.map((s) => <button key={s.token} type="button" aria-pressed={s.token === token} onClick={() => { setCtx(null); setSlotId(null); setToken(s.token) }}>{s.name}</button>)}
            </div>
          )}

          <section className="dc-card dc-duty" aria-label="今日の勤務">
            {loadErr !== null ? (
              <><p className="dc-err" role="alert">{loadErr}</p><button type="button" className="dc-btn-sub" onClick={load}>もう一度読み込む</button></>
            ) : ctx === null ? (
              <p className="dc-lead" role="status">読み込み中…</p>
            ) : slot === undefined ? (
              <><p className="dc-site">{ctx.site.name}</p><p className="dc-lead">今日の勤務枠がありません。勤務予定は本社・現場責任者に確認してください。</p></>
            ) : (<>
              <div className="dc-duty-top">
                <span className={`dc-status dc-status-${state === 'before' ? 'wait' : state === 'working' ? 'on' : 'done'}`}>{statusLabel}</span>
              </div>
              <div>
                <p className="dc-site">{ctx.site.name}</p>
                <p className="dc-slot">{slot.name} {hm(slot.workStart)}–{hm(slot.workEnd)}{slot.ondutyDue ? ` ・ 上番の締切 ${hm(slot.ondutyDue)}` : ''}</p>
              </div>
              <p className="dc-clock dc-num" aria-label={`現在 ${clock}`}>{clock}</p>
              {ctx.staff !== null && (
                <div className="dc-checks"><span><DcIcon name="check" />登録した端末で本人確認OK</span></div>
              )}
              <button type="button" className="dc-btn" disabled={deviceError !== null || primary === undefined}
                onClick={() => { if (primary !== undefined) setView({ kind: 'report', token, slotId: slot.id, confirm: primary.type as ReportType }) }}>
                {primary !== undefined ? (MAIN_LABEL[primary.type] ?? '報告する') : '本日の報告は完了しました'}
              </button>
              <button type="button" className="dc-btn-sub" onClick={() => setView({ kind: 'report', token, slotId: slot.id })}>遅れる・休むなど、ほかの報告をする</button>
              <button type="button" className="dc-btn-sub" disabled={busy || deviceError !== null} onClick={() => { setMsg(null); setView({ kind: 'scan' }) }}>タグが読めないときは現場のQRで上番</button>
            </>)}
          </section>

          {slot !== undefined && buttons.length > 0 && (
            <section className="dc-card dc-today" aria-label="今日の報告">
              <h2>今日の報告</h2>
              <ol className="dc-chips">
                {buttons.map((b) => (
                  <li key={b.type} className={b.done ? 'done' : b.primary ? 'next' : b.skipped ? 'skip' : ''}>
                    <b>{b.label.replace(/連絡$/, '')}</b><br />{b.done ? hm(b.doneAt ?? '') : `${hm(b.due)}まで`}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>)}
      </main>
    </div>
  )
}
