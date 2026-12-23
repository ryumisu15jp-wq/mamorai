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
-- 本社: 予算50で、理由のプリセットを登録
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);
do $$ declare j jsonb; begin
  perform company_points_set_settings(50, 12, '[{"label":"丁寧な対応","points":10},{"label":"人手不足の応援","points":30}]'::jsonb);
  j := company_points_settings();
  insert into t_r values (1,'本社は、予算・期限・理由を設定できる', (j->>'monthly_budget')::int = 50 and jsonb_array_length(j->'reasons') = 2 and (j->>'can_grant')::boolean, j::text);
end $$;
do $$ declare id1 uuid; begin
  id1 := company_points_grant('5a000000-0000-0000-0000-000000000001', 30, '人手不足の応援');
  insert into t_r values (2,'本社は、勤務員にポイントを付与できる', id1 is not null and (select balance from company_points_overview() where staff_no = '90001') = 30, null);
end $$;
do $$ declare ok boolean := false; msg text; begin
  begin perform company_points_grant('5a000000-0000-0000-0000-000000000001', 30, '人手不足の応援'); exception when others then ok := true; msg := sqlerrm; end;
  insert into t_r values (3,'今月の予算（50）を超える付与はできない', ok and msg like '%予算%', msg);
end $$;
do $$ declare ok boolean := false; begin
  begin perform company_points_grant('5a000000-0000-0000-0000-000000000001', 0, 'x'); exception when others then ok := true; end;
  begin perform company_points_grant('5a000000-0000-0000-0000-000000000001', 5, ' '); exception when others then ok := ok and true; end;
  insert into t_r values (4,'0ポイントと、理由なしの付与はできない', ok, null);
end $$;
do $$ declare id1 uuid; ok boolean := false; begin
  select id into id1 from company_points_ledger('5a000000-0000-0000-0000-000000000001') where kind = 'grant' limit 1;
  perform company_points_cancel(id1);
  begin perform company_points_cancel(id1); exception when others then ok := true; end;
  insert into t_r values (5,'付与を取り消すと残高が戻り、二重には取り消せない', ok and (select balance from company_points_overview() where staff_no = '90001') = 0
    and (select cancelled from company_points_ledger('5a000000-0000-0000-0000-000000000001') where kind = 'grant' limit 1), null);
end $$;
do $$ begin
  insert into t_r values (6,'履歴は、付与と取り消しの両方が残る', (select count(*) from company_points_ledger('5a000000-0000-0000-0000-000000000001')) = 2, null);
end $$;
-- 管制（現場2のみ担当）
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000003', false);
do $$ declare ok boolean := false; begin
  begin perform company_points_grant('5a000000-0000-0000-0000-000000000001', 10, '丁寧な対応'); exception when others then ok := true; end;
  perform company_points_grant('5a000000-0000-0000-0000-000000000002', 10, '丁寧な対応');
  insert into t_r values (7,'管制は、担当現場の勤務員にだけ付与できる', ok and not exists (select 1 from company_points_overview() where staff_no = '90001') and exists (select 1 from company_points_overview() where staff_no = '90002'), null);
end $$;
do $$ declare ok boolean := false; begin
  begin perform company_points_set_settings(999, 12, null); exception when others then ok := true; end;
  insert into t_r values (8,'管制は、予算・理由を変えられない（閲覧のみ）', ok, null);
end $$;
-- 教育部: 使えない
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000004', false);
do $$ declare ok boolean := false; begin
  begin perform company_points_settings(); exception when others then ok := true; end;
  insert into t_r values (9,'教育部は、ポイントを見られない', ok and not exists (select 1 from company_points_overview()), null);
end $$;
-- 本部は編集できる（0426）
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000001', false);
do $$ declare ok boolean := true; begin
  begin perform company_points_set_settings(null, 6, null); exception when others then ok := false; end;
  insert into t_r values (10,'本部は、予算を空（上限なし）にして期限も変えられる', ok and (company_points_settings()->>'monthly_budget') is null and (company_points_settings()->>'expiry_months')::int = 6, null);
end $$;
-- 他社
select set_config('request.jwt.claim.sub', '22222222-0000-0000-0000-000000000001', false);
do $$ declare ok boolean := false; begin
  begin perform company_points_grant('5a000000-0000-0000-0000-000000000001', 10, 'x'); exception when others then ok := true; end;
  insert into t_r values (11,'他社の本部は、勤務員への付与も、履歴の閲覧もできない', ok and not exists (select 1 from company_points_ledger()) and not exists (select 1 from company_points_overview() where staff_no = '90001' and name like '試験%'), null);
end $$;
-- 直接のアクセス不可
reset role;
set role anon;
do $$ declare ok boolean := false; begin
  begin perform company_points_overview(); exception when others then ok := true; end;
  insert into t_r values (12,'未ログイン（anon）は、ポイント関数を呼べない', ok, null);
end $$;
reset role;
select n||'. '||case when ok then 'PASS' else 'FAIL' end||'  '||name||case when ok then '' else '  ['||left(coalesce(detail,''),200)||']' end from t_r order by n;
