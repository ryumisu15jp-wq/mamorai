-- 0419_worker_attendance_requests の検証シナリオ（run_jyoban_rls_check.sh から実行）。各行 PASS/FAIL を出力する。
-- 前提: 0400〜0419 適用済み、jyoban_supabase_stub.sql 適用済み。氏名はすべて架空。
create table if not exists auth.users(id uuid primary key, email text);
insert into auth.users values
 ('11111111-0000-0000-0000-000000000001','admin@a.example'),
 ('11111111-0000-0000-0000-000000000002','hq@a.example'),
 ('11111111-0000-0000-0000-000000000003','branch@a.example'),
 ('11111111-0000-0000-0000-000000000004','edu@a.example'),
 ('22222222-0000-0000-0000-000000000001','admin@b.example');
insert into companies(id,name,code) values
 ('a0000000-0000-0000-0000-00000000000a','A社','AAA-0001'),
 ('b0000000-0000-0000-0000-00000000000b','B社','BBB-0001');
insert into sites(id,name,code,company_id,report_token,shared_device_enabled) values
 ('a1000000-0000-0000-0000-000000000001','A社 現場1','A-01','a0000000-0000-0000-0000-00000000000a','tokenA1xxxxxxxxxxxxxxxxx',false),
 ('a2000000-0000-0000-0000-000000000002','A社 現場2','A-02','a0000000-0000-0000-0000-00000000000a','tokenA2xxxxxxxxxxxxxxxxx',false),
 ('b1000000-0000-0000-0000-000000000001','B社 現場1','B-01','b0000000-0000-0000-0000-00000000000b','tokenB1xxxxxxxxxxxxxxxxx',false);
insert into app_site_credentials(company_code,site_code,pin_hash,site_id,company_id,site_name) values
 ('AAA-0001','A-01',extensions.crypt('2468',extensions.gen_salt('bf')),'a1000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-00000000000a','A社 現場1');
insert into staff(id,company_id,staff_no,name,pin_hash,is_active,site_id) values
 ('5a000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-00000000000a','90001','試験 一郎',extensions.crypt('1234',extensions.gen_salt('bf')),true,'a1000000-0000-0000-0000-000000000001'),
 ('5a000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-00000000000a','90002','試験 二郎',extensions.crypt('5678',extensions.gen_salt('bf')),true,'a1000000-0000-0000-0000-000000000001'),
 ('5a000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-00000000000a','90003','試験 三郎',extensions.crypt('1357',extensions.gen_salt('bf')),true,'a1000000-0000-0000-0000-000000000001'),
 ('5b000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-00000000000b','90001','他社 太郎',extensions.crypt('1111',extensions.gen_salt('bf')),true,'b1000000-0000-0000-0000-000000000001');
-- 現在時刻(JST)の1時間後に始まる勤務枠（受付時間内）
insert into jyoban_slots(id,company_id,site_id,name,work_start,work_end,onduty_required,onduty_due,offduty_required,offduty_due)
select v.id::uuid, v.cid::uuid, v.sid::uuid, '日勤', to_char(t + interval '60 minutes','HH24:MI'), to_char(t + interval '8 hours','HH24:MI'),
       true, to_char(t + interval '45 minutes','HH24:MI'), true, to_char(t + interval '8 hours','HH24:MI')
  from (select date_trunc('minute', now() at time zone 'Asia/Tokyo') t) x,
       (values ('c1000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001'),
               ('c2000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-00000000000a','a2000000-0000-0000-0000-000000000002'),
               ('cb000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-00000000000b','b1000000-0000-0000-0000-000000000001')) v(id,cid,sid);
insert into staff_sites(staff_id,site_id) values ('5a000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001') on conflict do nothing;
create table t_r(n int, name text, ok boolean, detail text);
grant insert, select on t_r to anon, authenticated;
create table t_v(k text, v text);
grant insert, select on t_v to anon, authenticated;

-- 記録（スーパーユーザーで投入。氏名は架空）: 90001 の 2026-12-10（上番07:41・下番17:06）、取消済みの 12-11、90002 の 12-10、他社の 90001 の 12-10
insert into jyoban_reports(company_id,site_id,slot_id,work_date,type,staff_id,staff_no,staff_name,received_at,voided_at) values
 ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001','2026-12-10','onduty', '5a000000-0000-0000-0000-000000000001','90001','試験 一郎', timestamptz '2026-12-10 07:41:00+09', null),
 ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001','2026-12-10','offduty','5a000000-0000-0000-0000-000000000001','90001','試験 一郎', timestamptz '2026-12-10 17:06:00+09', null),
 ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001','2026-12-11','onduty', '5a000000-0000-0000-0000-000000000001','90001','試験 一郎', timestamptz '2026-12-11 07:50:00+09', now()),
 ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001','2026-12-10','onduty', '5a000000-0000-0000-0000-000000000002','90002','試験 二郎', timestamptz '2026-12-10 08:00:00+09', null),
 ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001','2026-11-30','onduty', '5a000000-0000-0000-0000-000000000001','90001','試験 一郎', timestamptz '2026-11-30 07:55:00+09', null),
 ('b0000000-0000-0000-0000-00000000000b','b1000000-0000-0000-0000-000000000001','cb000000-0000-0000-0000-000000000001','2026-12-10','onduty', '5b000000-0000-0000-0000-000000000001','90001','他社 太郎', timestamptz '2026-12-10 06:00:00+09', null);
-- 休暇: 12-14〜12-15 は承認済み、12-20 は申請中
insert into leave_requests(company_id,site_id,staff_no,staff_name,date_from,date_to,days,status,submitted_at) values
 ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','90001','試験 一郎','2026-12-14','2026-12-15',2,'会社承認',current_date),
 ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','90001','試験 一郎','2026-12-20','2026-12-20',1,'申請中',current_date);

set role anon;
do $$ declare r record; begin
  select * into r from jyoban_register_device('tokenA1xxxxxxxxxxxxxxxxx','90001','1234','ua'); insert into t_v values ('dev1', r.device_secret);
  select * into r from jyoban_register_device('tokenB1xxxxxxxxxxxxxxxxx','90001','1111','ub'); insert into t_v values ('devB', r.device_secret);
  select * into r from jyoban_register_device('tokenA1xxxxxxxxxxxxxxxxx','90002','5678','uc'); insert into t_v values ('dev2', r.device_secret);
end $$;
-- 1 カレンダー: 勤務日の上番・下番・実働・現場・勤務枠
do $$ declare j jsonb; d jsonb; begin
  j := worker_attendance_month((select v from t_v where k='dev1'), '2026-12');
  select e into d from jsonb_array_elements(j->'days') e where e->>'date' = '2026-12-10';
  insert into t_r values (1,'カレンダーは上番・下番・実働・現場・勤務枠を返す',
    d->>'onduty' = '07:41' and d->>'offduty' = '17:06' and (d->>'minutes')::int = 565 and (d->>'work')::boolean and d->>'site' = 'A社 現場1' and d->>'slot' = '日勤', d::text);
exception when others then insert into t_r values (1,'カレンダーは上番・下番・実働・現場・勤務枠を返す', false, sqlerrm); end $$;
-- 2 取消済み・他人・他社・他の月は含まない
do $$ declare j jsonb; begin
  j := worker_attendance_month((select v from t_v where k='dev1'), '2026-12');
  insert into t_r values (2,'取消済みの記録・他の月は含まれず、本人の分だけ',
    not exists (select 1 from jsonb_array_elements(j->'days') e where e->>'date' = '2026-12-11' and (e->>'work')::boolean)
    and not exists (select 1 from jsonb_array_elements(j->'days') e where e->>'date' = '2026-11-30')
    and (select count(*) from jsonb_array_elements(j->'days') e where (e->>'work')::boolean) = 1, j::text);
end $$;
do $$ declare j jsonb; begin
  j := worker_attendance_month((select v from t_v where k='devB'), '2026-12');
  insert into t_r values (3,'他社の同じスタッフNoには、自社の記録は見えない（自分の記録だけ）',
    jsonb_array_length(j->'days') = 1 and (j->'days'->0->>'site') = 'B社 現場1', j::text);
end $$;
-- 4 休暇: 承認済みだけが印になる
do $$ declare j jsonb; begin
  j := worker_attendance_month((select v from t_v where k='dev1'), '2026-12');
  insert into t_r values (4,'承認済みの休暇だけがカレンダーに出る（申請中は出ない）',
    (select count(*) from jsonb_array_elements(j->'days') e where (e->>'leave')::boolean and e->>'date' in ('2026-12-14','2026-12-15')) = 2
    and not exists (select 1 from jsonb_array_elements(j->'days') e where e->>'date' = '2026-12-20' and (e->>'leave')::boolean), '');
end $$;
-- 5 年月の形式・本人確認
do $$ declare n int := 0; begin
  begin perform worker_attendance_month((select v from t_v where k='dev1'), '2026-13'); exception when others then n := n + 1; end;
  begin perform worker_attendance_month((select v from t_v where k='dev1'), null); exception when others then n := n + 1; end;
  begin perform worker_attendance_month('x', '2026-12'); exception when others then n := n + 1; end;
  insert into t_r values (5,'不正な年月・端末シークレットなしは拒否', n = 3, n::text);
end $$;
-- 6 訂正の依頼: 出せる。いまの記録が入り、依頼中の日が印になる
do $$ declare id uuid; l jsonb; j jsonb; d date := (now() at time zone 'Asia/Tokyo')::date - 2; begin
  -- きょうの2日前の記録（スーパーユーザー側で後から投入できないため、依頼は「押し忘れ」として出す）
  id := worker_correction_submit((select v from t_v where k='dev1'), d, 'offduty', '17:35', '残業の指示があったため');
  insert into t_v values ('c1', id::text);
  l := worker_corrections_list((select v from t_v where k='dev1'));
  j := worker_attendance_month((select v from t_v where k='dev1'), to_char(d, 'YYYY-MM'));
  insert into t_r values (6,'訂正の依頼を出せて、依頼中は一覧とカレンダーの印に出る',
    jsonb_array_length(l) = 1 and l->0->>'status' = 'pending_lead' and l->0->>'requested_hm' = '17:35' and (l->0->>'current_hm') is null
    and exists (select 1 from jsonb_array_elements(j->'days') e where e->>'date' = d::text and (e->>'fix')::boolean), l::text);
exception when others then insert into t_r values (6,'訂正の依頼を出せて、依頼中は一覧とカレンダーの印に出る', false, sqlerrm); end $$;
-- 7 同じ日・同じ種類の再依頼は置き換え（依頼中は1件）
do $$ declare d date := (now() at time zone 'Asia/Tokyo')::date - 2; l jsonb; begin
  perform worker_correction_submit((select v from t_v where k='dev1'), d, 'offduty', '17:40', '時刻を直します');
  l := worker_corrections_list((select v from t_v where k='dev1'));
  insert into t_r values (7,'同じ日・同じ種類の再依頼は置き換わる', jsonb_array_length(l) = 1 and l->0->>'requested_hm' = '17:40', l::text);
exception when others then insert into t_r values (7,'同じ日・同じ種類の再依頼は置き換わる', false, sqlerrm); end $$;
-- 8 不正な依頼は拒否（未来・古すぎ・時刻形式・理由なし・種類）
do $$ declare d date := (now() at time zone 'Asia/Tokyo')::date; n int := 0; begin
  begin perform worker_correction_submit((select v from t_v where k='dev1'), d + 1, 'onduty', '08:00', 'x'); exception when others then n := n + 1; end;
  begin perform worker_correction_submit((select v from t_v where k='dev1'), d - 40, 'onduty', '08:00', 'x'); exception when others then n := n + 1; end;
  begin perform worker_correction_submit((select v from t_v where k='dev1'), d - 1, 'onduty', '8:00', 'x'); exception when others then n := n + 1; end;
  begin perform worker_correction_submit((select v from t_v where k='dev1'), d - 1, 'onduty', '08:00', '  '); exception when others then n := n + 1; end;
  begin perform worker_correction_submit((select v from t_v where k='dev1'), d - 1, 'wakeup', '08:00', 'x'); exception when others then n := n + 1; end;
  begin perform worker_correction_submit('x', d - 1, 'onduty', '08:00', 'x'); exception when others then n := n + 1; end;
  insert into t_r values (8,'未来・古すぎる日・形式違い・理由なし・種類違い・本人確認なしは拒否', n = 6, n::text);
end $$;
-- 9 他人の依頼は取り下げられない／自分のは取り下げられる
do $$ declare l jsonb; begin
  perform worker_correction_withdraw((select v from t_v where k='dev2'), (select v from t_v where k='c1')::uuid);
  l := worker_corrections_list((select v from t_v where k='dev1'));
  insert into t_r values (9,'他人の依頼は取り下げられない', jsonb_array_length(l) = 1, '');
  perform worker_correction_withdraw((select v from t_v where k='dev1'), (select id::uuid from (select (worker_corrections_list((select v from t_v where k='dev1'))->0->>'id') as id) q));
  l := worker_corrections_list((select v from t_v where k='dev1'));
  insert into t_r values (10,'自分の依頼は取り下げられる（一覧から消える）', jsonb_array_length(l) = 0, l::text);
exception when others then insert into t_r values (10,'依頼の取り下げ', false, sqlerrm); end $$;
-- 11 表は直接読めない
do $$ begin
  perform 1 from jyoban_correction_requests limit 1;
  insert into t_r values (11,'訂正の依頼の表は直接読めない', false, 'ok?');
exception when others then insert into t_r values (11,'訂正の依頼の表は直接読めない', sqlstate = '42501', sqlerrm); end $$;
reset role;
-- 12 本人の記録は書き換わらない（依頼しただけで、元の記録は変わらない）
do $$ begin
  insert into t_r values (12,'依頼しても、元の上下番の記録は変わらない',
    (select count(*) from jyoban_reports where staff_no = '90001' and company_id = 'a0000000-0000-0000-0000-00000000000a' and voided_at is null) = 3
    and (select count(*) from jyoban_reports where voided_at is not null) = 1, '');
end $$;
-- 13 本人確認を呼ぶ RPC はすべて volatile
do $$ declare bad text; begin
  select string_agg(proname, ',') into bad from pg_proc where pronamespace = 'public'::regnamespace and prosrc like '%worker_by_device%' and provolatile <> 'v';
  insert into t_r values (13,'本人確認（worker_by_device）を呼ぶ RPC はすべて volatile', bad is null, coalesce(bad, ''));
end $$;

select n||'. '||case when ok then 'PASS' else 'FAIL' end||'  '||name||case when ok then '' else '  ['||left(coalesce(detail,''),200)||']' end from t_r order by n;
