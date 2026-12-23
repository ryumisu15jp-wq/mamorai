-- デモ用の会社・現場・勤務員・ログインアカウントを作る（架空データのみ。何度流しても同じ結果）
-- ------------------------------------------------------------------
-- 手順
--  ① Supabase ダッシュボード → Authentication → Users → "Add user"（Auto Confirm User を ON）で、
--     次の5メールのユーザーを作る。パスワードは自分で決める（このファイルには書かない）。
--       demo-admin@example.com   本部（company_admin）
--       demo-hq@example.com      本社（hq_operator）
--       demo-ctrl@example.com    管制（company_manager。担当現場=デモ現場A）
--       demo-edu@example.com     教育部（education_center）
--       ※ 運営（/tradmin）は既存の set_platform_admin.sql を使う
--  ② このファイルを SQL Editor で実行する
-- ログイン情報（実在の人・会社とは無関係の架空の値）
--   会社コード: DEMO-0001
--   現場PC:     現場コード DEMO-01 / 現場PIN 2468
--   位置確認:   デモ現場A=記録だけ（東京駅付近・半径300m）／デモ現場B=使わない
--   勤務員:     社員番号 80001（デモ 太郎）PIN 1234 ／ 80002（デモ 花子）PIN 5678 ／ 80003（デモ 次郎）PIN 1357
-- 本番の実データ・実在の氏名/生年月日/PIN は入れないこと。デモを消すときは末尾のコメントの SQL。
-- ------------------------------------------------------------------
do $$
declare
  v_c  uuid; v_a uuid; v_b uuid;
  v_s1 uuid; v_s2 uuid; v_s3 uuid;
begin
  select id into v_c from public.companies where code = 'DEMO-0001';
  if v_c is null then
    insert into public.companies(name, code) values ('デモ警備株式会社', 'DEMO-0001') returning id into v_c;
  end if;

  select id into v_a from public.sites where company_id = v_c and code = 'DEMO-01';
  if v_a is null then
    insert into public.sites(name, code, company_id, report_token, shared_device_enabled)
    values ('デモ現場A', 'DEMO-01', v_c, translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/=', 'abc'), false) returning id into v_a;
  end if;
  select id into v_b from public.sites where company_id = v_c and code = 'DEMO-02';
  if v_b is null then
    insert into public.sites(name, code, company_id, report_token, shared_device_enabled)
    values ('デモ現場B', 'DEMO-02', v_c, translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/=', 'abc'), false) returning id into v_b;
  end if;

  -- 位置確認（デモ現場A: 記録だけ・半径300m・東京駅付近の公共の地点）。デモ現場Bは「使わない」のまま
  update public.sites set geo_mode = 'record', geo_lat = 35.6812, geo_lng = 139.7671, geo_radius_m = 300,
         geo_label = 'デモ用の地点（東京駅付近）', geo_updated_at = now()
   where id = v_a and geo_lat is null;

  -- 現場PCのログイン（会社コード＋現場コード＋PIN）
  if not exists (select 1 from public.app_site_credentials where company_code = 'DEMO-0001' and site_code = 'DEMO-01') then
    insert into public.app_site_credentials(company_code, site_code, pin_hash, site_id, company_id, site_name)
    values ('DEMO-0001', 'DEMO-01', extensions.crypt('2468', extensions.gen_salt('bf')), v_a, v_c, 'デモ現場A');
  end if;

  -- 勤務員（社員番号 80001〜80003）
  insert into public.staff(company_id, staff_no, name, pin_hash, is_active, site_id)
  select v_c, x.no, x.nm, extensions.crypt(x.pin, extensions.gen_salt('bf')), true, x.sid
    from (values ('80001', 'デモ 太郎', '1234', v_a), ('80002', 'デモ 花子', '5678', v_a), ('80003', 'デモ 次郎', '1357', v_b)) x(no, nm, pin, sid)
   where not exists (select 1 from public.staff s where s.company_id = v_c and s.staff_no = x.no);
  insert into public.staff_sites(staff_id, site_id)
  select s.id, s.site_id from public.staff s where s.company_id = v_c and s.staff_no in ('80001','80002','80003') and s.site_id is not null
  on conflict do nothing;

  -- 勤務枠（日勤 08:00-17:00。上番は 07:45 まで、下番は 17:00 まで）
  insert into public.jyoban_slots(company_id, site_id, name, work_start, work_end, onduty_required, onduty_due, offduty_required, offduty_due)
  select v_c, sid, '日勤', '08:00', '17:00', true, '07:45', true, '17:00'
    from (values (v_a), (v_b)) t(sid)
   where not exists (select 1 from public.jyoban_slots j where j.site_id = t.sid);

  -- 管理コンソールのアカウント（①で作ったメールに会社とロールを付ける）
  insert into public.app_profiles(user_id, role, company_id)
  select u.id, m.role, v_c
    from auth.users u join (values
      ('demo-admin@example.com', 'company_admin'),
      ('demo-hq@example.com', 'hq_operator'),
      ('demo-ctrl@example.com', 'company_manager'),
      ('demo-edu@example.com', 'education_center')) m(email, role) on m.email = u.email
  on conflict (user_id) do update set role = excluded.role, company_id = excluded.company_id;

  -- 管制の担当現場
  insert into public.app_profile_sites(user_id, site_id, company_id)
  select u.id, v_a, v_c from auth.users u where u.email = 'demo-ctrl@example.com'
  on conflict do nothing;
end $$;

-- 確認: 5行（作成済みのメールぶん）出れば成功
-- select u.email, p.role from auth.users u join public.app_profiles p on p.user_id = u.id
--  where u.email like 'demo-%@example.com' order by 1;

-- デモを消すとき（会社ごと。スタッフ・現場・記録は外部キーの都合で個別に消す必要があるため、必要なときに相談してください）
