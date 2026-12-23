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
insert into role_permission_overrides(company_id, feature, role, level) values ('a0000000-0000-0000-0000-00000000000a','staff_info','site_operator','V');
create table t_r(n int, name text, ok boolean, detail text);
grant insert, select on t_r to anon, authenticated;

-- 1 初期値は PcRoles の表どおり（13機能×7ロール）
do $$ declare exp text[] := array[
 'duty_punch:MSSNNNN','board:NSSVEEN','shift:MVSEEVN','requests:MNSEVEN','directive:NNSNEVN','site_settings:NNSEVEN','staff_info:MNVEVVV',
 'points_grant:NNNEEVN','points_budget:NNNEVEN','edu_take:MNMMMMM','edu_manage:NNNVNVE','edu_records:MNSVNVE','roles:NNNVNEN'];
 e text; f text; s text; got text; bad text := ''; n int := 0;
begin
  foreach e in array exp loop
    f := split_part(e, ':', 1); s := split_part(e, ':', 2);
    select string_agg(d.level, '' order by r.sort) into got from role_permission_defaults d join perm_roles r on r.role = d.role where d.feature = f;
    n := n + 1;
    if got is distinct from s then bad := bad || f || '=' || coalesce(got,'?') || ' '; end if;
  end loop;
  insert into t_r values (1,'初期値は PcRoles の表どおり', bad = '' and n = 13 and (select count(*) from perm_roles) = 7, bad);
end $$;

-- 2 自分の権限（本部/管制/教育部）が表の値になる
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000001', false);
do $$ declare j jsonb; begin
  j := company_my_permissions();
  insert into t_r values (2,'本部の権限は表どおり（権限ロール設定=編集、訂正・休暇・上下番ボード=編集（0425））', j->>'role' = 'company_admin' and j->'features'->>'roles' = 'E' and j->'features'->>'requests' = 'E' and j->'features'->>'board' = 'E', j::text);
end $$;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000003', false);
do $$ declare j jsonb; begin
  j := company_my_permissions();
  insert into t_r values (3,'管制は上下番ボード=編集、訂正・休暇=閲覧', j->'features'->>'board' = 'E' and j->'features'->>'requests' = 'V', j::text);
end $$;

-- 4 表の閲覧
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000001', false);
do $$ declare n int := 0; begin
  perform company_role_matrix(); n := n + 1;
  insert into t_r values (4,'本部は権限ロール設定の表を見られる', n = 1 and (company_role_matrix()->>'can_edit')::boolean, '');
end $$;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);
do $$ declare m jsonb; begin
  m := company_role_matrix();
  insert into t_r values (5,'本社は表を見られるが編集はできない（閲覧）', not (m->>'can_edit')::boolean and jsonb_array_length(m->'roles') = 7 and jsonb_array_length(m->'features') = 13, '');
end $$;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000003', false);
do $$ declare n int := 0; begin
  begin perform company_role_matrix(); exception when others then n := n + 1; end;
  begin perform company_set_role_permissions('[{"role":"site_operator","feature":"board","level":"E"}]'); exception when others then n := n + 1; end;
  begin perform company_reset_role_permissions(); exception when others then n := n + 1; end;
  insert into t_r values (6,'管制は表の閲覧・変更・初期値に戻すができない', n = 3, n::text);
end $$;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);
do $$ declare n int := 0; begin
  begin perform company_set_role_permissions('[{"role":"site_operator","feature":"board","level":"E"}]'); exception when others then n := n + 1; end;
  insert into t_r values (7,'本社（閲覧）は変更できない', n = 1, n::text);
end $$;

-- 8 本部の変更: 上書きが効き、履歴が残り、初期値と同じ値に戻すと上書きが消える
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000001', false);
do $$ declare c int; m jsonb; begin
  c := company_set_role_permissions('[{"role":"company_manager","feature":"requests","level":"S"},{"role":"site_operator","feature":"staff_info","level":"V"}]');
  m := company_role_matrix();
  insert into t_r values (8,'本部は変更でき、現在値と履歴に反映される',
    c = 1 and m->'current'->'requests'->>'company_manager' = 'S' and m->'defaults'->'requests'->>'company_manager' = 'V'
    and jsonb_array_length(m->'history') = 1, m->'history'::text);
end $$;
do $$ declare m jsonb; begin
  perform set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000003', false);
  m := company_my_permissions();
  insert into t_r values (9,'上書きは管制の画面用の権限に即反映される', m->'features'->>'requests' = 'S', m::text);
end $$;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000001', false);
do $$ declare c int; begin
  c := company_set_role_permissions('[{"role":"company_manager","feature":"requests","level":"V"}]');
  insert into t_r values (10,'初期値と同じ値に戻すと上書きが消える',
    c = 1 and (company_role_matrix()->'current'->'requests'->>'company_manager') = 'V', '');
end $$;

-- 11 ガードレール
do $$ declare n int := 0; begin
  begin perform company_set_role_permissions('[{"role":"company_admin","feature":"roles","level":"N"}]'); exception when others then n := n + 1; end;
  begin perform company_set_role_permissions('[{"role":"nobody","feature":"roles","level":"E"}]'); exception when others then n := n + 1; end;
  begin perform company_set_role_permissions('[{"role":"worker","feature":"nothing","level":"E"}]'); exception when others then n := n + 1; end;
  begin perform company_set_role_permissions('[{"role":"worker","feature":"board","level":"X"}]'); exception when others then n := n + 1; end;
  begin perform company_set_role_permissions('[]'); exception when others then n := n + 1; end;
  insert into t_r values (11,'本部の権限ロール設定の編集は固定・不正な入力は拒否', n = 5, n::text);
end $$;

-- 12 現場PC: 既定ではスタッフ情報が見られず、本部が閲覧に上書きすると見られる
reset role; set role anon;
do $$ declare r record; s text; n int := 0; v jsonb; begin
  -- 現場PCのセッションを作る
  select * into r from app_site_open_session('AAA-0001','A-01','2468','受付PC');
  s := r.session_token;
  v := sitepc_my_permissions(s);
  insert into t_r values (12,'現場PCの権限（上書き後）: スタッフ情報=閲覧／訂正・休暇=使えない',
    v->'features'->>'staff_info' = 'V' and v->'features'->>'requests' = 'N' and v->'features'->>'board' = 'S', v::text);
  perform sitepc_staff_profile(s, '90001'); n := n + 1;
  insert into t_r values (13,'閲覧に上書きした会社の現場PCは自現場の勤務員の情報を見られる', n = 1, '');
exception when others then insert into t_r values (12,'現場PCの権限', false, sqlerrm); end $$;
reset role; set role authenticated;

-- 14 他社の本部の変更は自社に影響しない
select set_config('request.jwt.claim.sub', '22222222-0000-0000-0000-000000000001', false);
do $$ declare c int; begin
  c := company_set_role_permissions('[{"role":"site_operator","feature":"board","level":"N"}]');
  insert into t_r values (14,'他社の変更は自社の権限に影響しない（会社ごとに別）',
    c = 1 and (company_role_matrix()->'current'->'board'->>'site_operator') = 'N', '');
end $$;

-- 15 初期値に戻す
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000001', false);
do $$ declare c int; begin
  insert into t_r values (19,'A社の上書きは他社の変更の影響を受けない', (company_role_matrix()->'current'->'board'->>'site_operator') = 'S', '');
  c := company_reset_role_permissions();
  insert into t_r values (15,'初期値に戻すと上書きが全て消え、他社は残る',
    c = 1 and (company_role_matrix()->'current'->'staff_info'->>'site_operator') = 'N', c::text);
end $$;
reset role;
do $$ begin
  insert into t_r values (18,'他社の上書きは残る', exists (select 1 from role_permission_overrides where company_id = 'b0000000-0000-0000-0000-00000000000b')
    and not exists (select 1 from role_permission_overrides where company_id = 'a0000000-0000-0000-0000-00000000000a'), '');
end $$;
set role authenticated;

-- 16 anon と一般の勤務員は呼べない
reset role; set role anon;
do $$ declare n int := 0; begin
  begin perform company_role_matrix(); exception when others then n := n + 1; end;
  begin perform company_set_role_permissions('[{"role":"worker","feature":"board","level":"E"}]'); exception when others then n := n + 1; end;
  begin perform company_my_permissions(); exception when others then n := n + 1; end;
  insert into t_r values (16,'anon は権限ロール設定の関数を呼べない', n = 3, n::text);
end $$;
-- 17 表は直接読めない
do $$ declare n int := 0; begin
  begin perform 1 from role_permission_overrides; exception when others then n := n + 1; end;
  begin perform 1 from role_permission_audit; exception when others then n := n + 1; end;
  insert into t_r values (17,'権限の表と履歴は直接読めない', n = 2, n::text);
end $$;
reset role;

select n||'. '||case when ok then 'PASS' else 'FAIL' end||'  '||name||case when ok then '' else '  ['||left(coalesce(detail,''),240)||']' end from t_r order by n;
