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
grant insert, select on t_r to authenticated, anon;
grant insert, select on t_v to authenticated, anon;
set role anon;
do $$ declare r record; begin
  select * into r from jyoban_register_device('tokenA1xxxxxxxxxxxxxxxxx','90001','1234','ua'); insert into t_v values ('dev1', r.device_secret);
  select * into r from jyoban_register_device('tokenA1xxxxxxxxxxxxxxxxx','90002','5678','ub'); insert into t_v values ('dev2', r.device_secret);
  select * into r from jyoban_register_device('tokenB1xxxxxxxxxxxxxxxxx','90001','1111','uc'); insert into t_v values ('devB', r.device_secret);
end $$;
reset role;
-- 台帳（本社が付与する形に近い直接の挿入）: 90001 は 30 + 10(期限切れ) + 20(取り消し済み) ／ 90002 は 5
insert into point_ledger(id, company_id, staff_id, points, kind, reason, expires_at, created_at) values
 ('d1000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-00000000000a','5a000000-0000-0000-0000-000000000001', 30,'grant','他現場への応援', now() + interval '11 months', now() - interval '3 days'),
 ('d1000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-00000000000a','5a000000-0000-0000-0000-000000000001', 10,'grant','期限切れの付与', now() - interval '1 day', now() - interval '13 months'),
 ('d1000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-00000000000a','5a000000-0000-0000-0000-000000000001', 20,'grant','取り消される付与', now() + interval '10 months', now() - interval '2 days'),
 ('d1000000-0000-0000-0000-000000000005','a0000000-0000-0000-0000-00000000000a','5a000000-0000-0000-0000-000000000002',  5,'grant','丁寧な対応', now() + interval '12 months', now() - interval '1 day');
insert into point_ledger(company_id, staff_id, points, kind, reason, cancels, expires_at) values
 ('a0000000-0000-0000-0000-00000000000a','5a000000-0000-0000-0000-000000000001', -20,'cancel','取り消し：取り消される付与','d1000000-0000-0000-0000-000000000003', now() + interval '10 months');
set role anon;
do $$ declare j jsonb; begin
  j := worker_points_summary((select v from t_v where k='dev1'));
  insert into t_r values (1,'本人の残高は、期限内の付与から取り消しを引いたもの（30）', (j->>'balance')::int = 30, j::text);
  insert into t_r values (2,'履歴は新しい順で、期限切れ・取り消しも載る（4件）', jsonb_array_length(j->'entries') = 4 and (j->'entries'->0->>'points')::int in (-20, 20), j->'entries'->>0);
  insert into t_r values (3,'いちばん近い期限は、取り消されていない付与のもの', j->>'next_expiry' is not null and (j->>'next_expiry')::timestamptz < now() + interval '11 months 5 days' and (j->>'next_expiry')::timestamptz > now() + interval '10 months 20 days', j->>'next_expiry');
end $$;
do $$ declare j jsonb; begin
  j := worker_points_summary((select v from t_v where k='dev2'));
  insert into t_r values (4,'ほかの勤務員には、自分の分（5）だけが見える', (j->>'balance')::int = 5 and jsonb_array_length(j->'entries') = 1, j::text);
  j := worker_points_summary((select v from t_v where k='devB'));
  insert into t_r values (5,'他社の同じスタッフNoには、自社の記録は見えない（0・履歴なし）', (j->>'balance')::int = 0 and jsonb_array_length(j->'entries') = 0, j::text);
end $$;
do $$ declare ok boolean := false; begin
  begin perform worker_points_summary('x'); exception when others then ok := true; end;
  begin perform worker_points_summary(repeat('a', 48)); exception when others then ok := ok and true; end;
  insert into t_r values (6,'本人登録のない端末は拒否される', ok, null);
end $$;
do $$ declare ok boolean := false; begin
  begin perform count(*) from point_ledger; exception when others then ok := true; end;
  insert into t_r values (7,'台帳の表は、直接は読めない', ok, null);
end $$;
reset role;
-- 取り消しの修正: 期限切れの付与を取り消しても、残高から二重に引かれない
insert into point_ledger(id, company_id, staff_id, points, kind, reason, expires_at, created_at) values
 ('d1000000-0000-0000-0000-000000000006','a0000000-0000-0000-0000-00000000000a','5a000000-0000-0000-0000-000000000001', 7,'grant','期限切れ（取り消し予定）', now() - interval '2 days', now() - interval '14 months');
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);
set role authenticated;
do $$ declare j jsonb; begin
  perform company_points_cancel('d1000000-0000-0000-0000-000000000006');
  reset role;
  insert into t_r values (8,'取り消しの行は、元の付与と同じ期限を持つ', (select expires_at from point_ledger where cancels = 'd1000000-0000-0000-0000-000000000006') = (select expires_at from point_ledger where id = 'd1000000-0000-0000-0000-000000000006'), null);
  set role anon;
  j := worker_points_summary((select v from t_v where k='dev1'));
  insert into t_r values (9,'期限切れの付与を取り消しても、残高は変わらない（30のまま）', (j->>'balance')::int = 30, j->>'balance');
end $$;
reset role;
select n||'. '||case when ok then 'PASS' else 'FAIL' end||'  '||name||case when ok then '' else '  ['||left(coalesce(detail,''),200)||']' end from t_r order by n;
