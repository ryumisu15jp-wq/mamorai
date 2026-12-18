-- 0420_correction_approvals の検証シナリオ（run_jyoban_rls_check.sh から実行）。各行 PASS/FAIL を出力する。
-- 前提: 0400〜0420 適用済み、jyoban_supabase_stub.sql 適用済み。氏名はすべて架空。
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
insert into staff_sites(staff_id,site_id) values
 ('5a000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001'),
 ('5a000000-0000-0000-0000-000000000002','a2000000-0000-0000-0000-000000000002') on conflict do nothing;
update staff set site_id = 'a2000000-0000-0000-0000-000000000002' where id = '5a000000-0000-0000-0000-000000000002';
insert into app_profiles(user_id,role,company_id) values
 ('11111111-0000-0000-0000-000000000001','company_admin','a0000000-0000-0000-0000-00000000000a'),
 ('11111111-0000-0000-0000-000000000002','hq_operator','a0000000-0000-0000-0000-00000000000a'),
 ('11111111-0000-0000-0000-000000000003','company_manager','a0000000-0000-0000-0000-00000000000a'),
 ('11111111-0000-0000-0000-000000000004','education_center','a0000000-0000-0000-0000-00000000000a'),
 ('22222222-0000-0000-0000-000000000001','company_admin','b0000000-0000-0000-0000-00000000000b');
insert into app_profile_sites(user_id,site_id,company_id) values
 ('11111111-0000-0000-0000-000000000003','a2000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-00000000000a');
grant select on companies, app_profiles, sites to authenticated;
-- 既定では、現場PCも管制も「訂正の確認」はできない（表: 現場PC=使えない・管制=閲覧）。確認の流れを検査するため、この会社だけ「担当現場のみ」に上書きする
insert into role_permission_overrides(company_id, feature, role, level) values
 ('a0000000-0000-0000-0000-00000000000a','requests','site_operator','S'),
 ('a0000000-0000-0000-0000-00000000000a','requests','company_manager','S');
create table t_r(n int, name text, ok boolean, detail text);
grant insert, select on t_r to anon, authenticated;
create table t_v(k text, v text);
grant insert, select on t_v to anon, authenticated;
-- 90001 の「2日前」の上番08:00・下番17:05（日本時間）
insert into jyoban_reports(company_id,site_id,slot_id,work_date,type,staff_id,staff_no,staff_name,received_at) values
 ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001', ((now() at time zone 'Asia/Tokyo')::date - 2),'onduty', '5a000000-0000-0000-0000-000000000001','90001','試験 一郎', (((now() at time zone 'Asia/Tokyo')::date - 2) + time '08:00') at time zone 'Asia/Tokyo'),
 ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001', ((now() at time zone 'Asia/Tokyo')::date - 2),'offduty','5a000000-0000-0000-0000-000000000001','90001','試験 一郎', (((now() at time zone 'Asia/Tokyo')::date - 2) + time '17:05') at time zone 'Asia/Tokyo');

set role anon;
do $$ declare r record; d date := (now() at time zone 'Asia/Tokyo')::date; begin
  select * into r from jyoban_register_device('tokenA1xxxxxxxxxxxxxxxxx','90001','1234','ua'); insert into t_v values ('dev1', r.device_secret);
  select * into r from jyoban_register_device('tokenA2xxxxxxxxxxxxxxxxx','90002','5678','ub'); insert into t_v values ('dev2', r.device_secret);
  select * into r from app_site_open_session('AAA-0001','A-01','2468','受付PC'); insert into t_v values ('sess', r.session_token);
  -- 依頼: 下番の訂正・上番の押し忘れ・差し戻し用・別現場の勤務員
  insert into t_v values ('c_off', worker_correction_submit((select v from t_v where k='dev1'), d - 2, 'offduty', '17:35', '残業の指示があったため')::text);
  insert into t_v values ('c_new', worker_correction_submit((select v from t_v where k='dev1'), d - 1, 'onduty', '08:10', '押し忘れたため')::text);
  insert into t_v values ('c_rej', worker_correction_submit((select v from t_v where k='dev1'), d - 3, 'onduty', '08:20', '押し忘れたため')::text);
  insert into t_v values ('c_b',   worker_correction_submit((select v from t_v where k='dev2'), d - 1, 'offduty', '17:00', '押し忘れたため')::text);
end $$;
-- 1 現場PC: 自現場の勤務員の依頼だけ見える
do $$ declare l jsonb; begin
  l := sitepc_corrections_list((select v from t_v where k='sess'));
  insert into t_r values (1,'現場PCは自現場の勤務員の依頼だけ見える（他現場は見えない）',
    jsonb_array_length(l) = 3 and not exists (select 1 from jsonb_array_elements(l) e where e->>'staff_no' = '90002'), l::text);
end $$;
-- 2 現場PCが確認 → 本社の確認待ち。確認者は現場PC。3 他現場の依頼は確認できない
do $$ declare l jsonb; n int := 0; begin
  perform sitepc_correction_lead((select v from t_v where k='sess'), (select v from t_v where k='c_off')::uuid, true, '残業指示を確認');
  begin perform sitepc_correction_lead((select v from t_v where k='sess'), (select v from t_v where k='c_b')::uuid, true, null); exception when others then if sqlerrm like '%この現場の依頼ではありません%' then n := n + 1; end if; end;
  l := worker_corrections_list((select v from t_v where k='dev1'));
  insert into t_r values (2,'現場PCが確認すると本社の確認待ちになり、確認者が残る',
    (select e->>'status' from jsonb_array_elements(l) e where e->>'id' = (select v from t_v where k='c_off')) = 'pending_hq'
    and (select e->>'lead_by' from jsonb_array_elements(l) e where e->>'id' = (select v from t_v where k='c_off')) like '現場PC（%', l::text);
  insert into t_r values (3,'現場PCは他現場の勤務員の依頼を確認できない', n = 1, n::text);
exception when others then insert into t_r values (2,'現場PCが確認すると本社の確認待ちになり、確認者が残る', false, sqlerrm); end $$;
-- 4 差し戻しは理由が必須。差し戻すと勤務員に理由が届く
do $$ declare n int := 0; l jsonb; begin
  begin perform sitepc_correction_lead((select v from t_v where k='sess'), (select v from t_v where k='c_rej')::uuid, false, '  '); exception when others then if sqlerrm like '%理由%' then n := n + 1; end if; end;
  perform sitepc_correction_lead((select v from t_v where k='sess'), (select v from t_v where k='c_rej')::uuid, false, '勤務表と合いません');
  l := worker_corrections_list((select v from t_v where k='dev1'));
  insert into t_r values (4,'差し戻しは理由が必須で、勤務員の画面に理由が届く',
    n = 1 and (select e->>'status' from jsonb_array_elements(l) e where e->>'id' = (select v from t_v where k='c_rej')) = 'rejected'
    and (select e->>'note' from jsonb_array_elements(l) e where e->>'id' = (select v from t_v where k='c_rej')) = '勤務表と合いません', n::text);
exception when others then insert into t_r values (4,'差し戻しは理由が必須で、勤務員の画面に理由が届く', false, sqlerrm); end $$;
reset role;

set role authenticated;
-- 5 支店（担当=A-02）: 担当現場の依頼だけ見えて確認でき、本社の承認はできない。担当外は見えない
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000003', false);
do $$ declare l jsonb; n int := 0; begin
  l := company_corrections_list('open');
  begin perform company_correction_decide((select v from t_v where k='c_off')::uuid, 'lead', true, null); exception when others then n := n + 1; end;
  perform company_correction_decide((select v from t_v where k='c_b')::uuid, 'lead', true, '確認しました');
  begin perform company_correction_decide((select v from t_v where k='c_b')::uuid, 'hq', true, null); exception when others then if sqlerrm like '%編集権限のある人（本社）だけ%' then n := n + 1; end if; end;
  insert into t_r values (5,'支店は担当現場の依頼だけ見えて確認でき、本社の承認と担当外はできない',
    jsonb_array_length(l) = 1 and (l->0->>'staff_no') = '90002' and n = 2, l::text || ' / ' || n);
exception when others then insert into t_r values (5,'支店は担当現場の依頼だけ見えて確認でき、本社の承認と担当外はできない', false, sqlerrm); end $$;
-- 6 教育センター・他社: 見えず、確認も承認もできない
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000004', false);
do $$ declare n int := 0; begin
  begin perform company_correction_decide((select v from t_v where k='c_off')::uuid, 'hq', true, null); exception when others then n := n + 1; end;
  insert into t_r values (6,'教育センターは依頼を見られず、承認もできない', jsonb_array_length(company_corrections_list('open')) = 0 and n = 1, n::text);
end $$;
select set_config('request.jwt.claim.sub', '22222222-0000-0000-0000-000000000001', false);
do $$ declare n int := 0; begin
  begin perform company_correction_decide((select v from t_v where k='c_off')::uuid, 'hq', true, null); exception when others then n := n + 1; end;
  insert into t_r values (7,'他社の管理者は依頼を見られず、承認もできない', jsonb_array_length(company_corrections_list('open')) = 0 and n = 1, n::text);
end $$;
-- 8 本社PC: 一覧は自社の全件。段階が違えばエラー。差し戻しは理由が必須
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);
do $$ declare l jsonb; n int := 0; begin
  l := company_corrections_list('open');
  begin perform company_correction_decide((select v from t_v where k='c_new')::uuid, 'hq', true, null); exception when others then if sqlerrm like '%本社の確認待ちではありません%' then n := n + 1; end if; end;
  insert into t_r values (8,'本社PCは自社の確認待ちを全件見られ、確認前の依頼は承認できない',
    jsonb_array_length(l) = 3 and n = 1 and (select (e->>'can_hq')::boolean from jsonb_array_elements(l) e where e->>'id' = (select v from t_v where k='c_off')), l::text);
end $$;
-- 9 本社の承認: 元の記録に取り消しが付き、新しい記録が足される
do $$ declare old_ok boolean; new_ok boolean; d date := (now() at time zone 'Asia/Tokyo')::date - 2; begin
  perform company_correction_decide((select v from t_v where k='c_off')::uuid, 'hq', true, '承認');
  old_ok := exists (select 1 from jyoban_reports where staff_no = '90001' and company_id = 'a0000000-0000-0000-0000-00000000000a' and work_date = d and type = 'offduty' and voided_at is not null and voided_by is not null);
  new_ok := exists (select 1 from jyoban_reports where staff_no = '90001' and company_id = 'a0000000-0000-0000-0000-00000000000a' and work_date = d and type = 'offduty' and voided_at is null
                      and to_char(received_at at time zone 'Asia/Tokyo','HH24:MI') = '17:35' and entered_by is not null);
  insert into t_r values (9,'本社が承認すると、元の記録に取り消しが付き、新しい記録が足される', old_ok and new_ok, old_ok::text || new_ok::text);
exception when others then insert into t_r values (9,'本社が承認すると、元の記録に取り消しが付き、新しい記録が足される', false, sqlerrm); end $$;
-- 10 押し忘れ（記録なし）: 本社PCが現場責任者の確認も行い、承認すると新しい記録が足される（勤務枠は現場の1つに決まる）
do $$ declare d date := (now() at time zone 'Asia/Tokyo')::date - 1; ok boolean; begin
  perform company_correction_decide((select v from t_v where k='c_new')::uuid, 'lead', true, null);
  perform company_correction_decide((select v from t_v where k='c_new')::uuid, 'hq', true, null);
  ok := exists (select 1 from jyoban_reports where staff_no = '90001' and company_id = 'a0000000-0000-0000-0000-00000000000a' and work_date = d and type = 'onduty' and voided_at is null
                  and to_char(received_at at time zone 'Asia/Tokyo','HH24:MI') = '08:10' and slot_id = 'c1000000-0000-0000-0000-000000000001');
  insert into t_r values (10,'押し忘れの依頼を承認すると、現場の勤務枠で新しい記録が足される', ok, '');
exception when others then insert into t_r values (10,'押し忘れの依頼を承認すると、現場の勤務枠で新しい記録が足される', false, sqlerrm); end $$;
-- 11 支店が確認した依頼を本社が承認
do $$ begin
  perform company_correction_decide((select v from t_v where k='c_b')::uuid, 'hq', true, null);
  insert into t_r values (11,'支店が確認した別現場の依頼を、本社が承認できる',
    exists (select 1 from jyoban_reports where staff_no = '90002' and type = 'offduty' and voided_at is null and slot_id = 'c2000000-0000-0000-0000-000000000002'), '');
exception when others then insert into t_r values (11,'支店が確認した別現場の依頼を、本社が承認できる', false, sqlerrm); end $$;
-- 12 処理済みは再処理できない。13 一覧の直近
do $$ declare n int := 0; l jsonb; begin
  begin perform company_correction_decide((select v from t_v where k='c_off')::uuid, 'hq', true, null); exception when others then n := n + 1; end;
  begin perform company_correction_decide((select v from t_v where k='c_rej')::uuid, 'lead', true, null); exception when others then n := n + 1; end;
  l := company_corrections_list('recent');
  insert into t_r values (12,'処理済みの依頼は再処理できない', n = 2, n::text);
  insert into t_r values (13,'直近の処理済みが一覧に出る（承認・差し戻し）', jsonb_array_length(l) = 4 and jsonb_array_length(company_corrections_list('open')) = 0, jsonb_array_length(l)::text);
end $$;
reset role;
set role anon;
do $$ begin
  perform company_correction_decide((select v from t_v where k='c_off')::uuid, 'lead', true, null);
  insert into t_r values (14,'anon は会社向けの確認・承認を呼べない', false, 'ok?');
exception when others then insert into t_r values (14,'anon は会社向けの確認・承認を呼べない', sqlstate = '42501', sqlerrm); end $$;
-- 15 勤務員のカレンダーに、訂正後の時刻が出る（実働は 8:00→17:35 = 575分）
do $$ declare j jsonb; d date := (now() at time zone 'Asia/Tokyo')::date - 2; e jsonb; begin
  j := worker_attendance_month((select v from t_v where k='dev1'), to_char(d, 'YYYY-MM'));
  select x into e from jsonb_array_elements(j->'days') x where x->>'date' = d::text;
  insert into t_r values (15,'承認後のカレンダーには訂正後の時刻と実働が出る', e->>'offduty' = '17:35' and (e->>'minutes')::int = 575 and not (e->>'fix')::boolean, e::text);
exception when others then insert into t_r values (15,'承認後のカレンダーには訂正後の時刻と実働が出る', false, sqlerrm); end $$;
reset role;

select n||'. '||case when ok then 'PASS' else 'FAIL' end||'  '||name||case when ok then '' else '  ['||left(coalesce(detail,''),240)||']' end from t_r order by n;
