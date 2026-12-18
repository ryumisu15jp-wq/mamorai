// [管理コンソール] 左メニュー。デザインキャンバスの PcNav に対応（白地・見出しごとのまとまり・件数のバッジ）。
export interface NavItem { key: string; label: string; badge?: number }
export interface NavGroup { title: string; items: NavItem[] }

export function ConsoleNav({ groups, active, onPick, roleLabel, who, sub, siteSwitch, onLogout, foot }: {
  groups: NavGroup[]; active: string; onPick: (key: string) => void
  roleLabel: string; who?: string; sub?: string
  siteSwitch?: { sites: string[]; value: string; onChange: (v: string) => void }
  onLogout?: () => void; foot?: string
}): JSX.Element {
  return (
    <nav className="app-nav" aria-label="サイドナビ">
      <div className="cn-brand">
        <img src="/logo-full.png" alt="MAMOR-AI" className="app-logo-img" />
        <span>管理コンソール</span>
      </div>
      <div className="cn-groups">
        {groups.map((g) => (
          <div key={g.title} className="cn-group">
            <p className="cn-gt">{g.title}</p>
            {g.items.map((i) => (
              <button key={i.key} type="button" className="nav-item" aria-current={active === i.key ? 'page' : undefined} onClick={() => onPick(i.key)}>
                <span>{i.label}</span>
                {i.badge ? <span className="cn-badge" aria-label={`${i.badge}件`}>{i.badge}</span> : null}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="cn-me">
        {siteSwitch && siteSwitch.sites.length > 1 && (
          <select className="nav-siteswitch" aria-label="担当現場を切替" value={siteSwitch.value} onChange={(e) => siteSwitch.onChange(e.target.value)}>
            {siteSwitch.sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        )}
        {who && <p className="cn-who">{who}</p>}
        <p className="cn-role">{roleLabel}{sub ? ` ・ ${sub}` : ''}</p>
        {onLogout && <button type="button" className="nav-logout" onClick={onLogout}>ログアウト</button>}
        {foot && <p className="nav-note">{foot}</p>}
      </div>
    </nav>
  )
}
