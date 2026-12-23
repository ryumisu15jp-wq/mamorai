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
insert into auth.users values
 ('33333333-0000-0000-0000-000000000001','new-hq@a.example'),
 ('33333333-0000-0000-0000-000000000002','new-ctrl@a.example'),
 ('33333333-0000-0000-0000-000000000003','new-admin@a.example'),
 ('33333333-0000-0000-0000-000000000004','new-edu@a.example');
create table t_r(n int, name text, ok boolean, detail text);
grant insert, select on t_r to authenticated;
grant select on companies, app_profiles, sites to authenticated;
set role authenticated;
-- 本社（hq_operator）
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);
do $$ declare u uuid; n int; begin
  u := company_add_member('new-ctrl@a.example', 'company_manager', array['a2000000-0000-0000-0000-000000000002'::uuid]);
  insert into t_r values (1,'本社は、管制のアカウントを追加できる（担当現場つき）', u is not null and (select count(*) from app_profile_sites where user_id = u) = 1, null);
  select count(*) into n from company_list_members();
  insert into t_r values (2,'本社は、自社のメンバー一覧を見られる', n >= 5, n::text);
end $$;
do $$ declare ok boolean := false; msg text; begin
  begin perform company_add_member('new-admin@a.example', 'company_admin'); exception when others then ok := true; msg := sqlerrm; end;
  insert into t_r values (3,'本社は、本部のアカウントを追加できない', ok and msg like '%本部だけ%', msg);
end $$;
do $$ declare ok boolean := false; begin
  begin perform company_set_member_role('11111111-0000-0000-0000-000000000003', 'company_admin'); exception when others then ok := true; end;
  insert into t_r values (4,'本社は、ほかの人を本部に引き上げられない', ok, null);
end $$;
do $$ declare ok boolean := false; begin
  begin perform company_set_member_role('11111111-0000-0000-0000-000000000001', 'hq_operator'); exception when others then ok := true; end;
  insert into t_r values (5,'本社は、本部のロールを変えられない', ok, null);
end $$;
do $$ declare ok boolean := false; begin
  begin perform company_remove_member('11111111-0000-0000-0000-000000000001'); exception when others then ok := true; end;
  insert into t_r values (6,'本社は、本部のアカウントを外せない', ok, null);
end $$;
do $$ declare ok boolean := false; begin
  begin perform company_set_member_role('11111111-0000-0000-0000-000000000002', 'education_center'); exception when others then ok := true; end;
  insert into t_r values (7,'本社は、自分のロールを変えられない', ok, null);
end $$;
do $$ begin
  perform company_set_member_role((select user_id from app_profiles where role='company_manager' and user_id='33333333-0000-0000-0000-000000000002'), 'education_center');
  perform company_remove_member('33333333-0000-0000-0000-000000000002');
  insert into t_r values (8,'本社は、管制などのロールを変え、外せる', (select count(*) from app_profiles where user_id='33333333-0000-0000-0000-000000000002') = 0, null);
end $$;
-- 管制（company_manager）は不可
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000003', false);
do $$ declare ok boolean := false; begin
  begin perform company_add_member('new-edu@a.example', 'education_center'); exception when others then ok := true; end;
  insert into t_r values (9,'管制は、アカウントを追加できない', ok, null);
end $$;
do $$ declare ok boolean := false; begin
  begin perform * from company_list_members(); exception when others then ok := true; end;
  insert into t_r values (10,'管制は、メンバー一覧を見られない', ok, null);
end $$;
-- 本部（company_admin）
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000001', false);
do $$ declare u uuid; begin
  u := company_add_member('new-admin@a.example', 'company_admin');
  insert into t_r values (11,'本部は、本部のアカウントも追加できる', u is not null, null);
  perform company_add_member('new-hq@a.example', 'hq_operator');
  perform company_remove_member(u);
  insert into t_r values (12,'本部は、アカウントを外せる', (select count(*) from app_profiles where user_id=u) = 0, null);
end $$;
-- 他社の本部は、自社のアカウントを追加できない（他社のメンバーにできない）
select set_config('request.jwt.claim.sub', '22222222-0000-0000-0000-000000000001', false);
do $$ declare ok boolean := false; begin
  begin perform company_add_member('new-hq@a.example', 'hq_operator'); exception when others then ok := true; end;
  insert into t_r values (13,'他社のアカウントは、自社のメンバーにできない', ok, null);
end $$;
reset role;
select n||'. '||case when ok then 'PASS' else 'FAIL' end||'  '||name||case when ok then '' else '  ['||left(coalesce(detail,''),240)||']' end from t_r order by n;
