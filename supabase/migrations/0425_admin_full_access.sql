-- 0425: 本部（company_admin）は、上下番ボードと申請・訂正・休暇も編集できる（初期値の見直し。追加のみ・冪等）
--   0421 の初期値では、本部は board / requests が「閲覧」で、有給の承認・却下ができなかった。
--   管理者はあらゆる設定ができる、という方針に合わせて「編集」にする。会社ごとの上書き（role_permission_overrides）はそのまま優先される。
update public.role_permission_defaults set level = 'E'
 where role = 'company_admin' and feature in ('board', 'requests') and level <> 'E';
