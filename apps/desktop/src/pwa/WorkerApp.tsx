// [勤務員PWA] スマホ特化シェル。スタッフログイン→ボトムナビで5機能。
//   上番報告(出発/上番連絡・現場QR登録) / 希望(シフト希望提出) / 有給(有給申請) / 研修(講習会申込) / 連絡(お知らせ・業務連絡)
import { useEffect, useState } from 'react'
import { signInStaff, changeStaffPin, type Staff } from './staff.js'
import { isSupabaseConfigured } from '../lib/supabaseClient.js'
import { APP_VERSION } from '../version.js'
import { ShiftHope } from './screens/ShiftHope.js'
import { TrainingApplyPwa } from './screens/TrainingApplyPwa.js'
import { Notices } from './screens/Notices.js'
import { JyobanTab } from './jyoban/JyobanTab.js'
import { ensureLoginDevice, saveDevice, loadDevice, registerDevice, fetchContext, rememberSite, pruneStaleSites } from './jyoban/reportApi.js'
import { siteCodes } from '../shared/runtimeCtx.js'
import { Settings } from './screens/Settings.js'
import { AppHeader, TabBar, Drawer, type Page, type TabDef, type MenuItem } from './dc/Chrome.js'
import { CalendarScreen } from './calendar/CalendarScreen.js'
import { EduScreen } from './education/EduScreen.js'
import { PointsScreen } from './points/PointsScreen.js'
import { RequestsScreen } from './requests/RequestsScreen.js'

function StaffLogin({ onLogin, signIn = signInStaff, siteName }: { onLogin: (s: Staff, pin: string) => void; signIn?: (no: string, pin: string) => Promise<Staff | null>; siteName?: string }): JSX.Element {
  const [no, setNo] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const submit = (): void => {
    void signIn(no, pin).then((s) => {
      if (s === null) { setErr('スタッフNoまたはPINが正しくありません'); return }
      onLogin(s, pin)
    }).catch((e: unknown) => setErr(e instanceof Error && e.message !== '' ? e.message : 'ログインに失敗しました'))
  }
  return (
    <div className="pwa-login">
      <div className="pwa-login-card">
        <img src="/logo-full.png" alt="MAMOR-AI" className="pwa-login-logo" />
        <p className="pwa-login-sub">勤務員アプリ{siteName ? ` ・ ${siteName}` : ''}</p>
        <label className="pwa-field">スタッフNo
          <input className="pwa-input" inputMode="numeric" value={no} onChange={(e) => setNo(e.target.value)} placeholder="例: 783" />
        </label>
        <label className="pwa-field">PIN
          <input className="pwa-input" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="4桁" />
        </label>
        {err && <p className="pwa-err" role="alert">{err}</p>}
        <button type="button" className="pwa-btn pwa-btn-primary" onClick={submit}>ログイン</button>
        <p className="pwa-note">初期PINは生年月日の月日（例: 783 → 0415）。初回ログイン後に変更します。</p>
        <p className="pwa-note" style={{ marginTop: 6, fontSize: 11 }}>{APP_VERSION} / DB接続: {isSupabaseConfigured() ? 'ON' : 'OFF'}</p>
      </div>
    </div>
  )
}

// 初回ログイン時のPIN変更画面（変更するまで先へ進めない）。
function PinChange({ staff, oldPin, onDone }: { staff: Staff; oldPin: string; onDone: () => void }): JSX.Element {
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const submit = (): void => {
    if (!/^\d{4,8}$/.test(p1)) { setErr('PINは4〜8桁の数字です'); return }
    if (p1 !== p2) { setErr('確認用PINが一致しません'); return }
    void changeStaffPin(staff.no, oldPin, p1).then(onDone).catch((e: unknown) => setErr(e instanceof Error ? e.message : 'PIN変更に失敗しました'))
  }
  return (
    <div className="pwa-login">
      <div className="pwa-login-card">
        <img src="/logo-full.png" alt="MAMOR-AI" className="pwa-login-logo" />
        <p className="pwa-login-sub">PINの変更（初回）</p>
        <p className="pwa-note" style={{ marginBottom: 12 }}>{staff.name} さん、安全のため初期PINを変更してください。</p>
        <label className="pwa-field">新しいPIN（4〜8桁）
          <input className="pwa-input" type="password" inputMode="numeric" value={p1} onChange={(e) => setP1(e.target.value)} placeholder="新しいPIN" />
        </label>
        <label className="pwa-field">新しいPIN（確認）
          <input className="pwa-input" type="password" inputMode="numeric" value={p2} onChange={(e) => setP2(e.target.value)} placeholder="もう一度入力" />
        </label>
        {err && <p className="pwa-err" role="alert">{err}</p>}
        <button type="button" className="pwa-btn pwa-btn-primary" onClick={submit}>PINを変更して続ける</button>
      </div>
    </div>
  )
}

// 上下番だけの運用では、下部は「上下番・カレンダー・申請」。フルモードは「共有」（お知らせ）も出す。ポイント（本人の残高と履歴）も出す。
const TABS: TabDef[] = [
  { key: 'home', label: '上下番', icon: 'home' },
  { key: 'cal', label: 'カレンダー', icon: 'calendar' },
  { key: 'req', label: '申請', icon: 'request' },
  { key: 'point', label: 'ポイント', icon: 'point' },
  { key: 'share', label: '共有', icon: 'share' },
]
const MENU: MenuItem[] = [
  { key: 'home', label: '上下番', icon: 'home' },
  { key: 'cal', label: '勤怠カレンダー', icon: 'calendar' },
  { key: 'req', label: '申請（訂正・休暇）', icon: 'request' },
  { key: 'point', label: 'ポイント', icon: 'point' },
  { key: 'share', label: '業務共有・お知らせ', icon: 'share' },
  { key: 'hope', label: 'シフト希望', icon: 'shift' },
  { key: 'learn', label: '社内教育（動画・テスト）', icon: 'edu' },
  { key: 'training', label: '講習会の申込', icon: 'edu' },
  { key: 'settings', label: '設定', icon: 'settings' },
]
const TITLE: Record<Page, string> = { home: '上下番', cal: '勤怠カレンダー', req: '申請', share: 'お知らせ', settings: '設定', hope: 'シフト希望', training: '講習会の申込', learn: '社内教育', point: 'ポイント' }

/**
 * qrToken: 現場QR（/app/r/<トークン>）から開いたときの現場。
 *   会社コードは要らない（現場のQRで会社が決まる）。本人登録は QR の登録（jyoban_register_device）と同じで、登録後は /app と同じ下部のタブで使う。
 */
export function WorkerApp({ qrToken }: { qrToken?: string } = {}): JSX.Element {
  const [staff, setStaff] = useState<Staff | null>(null)
  const [loginPin, setLoginPin] = useState('')
  const [page, setPage] = useState<Page>('home')
  const [menu, setMenu] = useState(false)
  // 上番報告用の端末登録（ログイン時に同じスタッフNo＋PINで実施）。null=準備OK
  const [deviceError, setDeviceError] = useState<string | null>(null)
  const [site, setSite] = useState<string>('')
  const [reqDate, setReqDate] = useState<string | null>(null)
  // QR から開いた: 現場名を取り、登録済みの端末（本人）がいれば、そのまま入る
  const [qrReady, setQrReady] = useState(qrToken === undefined)
  const [qrSite, setQrSite] = useState('')
  const [qrErr, setQrErr] = useState<string | null>(null)
  useEffect(() => {
    if (qrToken === undefined) return
    fetchContext(qrToken)
      .then((c) => {
        rememberSite(qrToken, c.site.name); setQrSite(c.site.name)
        void pruneStaleSites(qrToken, c.site.name)
        const d = loadDevice()
        if (c.staff !== null && d !== null) { setStaff({ no: c.staff.no, name: c.staff.name, dob: '', dept: '', sites: [c.site.name] }); setSite(c.site.name) }
      })
      .catch((e: Error) => setQrErr(e.message))
      .finally(() => setQrReady(true))
  }, [qrToken])
  const qrSignIn = (no: string, pin: string): Promise<Staff | null> => registerDevice(qrToken ?? '', no, pin)
    .then((d) => { saveDevice({ secret: d.secret, staffNo: d.staffNo, staffName: d.staffName }); return { no: d.staffNo, name: d.staffName, dob: '', dept: '', sites: [qrSite] } })
    .catch((e: unknown) => { if (e instanceof Error && e.message.includes('PIN')) return null; throw e })

  if (!qrReady) return <div className="pwa-login"><div className="pwa-login-card"><p className="pwa-note">読み込み中…</p></div></div>
  if (staff === null && qrToken !== undefined && qrErr !== null) return <div className="pwa-login"><div className="pwa-login-card"><p className="pwa-err" role="alert">{qrErr}</p></div></div>
  if (staff === null) {
    return <StaffLogin siteName={qrToken !== undefined ? qrSite : undefined} signIn={qrToken !== undefined ? qrSignIn : undefined} onLogin={(s, pin) => {
      setStaff(s); setLoginPin(pin); setSite(s.sites[0] ?? '')
      if (qrToken === undefined) void ensureLoginDevice(siteCodes().companyCode, s.no, pin).then((r) => setDeviceError(r.ok ? null : r.message))
    }} />
  }
  if (staff.pinMustChange) return <PinChange staff={staff} oldPin={loginPin} onDone={() => setStaff({ ...staff, pinMustChange: false })} />

  const go = (p: Page): void => { if (p !== 'req') setReqDate(null); setPage(p); setMenu(false) }
  const logout = (): void => { saveDevice(null); setDeviceError(null); setMenu(false); setPage('home'); setStaff(null) }
  const showTabs = TABS.some((t) => t.key === page)

  return (
    <div className={`pwa-shell${page === 'home' ? ' is-home' : ''}`}>
      <AppHeader title={TITLE[page]} home={page === 'home'} onMenu={() => setMenu(true)} onBell={() => go('share')} />
      <main className="pwa-main">
        {page === 'home' && <JyobanTab deviceError={deviceError} staffName={staff.name} />}
        {page === 'cal' && <CalendarScreen onRequest={(d) => { setReqDate(d); go('req') }} />}
        {page === 'req' && <RequestsScreen staff={staff} site={site} openCorrection={reqDate} />}
        {page === 'settings' && <Settings staff={staff} onBack={() => go('home')} onLogout={logout} />}
        {page === 'learn' && <EduScreen />}
        {page === 'point' && <PointsScreen />}
        {page === 'share' && <Notices />}
        {page === 'hope' && <ShiftHope staff={staff} site={site} />}
        {page === 'training' && <TrainingApplyPwa staff={staff} />}
      </main>
      {showTabs && <TabBar tabs={TABS} active={page} onPick={go} />}
      {menu && <Drawer items={MENU} active={page} name={staff.name} sub={`No.${staff.no}${site ? ` ・ ${site}` : ''}`} onPick={go} onClose={() => setMenu(false)} onLogout={logout} />}
    </div>
  )
}
