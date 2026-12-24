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
insert into shift_hopes(company_id, site_id, staff_no, ym, hopes) values
 ('a0000000-0000-0000-0000-00000000000a','a1000000-0000-0000-0000-000000000001','90001','2026-09','{"3":"休","4":"夜"}'::jsonb);
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);   -- 本社（E）
do $$ declare j jsonb; begin
  j := company_shift_load('a1000000-0000-0000-0000-000000000001', '2026-09');
  insert into t_r values (1,'本社は、現場×月の区分（既定12件）・名簿（この現場の2名）・希望（1件）を読める',
    (j->>'can_edit')::boolean and jsonb_array_length(j->'patterns') = 12 and jsonb_array_length(j->'staff') = 2 and jsonb_array_length(j->'hopes') = 1 and j->'grid' = '{}'::jsonb, left(j::text, 200));
end $$;
do $$ declare j jsonb; begin
  perform company_shift_save('a1000000-0000-0000-0000-000000000001', '2026-09',
    '{"90001":["日A","日A","休","夜A"],"90003":["責"],"99999":["日A"]}'::jsonb);
  j := company_shift_load('a1000000-0000-0000-0000-000000000001', '2026-09');
  insert into t_r values (2,'保存すると、月の日数（30）に整えられ、名簿にない人（99999）は保存されない',
    jsonb_array_length(j->'grid'->'90001') = 30 and j->'grid'->'90001'->>3 = '夜A' and j->'grid'->'90001'->>10 = '' and not (j->'grid' ? '99999') and j->'grid'->'90003'->>0 = '責', j->'grid'::text);
  perform company_shift_save('a1000000-0000-0000-0000-000000000001', '2026-09', '{"90001":["夜B"]}'::jsonb);
  j := company_shift_load('a1000000-0000-0000-0000-000000000001', '2026-09');
  insert into t_r values (3,'同じ現場×月は上書きされる（1行のまま）', j->'grid'->'90001'->>0 = '夜B' and not (j->'grid' ? '90003'), null);
end $$;
do $$ declare n int := 0; begin
  begin perform company_shift_save('a1000000-0000-0000-0000-000000000001', '2026-09', '{"90001":["あ"]}'::jsonb); exception when others then n := n + 1; end;
  begin perform company_shift_save('a1000000-0000-0000-0000-000000000001', '2026-13', '{}'::jsonb); exception when others then n := n + 1; end;
  begin perform company_shift_save('a1000000-0000-0000-0000-000000000001', '2026-09', ('{"90001":' || (select jsonb_agg('日A') from generate_series(1,31)) || '}')::jsonb); exception when others then n := n + 1; end;
  begin perform company_shift_save('a1000000-0000-0000-0000-000000000001', '2026-09', '[]'::jsonb); exception when others then n := n + 1; end;
  insert into t_r values (4,'未登録の区分・不正な月・31日分・配列は保存できない', n = 4, n::text);
end $$;
-- 区分の設定
do $$ declare j jsonb; n int := 0; begin
  perform company_shift_set_patterns('[{"key":"早","label":"早番","start":"06:00","end":"15:00","break_min":60,"working":true},{"key":"休","label":"休み","start":"","end":"","break_min":0,"working":false}]'::jsonb);
  j := company_shift_load('a1000000-0000-0000-0000-000000000001', '2026-09');
  insert into t_r values (5,'区分を会社で決め直せる（2件）', jsonb_array_length(j->'patterns') = 2 and j->'patterns'->0->>'key' = '早', j->'patterns'::text);
  begin perform company_shift_set_patterns('[{"key":"早","label":"a","start":"06:00","end":"15:00"},{"key":"早","label":"b","start":"06:00","end":"15:00"}]'::jsonb); exception when others then n := n + 1; end;
  begin perform company_shift_set_patterns('[{"key":"早","label":"a","start":"6時","end":"15:00","working":true}]'::jsonb); exception when others then n := n + 1; end;
  begin perform company_shift_set_patterns('[]'::jsonb); exception when others then n := n + 1; end;
  insert into t_r values (6,'記号の重複・時刻の書式違い・空の区分は設定できない', n = 3, n::text);
  perform company_shift_set_patterns('[{"key":"日B","label":"日勤B","start":"09:00","end":"18:00","break_min":60,"working":true},{"key":"休","label":"公休","start":"","end":"","break_min":0,"working":false}]'::jsonb);
end $$;
-- 管制（担当現場の割当なし）は見られない。本部（編集に変更済み）も保存可、教育部は不可
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000003', false);
do $$ declare ok boolean := false; begin
  begin perform company_shift_load('a1000000-0000-0000-0000-000000000001', '2026-09'); exception when others then ok := true; end;
  insert into t_r values (12,'担当現場の割当がない管制は、勤務表を見られない', ok, null);
end $$;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000001', false);
do $$ begin
  perform company_shift_save('a1000000-0000-0000-0000-000000000001', '2026-10', '{"90003":["日B"]}'::jsonb);
  insert into t_r values (7,'本部は、勤務表を保存できる（0430で編集権限）', (company_shift_load('a1000000-0000-0000-0000-000000000001', '2026-10')->'grid'->'90003'->>0) = '日B', null);
end $$;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000004', false);
do $$ declare ok boolean := false; ok2 boolean := false; begin
  begin perform company_shift_load('a1000000-0000-0000-0000-000000000001', '2026-09'); exception when others then ok := true; end;
  begin perform company_shift_save('a1000000-0000-0000-0000-000000000001', '2026-09', '{}'::jsonb); exception when others then ok2 := true; end;
  insert into t_r values (8,'教育部は、勤務表を見られない・保存できない', ok and ok2, null);
end $$;
-- 他社
select set_config('request.jwt.claim.sub', '22222222-0000-0000-0000-000000000001', false);
do $$ declare ok boolean := false; ok2 boolean := false; begin
  begin perform company_shift_load('a1000000-0000-0000-0000-000000000001', '2026-09'); exception when others then ok := true; end;
  begin perform company_shift_save('a1000000-0000-0000-0000-000000000001', '2026-09', '{"90001":["責"]}'::jsonb); exception when others then ok2 := true; end;
  insert into t_r values (9,'他社の本部は、自社の現場の勤務表を見られない・保存できない', ok and ok2, null);
end $$;
reset role;
set role anon;
do $$ declare ok boolean := false; begin
  begin perform company_shift_load('a1000000-0000-0000-0000-000000000001', '2026-09'); exception when others then ok := true; end;
  begin perform count(*) from shift_patterns; exception when others then ok := ok and true; end;
  insert into t_r values (10,'未ログイン（anon）は、勤務表の関数も表も使えない', ok, null);
end $$;
reset role;
-- 現場PCと同じ shift_snapshots に入っている（現場PCの画面から読める形）
do $$ begin
  insert into t_r values (11,'現場PCと同じ shift_snapshots（現場×月で1行）に保存されている',
    (select count(*) from shift_snapshots where site_id = 'a1000000-0000-0000-0000-000000000001' and ym = '2026-09') = 1
    and (select jsonb_array_length(staff) from shift_snapshots where site_id = 'a1000000-0000-0000-0000-000000000001' and ym = '2026-09') = 2, null);
end $$;
select n||'. '||case when ok then 'PASS' else 'FAIL' end||'  '||name||case when ok then '' else '  ['||left(coalesce(detail,''),200)||']' end from t_r order by n;
