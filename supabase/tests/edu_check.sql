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
-- 教育部（研修の作成＝編集）
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000004', false);
do $$ declare id1 uuid; j jsonb; begin
  id1 := company_edu_save_course(null, '食品衛生の基本', '新人向け', '手洗いの基本', current_date + 30, false,
    '[{"title":"手洗いの基本","video_url":"https://example.com/v/1.mp4","minutes":5,"duration_sec":5,"pass_score":80,"questions":[
        {"q":"手洗いのタイミングは？","choices":["作業前・トイレの後","休憩に入る前だけ"],"answer":0},
        {"q":"洗う時間は？","choices":["5秒","30秒"],"answer":1},
        {"q":"拭くのは？","choices":["使い捨てペーパー","自分の服"],"answer":0}]},
      {"title":"まとめ（テストなし）","video_url":"https://example.com/v/2.mp4","minutes":3,"duration_sec":5,"questions":[]}]'::jsonb);
  insert into t_v values ('course', id1::text);
  j := company_edu_courses();
  insert into t_r values (1,'教育部は、コースと単元（動画・問題）を作れる', id1 is not null and (j->>'can_edit')::boolean and jsonb_array_length(j->'courses'->0->'lessons') = 2, j::text);
end $$;
do $$ declare n int := 0; begin
  begin perform company_edu_save_course(null, 'x', null, null, null, false, '[{"title":"a","video_url":"http://example.com/a.mp4"}]'::jsonb); exception when others then n := n + 1; end;
  begin perform company_edu_save_course(null, 'x', null, null, null, false, '[{"title":"a","video_url":"javascript:alert(1)"}]'::jsonb); exception when others then n := n + 1; end;
  begin perform company_edu_save_course(null, 'x', null, null, null, false, '[{"title":"a","questions":[{"q":"q","choices":["a"],"answer":0}]}]'::jsonb); exception when others then n := n + 1; end;
  begin perform company_edu_save_course(null, 'x', null, null, null, false, '[{"title":"a","questions":[{"q":"q","choices":["a","b"],"answer":2}]}]'::jsonb); exception when others then n := n + 1; end;
  begin perform company_edu_save_course(null, '', null, null, null, false, '[]'::jsonb); exception when others then n := n + 1; end;
  insert into t_r values (2,'httpのURL・不正な問題・コース名なしは保存できない', n = 5 and jsonb_array_length(company_edu_courses()->'courses') = 1, n::text);
end $$;
-- 本社（閲覧のみ）・管制（なし）
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);
do $$ declare ok boolean := false; begin
  begin perform company_edu_save_course(null, 'hq', null, null, null, false, '[]'::jsonb); exception when others then ok := true; end;
  insert into t_r values (3,'本社は、研修を見られるが、作れない', ok and not (company_edu_courses()->>'can_edit')::boolean and jsonb_array_length(company_edu_courses()->'courses') = 1, null);
end $$;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000003', false);
do $$ declare ok boolean := false; begin
  begin perform company_edu_courses(); exception when others then ok := true; end;
  insert into t_r values (4,'管制は、研修の作成画面を見られない', ok, null);
end $$;
-- 勤務員: 未公開は見えない
set role anon;
do $$ begin
  insert into t_r values (5,'公開前のコースは、勤務員に見えない', jsonb_array_length(worker_edu_courses((select v from t_v where k='dev1'))) = 0, null);
end $$;
reset role;
-- 公開（本部＝編集に変更済み: 0429）
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000001', false);
set role authenticated;
do $$ declare j jsonb; l1 text; l2 text; begin
  j := company_edu_courses()->'courses'->0;
  perform company_edu_save_course((j->>'id')::uuid, j->>'title', j->>'kind', j->>'description', (j->>'due_on')::date, true, j->'lessons');
  insert into t_r values (6,'本部は、コースを公開できる（0429で編集権限）', (select count(*) from jsonb_array_elements(company_edu_courses()->'courses') c where (c->>'is_published')::boolean) = 1, null);
  insert into t_v values ('l1', j->'lessons'->0->>'id'), ('l2', j->'lessons'->1->>'id');
end $$;
reset role;
set role anon;
do $$ declare j jsonb; ok boolean := false; r jsonb; begin
  j := worker_edu_courses((select v from t_v where k='dev1'));
  insert into t_r values (7,'公開後は、勤務員に見える（単元2・進み0）', jsonb_array_length(j) = 1 and jsonb_array_length(j->0->'lessons') = 2 and (j->0->'lessons'->0->>'percent')::int = 0, j::text);
  j := worker_edu_lesson((select v from t_v where k='dev1'), (select v::uuid from t_v where k='l1'));
  insert into t_r values (8,'単元の問題に、正解は含まれない', jsonb_array_length(j->'questions') = 3 and not (j::text like '%answer%'), j::text);
  begin perform worker_edu_submit((select v from t_v where k='dev1'), (select v::uuid from t_v where k='l1'), '[0,1,0]'::jsonb); exception when others then ok := sqlerrm like '%動画を最後まで%'; end;
  insert into t_r values (9,'動画を見る前は、テストを受けられない', ok, null);
  perform worker_edu_beat((select v from t_v where k='dev1'), (select v::uuid from t_v where k='l1'), 5, true);
  r := worker_edu_submit((select v from t_v where k='dev1'), (select v::uuid from t_v where k='l1'), '[0,0,1]'::jsonb);
  insert into t_r values (10,'不合格（1/3）は、完了にならず、間違えた問題が分かる', not (r->>'passed')::boolean and (r->>'score')::int = 1 and r->'wrong' = '[1,2]'::jsonb, r::text);
  r := worker_edu_submit((select v from t_v where k='dev1'), (select v::uuid from t_v where k='l1'), '[0,1,0]'::jsonb);
  insert into t_r values (11,'合格（3/3）で、単元が完了になる', (r->>'passed')::boolean and (worker_edu_courses((select v from t_v where k='dev1'))->0->'lessons'->0->>'passed')::boolean, r::text);
  r := worker_edu_beat((select v from t_v where k='dev1'), (select v::uuid from t_v where k='l2'), 5, true);
  insert into t_r values (12,'テストのない単元は、動画を見終えたら完了になる', (r->>'passed')::boolean, r::text);
end $$;
do $$ declare j jsonb; ok boolean := false; begin
  j := worker_edu_courses((select v from t_v where k='devB'));
  insert into t_r values (13,'他社の勤務員には、自社のコースが見えない', jsonb_array_length(j) = 0, j::text);
  begin perform worker_edu_lesson((select v from t_v where k='devB'), (select v::uuid from t_v where k='l1')); exception when others then ok := true; end;
  insert into t_r values (14,'他社の勤務員は、自社の単元を開けない', ok, null);
  ok := false;
  begin perform worker_edu_courses('x'); exception when others then ok := true; end;
  insert into t_r values (15,'本人登録のない端末は拒否される', ok, null);
end $$;
reset role;
-- 受講記録
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000002', false);
set role authenticated;
do $$ declare n int; begin
  select lessons_passed into n from company_edu_records() where staff_no = '90001' and course_title = '食品衛生の基本';
  insert into t_r values (16,'本社は、受講記録（90001: 2/2単元）を見られる', n = 2 and (select count(*) from company_edu_records() where staff_no = '90001') = 1, n::text);
end $$;
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000003', false);
do $$ begin
  insert into t_r values (17,'管制は、受講記録を見られない（権限なし）', not exists (select 1 from company_edu_records()), null);
end $$;
select set_config('request.jwt.claim.sub', '22222222-0000-0000-0000-000000000001', false);
do $$ declare ok boolean := false; begin
  begin perform company_edu_save_course((select v::uuid from t_v where k='course'), '乗っ取り', null, null, null, true, '[]'::jsonb); exception when others then ok := true; end;
  insert into t_r values (18,'他社の本部は、自社のコースを変更できない・記録も見えない', ok and not exists (select 1 from company_edu_records()), null);
end $$;
reset role;
-- 単元を外しても、受講記録は残る
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000004', false);
set role authenticated;
do $$ declare j jsonb; begin
  j := company_edu_courses()->'courses'->0;
  perform company_edu_save_course((j->>'id')::uuid, j->>'title', j->>'kind', j->>'description', (j->>'due_on')::date, true, jsonb_build_array(j->'lessons'->1));
  reset role;
  insert into t_r values (19,'単元を外しても、受講の記録は残る', (select count(*) from edu_progress) = 2 and (select count(*) from edu_lessons where is_active) = 1, null);
end $$;
reset role;
set role anon;
do $$ declare ok boolean := false; begin
  begin perform company_edu_courses(); exception when others then ok := true; end;
  begin perform count(*) from edu_lessons; exception when others then ok := ok and true; end;
  insert into t_r values (20,'未ログイン（anon）は、会社用の関数も表も使えない', ok, null);
end $$;
reset role;
select n||'. '||case when ok then 'PASS' else 'FAIL' end||'  '||name||case when ok then '' else '  ['||left(coalesce(detail,''),200)||']' end from t_r order by n;
