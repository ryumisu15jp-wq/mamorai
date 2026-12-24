import { useEffect, useMemo, useState } from 'react'
import { Dashboard } from './features/dashboard/Dashboard.js'
import { QuickDailyReport } from './features/report/QuickDailyReport.js'
import { StructuredReport } from './features/report/StructuredReport.js'
import { MonthlyReport } from './features/month/MonthlyReport.js'
import { ReportList } from './features/report/ReportList.js'
import { ImportReports } from './features/report/ImportReports.js'
import { RiskRanking } from './features/risk/RiskRanking.js'
import { ShiftMonth } from './features/shift/ShiftMonth.js'
import { DailyAssignment } from './features/shift/DailyAssignment.js'
import { Placement } from './features/placement/Placement.js'
import { ConstraintEditor } from './features/shift/ConstraintEditor.js'
import { AiOptimizer } from './features/shift/AiOptimizer.js'
import { LaborAlerts } from './features/shift/LaborAlerts.js'
import { Notifications } from './features/notify/Notifications.js'
import { Education } from './features/training/Education.js'
import { EducationForms } from './features/training/EducationForms.js'
import { TemplateSettings } from './features/template/TemplateSettings.js'
import { OutputCenter } from './features/output/OutputCenter.js'
import { LeaveSiteApproval } from './features/leave/LeaveSiteApproval.js'
import { LeaveApproval } from './features/leave/LeaveApproval.js'
import { StaffRegister } from './features/staff/StaffRegister.js'
import { StaffProfiles } from './features/staff/StaffProfiles.js'
import { PcBoard } from './features/jyoban/PcBoard.js'
import { PcApprovals } from './features/approvals/PcApprovals.js'
import { PcShiftTable } from './features/shift/PcShiftTable.js'
import { PcEduCourses } from './features/education/PcEduCourses.js'
import { PcPoints } from './features/points/PcPoints.js'
import { PcMembers } from './features/members/PcMembers.js'
import { PcRoles } from './features/roles/PcRoles.js'
import { loadMyPermissions } from './features/roles/rolesApi.js'
import { listCorrections } from './features/approvals/correctionsApi.js'
import { ConsoleNav, type NavGroup } from './shell/ConsoleNav.js'
import { TrainingSiteApproval } from './features/training/TrainingSiteApproval.js'
import { TrainingManage } from './features/training/TrainingManage.js'
import { CompanyManagement } from './features/platform/CompanyManagement.js'
import { ContractStatus } from './features/platform/ContractStatus.js'
import { OpsDashboard } from './features/platform/OpsDashboard.js'
import { SecurityCheck } from './features/platform/SecurityCheck.js'
import { PlatformNotice } from './features/platform/PlatformNotice.js'
import { JyobanSettings } from './features/jyoban/JyobanSettings.js'
import { demoConstraints } from './features/shift/demoShift.js'
import { capabilitiesWithPermissions, ROLE_LABEL, type Capability, type ConstraintDef } from '@mamorai/input-core'
import { OPERATION_MODE, JYOBAN_ONLY } from './shared/operationMode.js'
import { JyobanBoard } from './features/jyoban/JyobanBoard.js'
import { setSiteCodes } from './shared/runtimeCtx.js'
import { isSupabaseConfigured } from './lib/supabaseClient.js'
import { APP_VERSION } from './version.js'
import type { Session } from './features/auth/authTypes.js'

// MAMOR-AI デスクトップ MVP のシェル。
// WebView2 前提の PC 専用アプリ（Tauri v2 で dist/ をラップして配布）。
// 各画面の集計・ワークフロー・リスク・シフト最適化は @mamorai/input-core に委譲（層分離厳守）。

type Tab =
  | 'opsdash' | 'companies' | 'contracts' | 'seccheck' | 'platnotice'
  | 'dashboard' | 'staffreg' | 'staffprofile'
  | 'leaveapprove' | 'trmanage' | 'jyoban' | 'board' | 'sitetoday' | 'approvals' | 'roles' | 'members' | 'points' | 'educontent' | 'shifttable'
  | 'sreport' | 'report' | 'output' | 'month' | 'list' | 'import' | 'risk'
  | 'shift' | 'assign' | 'placement' | 'ai' | 'labor' | 'leave' | 'trapply'
  | 'constraint' | 'template' | 'education' | 'edudocs' | 'notify'

// 各タブは capability に紐づく。ログインロールが持つ capability のタブだけ表示する（コンソール別）。
const TABS: { key: Tab; label: string; cap: Capability }[] = [
  // 運営(TRYANGROW)
  { key: 'opsdash', label: 'ダッシュボード', cap: 'ops_dashboard' },
  { key: 'companies', label: '会社管理', cap: 'company_management' },
  { key: 'contracts', label: '契約状況', cap: 'contract_status' },
  { key: 'seccheck', label: 'セキュリティチェック', cap: 'security_check' },
  { key: 'platnotice', label: 'お知らせ', cap: 'platform_notice' },
  // 上番報告（上番ボードは全ロール共通の入口なので先頭。現場PCでは「現場の今日」）
  { key: 'board', label: '上番ボード', cap: 'jyoban_board' },
  { key: 'sitetoday', label: '現場の今日', cap: 'jyoban_board' },
  { key: 'approvals', label: '申請・訂正の承認', cap: 'correction_approval' },
  { key: 'roles', label: '権限ロール設定', cap: 'role_management' },
  { key: 'points', label: 'ポイント付与', cap: 'point_grant' },
  { key: 'shifttable', label: 'シフト管理表', cap: 'shift_table' },
  { key: 'educontent', label: '社内教育（動画・テスト）', cap: 'edu_content' },
  { key: 'members', label: '社員の追加', cap: 'member_management' },
  // 会社
  { key: 'leaveapprove', label: '有給確認', cap: 'leave_approval' },
  { key: 'trmanage', label: '講習会管理', cap: 'training_manage' },
  { key: 'jyoban', label: '現場の設定', cap: 'jyoban_settings' },
  // 現場
  { key: 'dashboard', label: 'ダッシュボード', cap: 'dashboard' },
  { key: 'staffprofile', label: '勤務員の個人情報', cap: 'staff_profile' },
  { key: 'staffreg', label: '勤務員登録', cap: 'staff_register' },
  { key: 'sreport', label: '日報入力', cap: 'daily_report' },
  { key: 'report', label: '日報入力(簡易)', cap: 'daily_report' },
  { key: 'output', label: '出力センター', cap: 'output' },
  { key: 'month', label: '月報', cap: 'monthly' },
  { key: 'list', label: '日報一覧', cap: 'report_list' },
  { key: 'import', label: '日報取込', cap: 'report_import' },
  { key: 'risk', label: 'リスク', cap: 'risk' },
  { key: 'shift', label: 'シフト', cap: 'shift' },
  { key: 'assign', label: '配置(日次)', cap: 'assignment' },
  { key: 'placement', label: '配置予定・実績', cap: 'placement' },
  { key: 'ai', label: 'AIシフト', cap: 'ai_shift' },
  { key: 'labor', label: '労務', cap: 'labor' },
  { key: 'leave', label: '有給承認', cap: 'leave_site_approval' },
  { key: 'trapply', label: '講習会承認', cap: 'training_site_approval' },
  // 共通/会社設定
  { key: 'constraint', label: '労務ルール', cap: 'constraint' },
  { key: 'template', label: 'テンプレ設定', cap: 'template' },
  { key: 'edudocs', label: '教育指導簿', cap: 'edu_docs' },
  { key: 'education', label: '教育', cap: 'education' },
  { key: 'notify', label: '通知', cap: 'notify' },
]

export function App({ session, onLogout }: { session?: Session; onLogout?: () => void } = {}): JSX.Element {
  // ロール未指定（直接起動）は本社管理者相当で全機能表示（開発時の後方互換）。
  const role = session?.role ?? 'company_admin'
  // 現場ログインの実コードを各API(staff/leave)のRPCスコープに反映。
  useMemo(() => setSiteCodes(session?.companyCode, session?.siteCode), [session?.companyCode, session?.siteCode])
  // 権限ロール設定（0421）の表を、メニューに重ねる。取得できない間・デモは、ロール固定のメニュー
  const [perms, setPerms] = useState<Record<string, string> | null>(null)
  useEffect(() => {
    if (role === 'platform_admin') return
    let live = true
    void loadMyPermissions(role === 'site_operator' ? 'site' : 'company').then((f) => { if (live) setPerms(f) })
    return () => { live = false }
  }, [role])
  const caps = useMemo(() => new Set(capabilitiesWithPermissions(role, OPERATION_MODE, perms)), [role, perms])
  const tabs = useMemo(() => TABS
    .filter((t) => caps.has(t.cap) && !(role === 'site_operator' && t.key === 'sitetoday'))
    .map((t) => (role === 'site_operator' && t.key === 'board' ? { ...t, label: '現場の今日' } : t)), [caps, role])

  const [tab, setTab] = useState<Tab>(() => tabs[0]?.key ?? 'sreport')
  // 複数現場を担当する社員/役員向け: ログイン後に担当現場を切替（担当外は表示しない）。
  const assignedSites = session?.assignedSites ?? (role === 'site_operator' ? ['ブルガリホテル東京', '立川立飛', 'ららテラス立川'] : [])
  const [currentSite, setCurrentSite] = useState<string>(() => assignedSites[0] ?? '')
  // 制約は「制約」タブと「AIシフト」タブで共有する（NL構造化→エディタ反映を体現）。
  const [constraints, setConstraints] = useState<ConstraintDef[]>(() => demoConstraints())

  const [focusSite, setFocusSite] = useState<string | null>(null)
  const [badges, setBadges] = useState<{ board?: number; approvals?: number }>({})
  const realm = role === 'site_operator' ? 'site' : 'company'
  // 承認待ちの件数をメニューに出す（画面を開く前から。60秒ごと）
  useEffect(() => {
    if (!caps.has('correction_approval') || !isSupabaseConfigured()) return
    const load = (): void => { void listCorrections(realm, 'open').then((l) => setBadges((b) => ({ ...b, approvals: l.length }))).catch(() => undefined) }
    load(); const t = setInterval(load, 60000); return () => clearInterval(t)
  }, [caps, realm])
  const roleLabel: Record<string, string> = ROLE_LABEL
  const allow = (t: Tab): boolean => tabs.some((x) => x.key === t)
  const GROUP: Partial<Record<Tab, string>> = {
    board: '毎日の運用', sitetoday: '毎日の運用', approvals: '毎日の運用', staffprofile: '毎日の運用', staffreg: '毎日の運用', leaveapprove: '毎日の運用', points: '毎日の運用', educontent: '毎日の運用', shifttable: '毎日の運用',
    jyoban: '管理設定', roles: '管理設定', members: '管理設定', opsdash: '運営', companies: '運営', contracts: '運営', seccheck: '運営', platnotice: '運営',
  }
  const navGroups: NavGroup[] = useMemo(() => {
    const order = ['毎日の運用', '管理設定', '運営', 'その他の機能']
    const by = new Map<string, NavGroup['items']>()
    for (const t of tabs) {
      const g = GROUP[t.key] ?? 'その他の機能'
      const badge = t.key === 'board' ? badges.board : t.key === 'approvals' ? badges.approvals : undefined
      by.set(g, [...(by.get(g) ?? []), { key: t.key, label: t.label, badge }])
    }
    return order.filter((g) => by.has(g)).map((g) => ({ title: g, items: by.get(g) ?? [] }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs, badges])

  return (
    <div className="app-shell">
      <ConsoleNav
        groups={navGroups}
        active={tab}
        onPick={(k) => { if (k !== 'sitetoday') setFocusSite(null); setTab(k as Tab) }}
        roleLabel={roleLabel[role] ?? role}
        who={session?.email}
        sub={session?.siteCode ? `現場 ${session.siteCode}` : undefined}
        siteSwitch={assignedSites.length > 1 ? { sites: assignedSites, value: currentSite, onChange: setCurrentSite } : undefined}
        onLogout={onLogout}
        foot={`${APP_VERSION} / DB接続: ${isSupabaseConfigured() ? 'ON（本番DB）' : 'OFF（デモ）'}${JYOBAN_ONLY ? '（上下番のみ運用中）' : ''}`}
      />
      <main className={`app-main${tab === 'board' && role !== 'site_operator' || tab === 'approvals' || tab === 'roles' ? ' app-main-flush' : ''}`} id="main">
        {tabs.length === 0 && (
          <div className="card"><div className="card-b">
            <h1>いまは上下番の運用だけを行っています</h1>
            <p className="muted">この役割で使う画面は、上下番以外の機能を再開したときに使えるようになります。</p>
          </div></div>
        )}
        {tab === 'board' && allow('board') && (role === 'site_operator'
          ? <JyobanBoard realm="site" title="現場の今日" />
          : <PcBoard onOpenSite={(id) => { setFocusSite(id); setTab('sitetoday') }} onOpenApprovals={() => setTab('approvals')} onBadges={(b) => setBadges((x) => (x.board === b.board && x.approvals === b.approvals ? x : { ...x, ...b }))} />)}
        {tab === 'sitetoday' && allow('sitetoday') && (
          <div>
            {focusSite && <p className="muted" style={{ marginBottom: 8 }}>1つの現場だけを表示しています。<button type="button" className="btn-sm" onClick={() => setFocusSite(null)}>すべての現場を表示</button></p>}
            <JyobanBoard realm="company" siteId={focusSite} title="現場の今日" />
          </div>
        )}
        {tab === 'approvals' && allow('approvals') && <PcApprovals realm={realm} onBadges={(n) => setBadges((x) => (x.approvals === n ? x : { ...x, approvals: n }))} />}
        {tab === 'opsdash' && allow('opsdash') && <OpsDashboard />}
        {tab === 'companies' && allow('companies') && <CompanyManagement />}
        {tab === 'contracts' && allow('contracts') && <ContractStatus />}
        {tab === 'seccheck' && allow('seccheck') && <SecurityCheck />}
        {tab === 'platnotice' && allow('platnotice') && <PlatformNotice />}
        {tab === 'leaveapprove' && allow('leaveapprove') && <LeaveApproval />}
        {tab === 'trmanage' && allow('trmanage') && <TrainingManage />}
        {tab === 'jyoban' && allow('jyoban') && <JyobanSettings />}
        {tab === 'roles' && allow('roles') && <PcRoles />}
        {tab === 'shifttable' && allow('shifttable') && <PcShiftTable />}
        {tab === 'educontent' && allow('educontent') && <PcEduCourses />}
        {tab === 'points' && allow('points') && <PcPoints />}
        {tab === 'members' && allow('members') && <PcMembers isAdmin={role === 'company_admin'} />}
        {tab === 'dashboard' && allow('dashboard') && <Dashboard onNavigate={setTab} />}
        {tab === 'staffprofile' && allow('staffprofile') && <StaffProfiles isAdmin={role === 'company_admin'} />}
        {tab === 'staffreg' && allow('staffreg') && <StaffRegister />}
        {tab === 'sreport' && allow('sreport') && <StructuredReport />}
        {tab === 'report' && allow('report') && <QuickDailyReport />}
        {tab === 'output' && allow('output') && <OutputCenter />}
        {tab === 'month' && allow('month') && <MonthlyReport />}
        {tab === 'list' && allow('list') && <ReportList />}
        {tab === 'import' && allow('import') && <ImportReports />}
        {tab === 'risk' && allow('risk') && <RiskRanking />}
        {tab === 'shift' && allow('shift') && <ShiftMonth />}
        {tab === 'assign' && allow('assign') && <DailyAssignment />}
        {tab === 'placement' && allow('placement') && <Placement />}
        {tab === 'ai' && allow('ai') && <AiOptimizer constraints={constraints} onChange={setConstraints} />}
        {tab === 'labor' && allow('labor') && <LaborAlerts constraints={constraints} />}
        {tab === 'leave' && allow('leave') && <LeaveSiteApproval />}
        {tab === 'trapply' && allow('trapply') && <TrainingSiteApproval />}
        {tab === 'constraint' && allow('constraint') && <ConstraintEditor constraints={constraints} onChange={setConstraints} />}
        {tab === 'template' && allow('template') && <TemplateSettings />}
        {tab === 'edudocs' && allow('edudocs') && <EducationForms />}
        {tab === 'education' && allow('education') && <Education />}
        {tab === 'notify' && allow('notify') && <Notifications />}
      </main>
    </div>
  )
}
