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
grant insert, select on t_r to authenticated, anon;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);
do $$ declare id1 uuid; begin
  id1 := company_add_site('新宿 第3現場', 'n-03', '東京支店', '2468');
  insert into t_r values (1,'本社は、現場を追加できる（コードは大文字にそろう）', id1 is not null and exists (select 1 from company_list_jyoban_sites() where code = 'N-03' and name = '新宿 第3現場'), null);
end $$;
do $$ declare r record; ok boolean := false; begin
  reset role; select * into r from app_site_open_session('AAA-0001', 'N-03', '2468', 'test'); set role authenticated;
  select * into r from app_site_open_session('aaa-0001', 'n-03', '2468', 'test');
  insert into t_r values (2,'追加した現場のPINで、現場PCにログインできる', r.session_token is not null, null);
end $$;
do $$ declare ok boolean := false; msg text; begin
  begin perform company_add_site('別名', 'N-03', null, '1357'); exception when others then ok := true; msg := sqlerrm; end;
  insert into t_r values (3,'同じ現場コードは追加できない', ok and msg like '%すでに使われて%', msg);
end $$;
do $$ declare n int := 0; begin
  begin perform company_add_site('', 'X-01', null, '1234'); exception when others then n := n + 1; end;
  begin perform company_add_site('名', 'X', null, '1234'); exception when others then n := n + 1; end;
  begin perform company_add_site('名', 'X 1', null, '1234'); exception when others then n := n + 1; end;
  begin perform company_add_site('名', 'X-01', null, '12'); exception when others then n := n + 1; end;
  begin perform company_add_site('名', 'X-01', null, 'abcd'); exception when others then n := n + 1; end;
  insert into t_r values (4,'現場名なし・コード不正・PIN不正は追加できない', n = 5 and not exists (select 1 from company_list_jyoban_sites() where code = 'X-01'), n::text);
end $$;
-- 管制（現場の設定は閲覧のみ）
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000003', false);
do $$ declare ok boolean := false; begin
  begin perform company_add_site('管制の追加', 'M-01', null, '1234'); exception when others then ok := true; end;
  insert into t_r values (5,'管制は、現場を追加できない', ok, null);
end $$;
-- 本部
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000001', false);
do $$ begin
  insert into t_r values (6,'本部は、現場を追加できる', company_add_site('本部の追加', 'H-01', null, '9999') is not null, null);
end $$;
-- 他社には見えない・同じコードも別会社なら使える
select set_config('request.jwt.claim.sub', '22222222-0000-0000-0000-000000000001', false);
do $$ begin
  insert into t_r values (7,'他社には見えず、同じ現場コードを別会社は使える', not exists (select 1 from company_list_jyoban_sites() where code = 'N-03') and company_add_site('B社の現場', 'N-03', null, '1111') is not null, null);
end $$;
reset role;
set role anon;
do $$ declare ok boolean := false; begin
  begin perform company_add_site('x', 'Z-01', null, '1234'); exception when others then ok := true; end;
  insert into t_r values (8,'未ログイン（anon）は呼べない', ok, null);
end $$;
reset role;
select n||'. '||case when ok then 'PASS' else 'FAIL' end||'  '||name||case when ok then '' else '  ['||left(coalesce(detail,''),200)||']' end from t_r order by n;
