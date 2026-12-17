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

## 管理コンソール（これから）
PcBoard → PcApprovals → PcRoles の順。ロールは PcRoles の表を初期値にして、RLS とメニュー表示の両方に反映する案を先に出す。
