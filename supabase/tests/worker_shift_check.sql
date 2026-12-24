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
create table t_r(n int, name text, ok boolean, detail text);
create table t_v(k text, v text);
grant insert, select, update on t_r to authenticated, anon;
grant insert, select on t_v to authenticated, anon;
set role anon;
do $$ declare r record; begin
  select * into r from jyoban_register_device('tokenA1xxxxxxxxxxxxxxxxx','90001','1234','ua'); insert into t_v values ('dev1', r.device_secret);
  select * into r from jyoban_register_device('tokenB1xxxxxxxxxxxxxxxxx','90001','1111','uc'); insert into t_v values ('devB', r.device_secret);
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);   -- 本社（E）
do $$ begin
  perform company_shift_save('a1000000-0000-0000-0000-000000000001', '2026-09', '{"90001":["日A","","休"],"90003":["夜A","夜A"]}'::jsonb);
  insert into t_r values (1,'保存しただけの勤務表は、公開されていない', (company_shift_load('a1000000-0000-0000-0000-000000000001', '2026-09')->>'published')::boolean = false, null);
end $$;
reset role;
set role anon;
do $$ declare j jsonb; begin
  j := worker_shift_month((select v from t_v where k='dev1'), '2026-09');
  insert into t_r values (2,'公開前は、勤務員に予定が見えない（区分は12件）', j->'days' = '{}'::jsonb and jsonb_array_length(j->'patterns') = 12 and j->'hope' = 'null'::jsonb, j::text);
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);
do $$ begin
  perform company_shift_set_published('a1000000-0000-0000-0000-000000000001', '2026-09', true);
  insert into t_r values (3,'公開できる（読み出しに published=true）', (company_shift_load('a1000000-0000-0000-0000-000000000001', '2026-09')->>'published')::boolean, null);
end $$;
reset role;
set role anon;
do $$ declare j jsonb; begin
  j := worker_shift_month((select v from t_v where k='dev1'), '2026-09');
  insert into t_r values (4,'公開後は、本人の予定だけが見える（90001: 1日=日A・3日=休。90003の夜Aは見えない）',
    j->'days'->'1'->>'key' = '日A' and j->'days'->'3'->>'key' = '休' and not (j->'days' ? '2') and j->'days'->'1'->>'site' = 'A社 現場1' and (select count(*) from jsonb_object_keys(j->'days')) = 2, j::text);
end $$;
do $$ declare j jsonb; begin
  j := worker_shift_month((select v from t_v where k='devB'), '2026-09');
  insert into t_r values (5,'他社の勤務員には、自社の予定が見えない', j->'days' = '{}'::jsonb, j::text);
end $$;
reset role;
-- 希望の提出と、読み戻し
set role anon;
do $$ declare j jsonb; begin
  perform worker_submit_hope((select v from t_v where k='dev1'), '2026-10', '{"3":"休","4":"夜"}'::jsonb, '通院', null);
  j := worker_shift_month((select v from t_v where k='dev1'), '2026-10');
  insert into t_r values (6,'出した希望が、そのまま読み戻せる（休・夜・備考）', j->'hope'->'days'->>'3' = '休' and j->'hope'->'days'->>'4' = '夜' and j->'hope'->>'note' = '通院', j::text);
  j := worker_shift_month((select v from t_v where k='devB'), '2026-10');
  insert into t_r values (7,'他の人の希望は返さない', j->'hope' = 'null'::jsonb, j::text);
end $$;
do $$ declare ok boolean := false; begin
  begin perform worker_shift_month('x', '2026-09'); exception when others then ok := true; end;
  begin perform worker_shift_month((select v from t_v where k='dev1'), '2026-13'); exception when others then ok := ok and true; end;
  insert into t_r values (8,'本人登録のない端末は拒否される', ok, null);
end $$;
reset role;
-- 公開を戻す・権限
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);
do $$ declare ok boolean := false; begin
  perform company_shift_set_published('a1000000-0000-0000-0000-000000000001', '2026-09', false);
  begin perform company_shift_set_published('a1000000-0000-0000-0000-000000000001', '2027-01', true); exception when others then ok := true; end;
  insert into t_r values (9,'公開を取り下げられる。保存していない月は公開できない', not (company_shift_load('a1000000-0000-0000-0000-000000000001', '2026-09')->>'published')::boolean and ok, null);
end $$;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000004', false);
do $$ declare ok boolean := false; begin
  begin perform company_shift_set_published('a1000000-0000-0000-0000-000000000001', '2026-09', true); exception when others then ok := true; end;
  insert into t_r values (10,'教育部は、公開できない', ok, null);
end $$;
select set_config('request.jwt.claim.sub', '22222222-0000-0000-0000-000000000001', false);
do $$ declare ok boolean := false; begin
  begin perform company_shift_set_published('a1000000-0000-0000-0000-000000000001', '2026-09', true); exception when others then ok := true; end;
  insert into t_r values (11,'他社の本部は、自社の現場を公開できない', ok, null);
end $$;
reset role;
set role anon;
do $$ declare ok boolean := false; begin
  begin perform company_shift_set_published('a1000000-0000-0000-0000-000000000001', '2026-09', true); exception when others then ok := true; end;
  insert into t_r values (12,'未ログイン（anon）は、公開の関数を使えない', ok, null);
end $$;
reset role;
select n||'. '||case when ok then 'PASS' else 'FAIL' end||'  '||name||case when ok then '' else '  ['||left(coalesce(detail,''),240)||']' end from t_r order by n;
