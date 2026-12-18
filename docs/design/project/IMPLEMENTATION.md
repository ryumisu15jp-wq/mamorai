# 新デザイン（デザインキャンバス）の実装状況

`*.dc.html` は「見た目・文言・画面遷移の仕様」。HTML は組み込まず、既存の React/Vite の部品で作り直している。
色・フォントは `apps/desktop/src/styles/tokens.css`（README の「デザイントークン」と同じ値）。

## 勤務員アプリ（`apps/desktop/src/pwa/`）
| 画面 | 実装 | 状態 |
| --- | --- | --- |
| TabBar・Menu（≡） | `dc/Chrome.tsx`、`WorkerApp.tsx` | 済み。上下番だけの運用は「上下番・カレンダー・申請」、フルは「共有」も出す。ポイントは未実装のため出さない |
| Main（上下番） | `jyoban/JyobanTab.tsx` | 済み。押すと既存の報告フロー（`JyobanApp`。位置確認・送信待ち）の確認シートが開く。判定のロジックは作り直していない |
| Calendar | `calendar/` ＋ `0419_worker_attendance_requests.sql`（`worker_attendance_month`） | 済み |
| Requests | `requests/` ＋ 0419（`worker_correction_*`） | 済み（本人の依頼・取り下げ・一覧まで）。**承認して元の記録に取り消し＋新しい記録を足す側は、PcApprovals で作る** |
| Login・Password・Settings・Profile | `WorkerApp.tsx`（Login）、`screens/Settings.tsx` | トークンの色は反映済み。構成の作り直しは未 |
| Share・Points・PointExchange・Education*・Chat・Site | — | 後回し |

## 決めたこと
- 設定に「給与の振込口座」は置かない（警備員名簿に要る項目まで）。
- PIN の規則（6けた以上・生年月日／電話番号／スタッフNoと違う・同じ数字や連番でない）は、Login/Password の作り直しのときに DB 側と合わせる。
- NFC タグには、現場の QR と同じ URL（`/app/r/<トークン>`）を書き込む。かざすだけで勤務用の画面が開く（iPhone でも使える）。
- 運用モード `VITE_OPERATION_MODE` で隠している機能は、隠したまま。

## 管理コンソール（`apps/desktop/src/`）
| 画面 | 実装 | 状態 |
| --- | --- | --- |
| PcNav（左メニュー） | `shell/ConsoleNav.tsx`、`styles/console.css`、`App.tsx` | 済み。白地、「毎日の運用」「管理設定」などのまとまり、件数のバッジ（未上番・承認待ち） |
| PcBoard（上番ボード） | `features/jyoban/PcBoard.tsx`、`boardSummary.ts` | 済み。本社PC・管理者・支店。指標6つ、現場ごとの状態、「対応が必要」。判定は `computeCrewStatus`（足し合わせるだけ）。**「現場責任者」の列は、現場ごとの責任者のデータがないため出していない**（PcSiteSettings で現場の設定に責任者を持たせたあと追加）。電話は `tel:` のリンク。「自動SMSの送信済み」は、通知の台帳を読む仕組みが要るため未対応 |
| PcSite（現場の今日） | `features/jyoban/JyobanBoard.tsx`（勤務枠ごとの詳細・訂正・確認済み） | 既存の画面を流用。上番ボードの行から、その現場だけ開く。「代わりの手配」「業務指示」「今週の配置」は未実装（後回し） |
| PcApprovals（申請・訂正の承認） | `features/approvals/`、`0420_correction_approvals.sql` | 済み（訂正の依頼）。現場責任者の確認 → 本社の承認。承認すると、元の記録に取り消しが付き、新しい記録が足される。**休暇は、既存の「有給確認」画面のまま**（ロールの整理後に統合） |
| PcRoles（権限ロール設定） | — | **これから。権限の表を DB に持たせ、RLS とメニューの両方に反映する案を先に出す** |
| PcSiteSettings・PcPoints | `JyobanSettings.tsx`（ラベルのみ「現場の設定」） | 後回し |

### 承認の権限（0420）
- 現場責任者の確認: 現場PC（自現場）／支店（担当現場）／本社PC・管理者。差し戻しは理由が必須。
- 本社の承認: 本社PC・管理者だけ。承認で、`jyoban_do_void` ＋ `jyoban_do_add`（0413）を呼ぶ。勤務枠が特定できなければエラー。
- 教育センター・他社・匿名は、見られず、操作できない。

## PcRoles（権限ロール設定）— 0421

- 表（13機能×7ロール）の初期値は DB の `role_permission_defaults`。会社ごとの上書きは `role_permission_overrides`、変更履歴は `role_permission_audit`。段階は E 編集 / S 担当現場 / M 本人 / V 閲覧 / N なし。
- 「案どおり」の5点の解釈: ①支店・権限者(`company_manager`)は「管制」の表示名（DB値はそのまま・担当現場の範囲）②現場PCは既定で訂正の承認・個人情報なし（会社ごとに上書き可）③本部は訂正・休暇は閲覧のみ ④現場責任者＝台帳の役割が「現場責任者」の勤務員（画面側は未実装）⑤本社が休暇・訂正を承認。
- 反映済み: スタッフ情報・申請/訂正/休暇の承認・本人確認資料。メニューは `capabilitiesWithPermissions`（input-core）で表を重ねる（上下番だけの運用では対象外の機能は出ない）。
- 未反映（次）: 上下番ボードの操作（0413）・現場設定・シフト等を `app_perm` に切り替え、現場責任者の判定。
- テスト: `supabase/tests/roles_check.sql`。
