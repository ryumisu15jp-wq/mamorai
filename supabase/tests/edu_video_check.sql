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
select set_config('request.jwt.claim.sub', '11111111-0000-0000-0000-000000000004', false);   -- 教育部
do $$ declare id1 uuid; j jsonb; begin
  id1 := company_edu_save_course(null, '動画テスト', '社内教育', null, null, true,
    '[{"title":"長い動画","video_url":"https://example.com/v/long.mp4","minutes":1,"duration_sec":60,"questions":[]},
      {"title":"短い動画","video_url":"https://example.com/v/short.mp4","minutes":1,"duration_sec":5,"questions":[]},
      {"title":"動画なし","questions":[{"q":"a","choices":["x","y"],"answer":0}]}]'::jsonb);
  j := company_edu_courses();
  insert into t_v values ('long', j->'courses'->0->'lessons'->0->>'id'), ('short', j->'courses'->0->'lessons'->1->>'id'), ('novideo', j->'courses'->0->'lessons'->2->>'id');
  insert into t_r values (1,'コース取得に、会社IDと動画の長さ（duration_sec）が含まれる', j->>'company_id' = 'a0000000-0000-0000-0000-00000000000a' and (j->'courses'->0->'lessons'->0->>'duration_sec')::int = 60, left(j::text, 160));
end $$;
do $$ declare ok boolean := false; begin
  begin perform company_edu_save_course(null, 'x', null, null, null, false, '[{"title":"a","video_url":"https://example.com/a.mp4","duration_sec":3}]'::jsonb); exception when others then ok := true; end;
  insert into t_r values (2,'動画の長さが5秒未満の単元は保存できない', ok, null);
end $$;
reset role;
set role anon;
do $$ declare j jsonb; r jsonb; begin
  j := worker_edu_lesson((select v from t_v where k='dev1'), (select v::uuid from t_v where k='long'));
  insert into t_r values (3,'単元に、動画の長さと、これまで見た秒数が含まれる', (j->>'duration_sec')::int = 60 and (j->>'watched_sec')::int = 0, j::text);
  r := worker_edu_progress((select v from t_v where k='dev1'), (select v::uuid from t_v where k='long'), 100, true);
  insert into t_r values (4,'旧の「進み具合100%・完了」の報告では、視聴完了にならない', not (r->>'video_done')::boolean and not (r->>'passed')::boolean, r::text);
  r := worker_edu_beat((select v from t_v where k='dev1'), (select v::uuid from t_v where k='long'), 1, true);
  insert into t_r values (5,'1秒しか見ていないのに「最後まで再生」と送っても、視聴完了にならない', not (r->>'video_done')::boolean and (r->>'watched_sec')::int = 1, r::text);
  r := worker_edu_beat((select v from t_v where k='dev1'), (select v::uuid from t_v where k='long'), 30, false);
  r := worker_edu_beat((select v from t_v where k='dev1'), (select v::uuid from t_v where k='long'), 30, true);
  insert into t_r values (6,'見た秒数は、実時間を超えて増やせない（すぐ続けて送っても、約2秒ずつ）。完了にならない', (r->>'watched_sec')::int <= 1 + 2 + 2 + 2 and not (r->>'video_done')::boolean, r::text);
end $$;
do $$ declare r jsonb; begin
  r := worker_edu_beat((select v from t_v where k='dev1'), (select v::uuid from t_v where k='short'), 5, false);
  insert into t_r values (7,'最後まで再生していない（ended なし）は、秒数がそろっても完了にならない', not (r->>'video_done')::boolean and (r->>'watched_sec')::int = 5, r::text);
  r := worker_edu_beat((select v from t_v where k='dev1'), (select v::uuid from t_v where k='short'), 0, true);
  insert into t_r values (8,'95%以上を見て、最後まで再生したら、視聴完了（テストのない単元は、そのまま完了）', (r->>'video_done')::boolean and (r->>'passed')::boolean, r::text);
end $$;
do $$ declare ok boolean := false; ok2 boolean := false; ok3 boolean := false; begin
  begin perform worker_edu_beat((select v from t_v where k='dev1'), (select v::uuid from t_v where k='novideo'), 5, true); exception when others then ok := sqlerrm like '%動画がありません%'; end;
  begin perform worker_edu_beat((select v from t_v where k='devB'), (select v::uuid from t_v where k='short'), 5, true); exception when others then ok2 := true; end;
  begin perform worker_edu_beat('x', (select v::uuid from t_v where k='short'), 5, true); exception when others then ok3 := true; end;
  insert into t_r values (9,'動画のない単元・他社の勤務員・本人登録のない端末は、視聴を記録できない', ok and ok2 and ok3, null);
end $$;
reset role;
do $$ begin
  insert into t_r values (10,'クライアントの duration は、会社が決めた長さを上書きできない（long は60秒のまま）',
    (select count(*) from edu_progress where lesson_id = (select v::uuid from t_v where k='long') and video_done) = 0, null);
end $$;
do $$ begin
  insert into t_r values (11,'視聴の記録（秒数・最後の記録時刻）がDBに残る', (select watched_sec from edu_progress where lesson_id = (select v::uuid from t_v where k='short')) = 5 and (select last_beat_at from edu_progress where lesson_id = (select v::uuid from t_v where k='short')) is not null, null);
end $$;
set role anon;
do $$ declare ok boolean := false; begin
  begin perform company_edu_courses(); exception when others then ok := true; end;
  insert into t_r values (12,'未ログイン（anon）は、会社用の関数を使えない', ok, null);
end $$;
reset role;
select n||'. '||case when ok then 'PASS' else 'FAIL' end||'  '||name||case when ok then '' else '  ['||left(coalesce(detail,''),240)||']' end from t_r order by n;
