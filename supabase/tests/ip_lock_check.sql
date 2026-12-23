-- 0421_role_permissions の検証シナリオ。氏名はすべて架空。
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
create table t_r(n numeric, name text, ok boolean, detail text);
grant insert, select on t_r to anon, authenticated;
grant select on companies, app_profiles, sites to authenticated;
set role anon;
-- 1 初回ログイン: IPが記録され、ログインできる
select set_config('request.headers','{"x-forwarded-for":"203.0.113.10, 10.0.0.1"}', false);
do $$ declare r record; n int := 0; begin
  select * into r from app_site_open_session('AAA-0001','A-01','2468','受付PC');
  insert into t_r values (1,'初回ログインはできる', r.session_token is not null, null);
  create temp table s1 as select r.session_token t;
end $$;
reset role;
insert into t_r select 2,'初回のIP（先頭）が記録される', allowed_ips = array['203.0.113.10'] and recorded_at is not null, array_to_string(allowed_ips,',') from site_pc_ip_policy where site_id='a1000000-0000-0000-0000-000000000001';
set role anon;
-- 3 同じIPなら再ログインできる
do $$ declare r record; begin
  select * into r from app_site_open_session('AAA-0001','A-01','2468','受付PC');
  insert into t_r values (3,'同じIPからは再ログインできる', r.session_token is not null, null);
end $$;
-- 4 別のIPからは、PINが合っていてもログインできない
select set_config('request.headers','{"x-forwarded-for":"198.51.100.7"}', false);
do $$ declare r record; ok boolean := false; msg text; begin
  begin select * into r from app_site_open_session('AAA-0001','A-01','2468','別PC'); exception when others then ok := true; msg := sqlerrm; end;
  insert into t_r values (4,'別のIPからはログインできない', ok and msg like '%登録済みのPC%', msg);
end $$;
-- 5 別のIPでは、持ち出したセッションも使えない
do $$ declare ok boolean := false; begin
  begin perform sitepc_my_permissions((select t from s1)); exception when others then ok := sqlerrm like 'SESSION%'; end;
  insert into t_r values (5,'別のIPでは、ログイン済みのセッションも使えない', ok, null);
end $$;
-- 6 元のIPではセッションが使える
select set_config('request.headers','{"x-forwarded-for":"203.0.113.10"}', false);
do $$ declare ok boolean := false; begin
  begin perform sitepc_my_permissions((select t from s1)); ok := true; exception when others then ok := false; end;
  insert into t_r values (6,'登録したIPではセッションが使える', ok, null);
end $$;
-- 7 IPが取れないとき（接続元不明）は、登録済みの現場にはログインできない
select set_config('request.headers','', false);
do $$ declare ok boolean := false; begin
  begin perform * from app_site_open_session('AAA-0001','A-01','2468','不明'); exception when others then ok := true; end;
  insert into t_r values (7,'接続元IPが取れないときは、登録済みの現場にログインできない', ok, null);
end $$;
reset role;
-- 8 現場PCは設定を変えられない／他社・権限のない人も変えられない
set role anon;
do $$ declare ok boolean := false; begin
  begin perform company_set_site_ip_lock('a1000000-0000-0000-0000-000000000001', false, true); exception when others then ok := true; end;
  insert into t_r values (8,'匿名（現場PC）はIP制限の設定を変えられない', ok, null);
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-0000-0000-0000-000000000001', false);
do $$ declare ok boolean := false; begin
  begin perform * from company_get_site_ip_lock('a1000000-0000-0000-0000-000000000001'); exception when others then ok := true; end;
  insert into t_r values (9,'他社の管理者は、この現場のIP制限を見られない', ok, null);
end $$;
-- 10 管理者は状態を見られる
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000001', false);
do $$ declare r record; begin
  select * into r from company_get_site_ip_lock('a1000000-0000-0000-0000-000000000001');
  insert into t_r values (10,'管理者はIP制限の状態を見られる（登録済み）', r.ip_lock and r.registered and r.registered_ip = '203.0.113.10', null);
end $$;
-- 11 リセットすると登録が消え、セッションも失効する
do $$ declare r record; begin
  perform company_set_site_ip_lock('a1000000-0000-0000-0000-000000000001', true, true);
  select * into r from company_get_site_ip_lock('a1000000-0000-0000-0000-000000000001');
  insert into t_r values (11,'リセットで登録が消える', r.ip_lock and not r.registered, null);
end $$;
reset role;
insert into t_r select 12,'リセットで、その現場のセッションが失効する', count(*) = 0, count(*)::text from app_site_sessions where site_id='a1000000-0000-0000-0000-000000000001' and revoked_at is null;
-- 13 リセット後は、別のIPからの最初のログインが新しい登録になる
set role anon;
select set_config('request.headers','{"x-forwarded-for":"198.51.100.7"}', false);
do $$ declare r record; begin
  select * into r from app_site_open_session('AAA-0001','A-01','2468','新PC');
  insert into t_r values (13,'リセット後は、新しいPCでログインできる', r.session_token is not null, null);
end $$;
reset role;
insert into t_r select 13+0.5,'…そのIPが新しく登録される', allowed_ips = array['198.51.100.7'], array_to_string(allowed_ips,',') from site_pc_ip_policy where site_id='a1000000-0000-0000-0000-000000000001';
-- 14 制限を止めると、別のIPからもログインできる
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000001', false);
select company_set_site_ip_lock('a1000000-0000-0000-0000-000000000001', false, false);
reset role;
set role anon;
select set_config('request.headers','{"x-forwarded-for":"192.0.2.99"}', false);
do $$ declare r record; begin
  select * into r from app_site_open_session('AAA-0001','A-01','2468','別PC');
  insert into t_r values (14,'制限を止めた現場は、別のIPからもログインできる', r.session_token is not null, null);
end $$;
reset role;

select n||'. '||case when ok then 'PASS' else 'FAIL' end||'  '||name||case when ok then '' else '  ['||left(coalesce(detail,''),240)||']' end from t_r order by n;
