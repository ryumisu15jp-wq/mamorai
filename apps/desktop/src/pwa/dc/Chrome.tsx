// [勤務員アプリ] 画面の枠（ヘッダー・下部タブ・左のメニュー）。デザインキャンバスの TabBar / Menu に対応。
import { DcIcon, type DcIconName } from '../icons.js'
import { APP_VERSION } from '../../version.js'

export type Page = 'home' | 'cal' | 'req' | 'share' | 'settings' | 'hope' | 'training' | 'point' | 'learn'

export function AppHeader({ title, onMenu, bell, onBell, home }: { title: string; onMenu: () => void; bell?: number | null; onBell?: () => void; home?: boolean }): JSX.Element {
  return (
    <header className={`dc-head${home ? ' dc-head-home' : ''}`}>
      <button type="button" className="dc-ib" aria-label="メニューを開く" onClick={onMenu}><DcIcon name="menu" /></button>
      <h1>{title}</h1>
      {onBell
        ? <button type="button" className="dc-ib" aria-label={bell ? `お知らせ（${bell}件）` : 'お知らせ'} onClick={onBell}><DcIcon name="bell" />{bell ? <span className="dc-dot" aria-hidden="true">{bell}</span> : null}</button>
        : <span className="dc-sp" />}
    </header>
  )
}

export interface TabDef { key: Page; label: string; icon: DcIconName }

export function TabBar({ tabs, active, onPick }: { tabs: TabDef[]; active: Page; onPick: (p: Page) => void }): JSX.Element {
  return (
    <nav className="dc-tabs" aria-label="メインメニュー">
      {tabs.map((t) => (
        <button key={t.key} type="button" className="dc-tab" aria-current={active === t.key ? 'page' : undefined} onClick={() => onPick(t.key)}>
          <DcIcon name={t.icon} />{t.label}
        </button>
      ))}
    </nav>
  )
}

export interface MenuItem { key: Page; label: string; icon: DcIconName }

export function Drawer({ items, active, name, sub, onPick, onClose, onLogout }: {
  items: MenuItem[]; active: Page; name: string; sub: string
  onPick: (p: Page) => void; onClose: () => void; onLogout: () => void
}): JSX.Element {
  const main = items.filter((i) => i.key !== 'settings')
  const settings = items.find((i) => i.key === 'settings')
  return (
    <div className="dc-scrim" onClick={onClose}>
      <nav className="dc-drawer" role="dialog" aria-modal="true" aria-label="メニュー" onClick={(e) => e.stopPropagation()}>
        <div className="dc-drawer-top">
          <div className="dc-drawer-brand"><span>MAMOR-AI</span><button type="button" className="dc-ib" aria-label="閉じる" onClick={onClose}><DcIcon name="close" /></button></div>
          <div className="dc-me">
            <span className="dc-avatar" aria-hidden="true">{name.slice(0, 1)}</span>
            <div><p className="dc-me-name">{name}</p><p className="dc-me-sub">{sub}</p></div>
          </div>
        </div>
        <div className="dc-links">
          {main.map((i) => (
            <button key={i.key} type="button" className="dc-link" aria-current={active === i.key ? 'page' : undefined} onClick={() => onPick(i.key)}><DcIcon name={i.icon} />{i.label}</button>
          ))}
          {settings && (<>
            <div className="dc-sep" />
            <button type="button" className="dc-link" aria-current={active === 'settings' ? 'page' : undefined} onClick={() => onPick('settings')}><DcIcon name="settings" />{settings.label}</button>
          </>)}
        </div>
        <div className="dc-drawer-foot">
          <button type="button" className="dc-logout" onClick={onLogout}>ログアウト</button>
          <p className="dc-ver">バージョン {APP_VERSION.split(' ')[0]}</p>
        </div>
      </nav>
    </div>
  )
}
