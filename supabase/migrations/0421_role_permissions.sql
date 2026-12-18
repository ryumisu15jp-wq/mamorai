-- 0421_role_permissions: 権限ロール設定（PcRoles）— ロールごとの権限を DB の表に持たせ、メニューと DB の関数の両方が同じ表を読む
-- 依存: 0411（app_profiles / app_profile_sites / sitepc_resolve）、0413（app_can_watch_site / app_actor_label）、0414〜0420。追加のみ・冪等。
--
-- ロール（PcRoles の7列）と DB のロール値
--   勤務員 worker ／ 現場PC site_operator ／ 現場責任者 site_lead（勤務員のうち、台帳の役割が「現場責任者」の人）
--   本社 hq_operator ／ 管制 company_manager（旧「支店・権限者」。担当現場の割当があれば、その現場だけ）／ 本部 company_admin ／ 教育部 education_center
-- 権限レベル: E=編集 ／ S=担当現場のみ ／ M=本人のみ ／ V=閲覧 ／ N=使えない
-- 初期値は PcRoles の表（docs/design/project/PcRoles.dc.html）。会社ごとの変更は company_role_permissions に上書きとして持ち、変更できるのは「権限ロール設定」が E の人（既定は本部）だけ。
--
-- この版で、DB の関数の確認を表に切り替えるもの（その他は従来の確認のまま。次の段階で順に切り替える）
--   ・訂正・休暇の申請と承認（requests）: 0418 の休暇、0420 の訂正の確認・承認
--   ・スタッフ情報（staff_info）: 0414〜0417 の個人情報の閲覧と、プロフィールの申請の承認
--   本人確認資料の写真は、表の「閲覧」でも見せない（編集権限＝本社だけ）。
-- 注意: 表どおり、現場PCは既定で「訂正の確認」「個人情報の閲覧」ができなくなる。必要なら、権限ロール設定で現場PCに「担当現場のみ」を渡す。

-- ── 1) 表 ─────────────────────────────────────────────────────────
create table if not exists public.perm_roles (
  role  text primary key,
  label text not null,
  note  text not null default '',
  sort  int  not null
);
create table if not exists public.perm_features (
  feature text primary key,
  label   text not null,
  grp     text not null,
  sort    int  not null
);
create table if not exists public.role_permission_defaults (
  feature text not null references public.perm_features(feature),
  role    text not null references public.perm_roles(role),
  level   text not null check (level in ('E', 'S', 'M', 'V', 'N')),
  primary key (feature, role)
);
create table if not exists public.role_permission_overrides (
  company_id uuid not null references public.companies(id),
  feature    text not null references public.perm_features(feature),
  role       text not null references public.perm_roles(role),
  level      text not null check (level in ('E', 'S', 'M', 'V', 'N')),
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (company_id, feature, role)
);
create table if not exists public.role_permission_audit (
  id         bigint generated always as identity primary key,
  company_id uuid not null,
  feature    text not null,
  role       text not null,
  old_level  text,
  new_level  text,
  actor      text,
  at         timestamptz not null default now()
);
create index if not exists role_permission_audit_idx on public.role_permission_audit(company_id, at desc);
alter table public.perm_roles                enable row level security;
alter table public.perm_features             enable row level security;
alter table public.role_permission_defaults  enable row level security;
alter table public.role_permission_overrides enable row level security;
alter table public.role_permission_audit     enable row level security;
revoke all on public.perm_roles, public.perm_features, public.role_permission_defaults, public.role_permission_overrides, public.role_permission_audit from anon, authenticated;

-- ── 2) 初期値（PcRoles の表。何度流しても同じ結果）──────────────────────
insert into public.perm_roles(role, label, note, sort) values
  ('worker',          '勤務員',     'スマホアプリ',   1),
  ('site_operator',   '現場PC',     '現場の共用PC',   2),
  ('site_lead',       '現場責任者', 'スマホ・PC',     3),
  ('hq_operator',     '本社',       '人事・総務・経理', 4),
  ('company_manager', '管制',       '当日の運用',     5),
  ('company_admin',   '本部',       'システム管理',   6),
  ('education_center','教育部',     '新任・現任教育', 7)
on conflict (role) do update set label = excluded.label, note = excluded.note, sort = excluded.sort;

insert into public.perm_features(feature, label, grp, sort) values
  ('duty_punch',   '上番・下番の打刻',               '勤務・上下番', 1),
  ('board',        '上番ボード（現場の状況）',        '勤務・上下番', 2),
  ('shift',        '勤務表（シフト）',               '勤務・上下番', 3),
  ('requests',     '訂正・休暇の申請と承認',          '勤務・上下番', 4),
  ('directive',    '業務指示の送信',                 '現場',         5),
  ('site_settings','現場の設定（NFC・人数・昼食代）',  '現場',         6),
  ('staff_info',   'スタッフ情報（個人情報）',        '人・ポイント', 7),
  ('points_grant', 'ポイントの付与',                 '人・ポイント', 8),
  ('points_budget','ポイントの予算・交換品',          '人・ポイント', 9),
  ('edu_take',     '動画研修・理解度テストの受講',     '教育',        10),
  ('edu_manage',   '研修の作成・現任教育の日程',       '教育',        11),
  ('edu_records',  '受講記録・教育時間',              '教育',        12),
  ('roles',        '権限ロール設定',                 '管理',        13)
on conflict (feature) do update set label = excluded.label, grp = excluded.grp, sort = excluded.sort;

-- 7文字は ロールの順（勤務員・現場PC・現場責任者・本社・管制・本部・教育部）
insert into public.role_permission_defaults(feature, role, level)
select f.feature, r.role, substr(f.code, r.ord, 1)
  from (values
    ('duty_punch',   'MSSNNNN'), ('board',        'NSSVEVN'), ('shift',        'MVSEEVN'), ('requests',     'MNSEVVN'),
    ('directive',    'NNSNEVN'), ('site_settings','NNSEVEN'), ('staff_info',   'MNVEVVV'), ('points_grant', 'NNNEEVN'),
    ('points_budget','NNNEVEN'), ('edu_take',     'MNMMMMM'), ('edu_manage',   'NNNVNVE'), ('edu_records',  'MNSVNVE'),
    ('roles',        'NNNVNEN')) f(feature, code),
       (values (1, 'worker'), (2, 'site_operator'), (3, 'site_lead'), (4, 'hq_operator'), (5, 'company_manager'), (6, 'company_admin'), (7, 'education_center')) r(ord, role)
on conflict (feature, role) do update set level = excluded.level;

-- ── 3) 権限の判定（内部）──────────────────────────────────────────────
-- 会社・ロール・機能 → レベル（会社の上書き → 初期値 → N）
create or replace function public.perm_level(p_company uuid, p_role text, p_feature text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select o.level from public.role_permission_overrides o where o.company_id = p_company and o.role = p_role and o.feature = p_feature),
    (select d.level from public.role_permission_defaults d where d.role = p_role and d.feature = p_feature), 'N');
$$;

-- ログイン中の会社アカウントのレベル（運営・プロフィールなしは N）
create or replace function public.app_perm(p_feature text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select public.perm_level(p.company_id, p.role, p_feature) from public.app_profiles p
                    where p.user_id = auth.uid() and p.role <> 'platform_admin'), 'N');
$$;

-- 現場（site）に対して、編集／閲覧（p_need='edit'|'view'）できるか。現場が空の行は、会社全体の権限（E・V）だけ。
create or replace function public.app_perm_ok(p_feature text, p_need text, p_site uuid default null) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare lvl text := public.app_perm(p_feature); v_company uuid := public.app_company_id();
begin
  if v_company is null or lvl not in ('E', 'V', 'S') then return false; end if;
  if lvl = 'V' and p_need <> 'view' then return false; end if;
  if p_site is null then return lvl in ('E', 'V'); end if;
  if not exists (select 1 from public.sites s where s.id = p_site and s.company_id = v_company) then return false; end if;
  if lvl = 'S' or public.app_role() = 'company_manager' then return public.app_can_watch_site(p_site); end if;   -- 担当現場の割当がある管制は、その現場だけ
  return true;
end $$;

-- 勤務員（staff）に対して。所属する現場のどれかが範囲に入っていればよい
create or replace function public.app_perm_staff_ok(p_feature text, p_need text, p_staff uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare lvl text := public.app_perm(p_feature); v_company uuid := public.app_company_id();
begin
  if v_company is null or lvl not in ('E', 'V', 'S') then return false; end if;
  if lvl = 'V' and p_need <> 'view' then return false; end if;
  if not exists (select 1 from public.staff s where s.id = p_staff and s.company_id = v_company) then return false; end if;
  if lvl = 'S' or public.app_role() = 'company_manager' then
    return exists (select 1 from public.staff s where s.id = p_staff
                    and ((s.site_id is not null and public.app_can_watch_site(s.site_id))
                         or exists (select 1 from public.staff_sites ss where ss.staff_id = s.id and public.app_can_watch_site(ss.site_id))));
  end if;
  return true;
end $$;

create or replace function public.app_can_view_staff(p_staff uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.app_perm_staff_ok('staff_info', 'view', p_staff); $$;
create or replace function public.app_can_edit_staff(p_staff uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.app_perm_staff_ok('staff_info', 'edit', p_staff); $$;

-- ── 4) 画面のメニュー用（自分の権限の一覧）────────────────────────────
create or replace function public.company_my_permissions() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('role', p.role, 'features', (select jsonb_object_agg(f.feature, public.perm_level(p.company_id, p.role, f.feature)) from public.perm_features f))
    from public.app_profiles p where p.user_id = auth.uid() and p.role <> 'platform_admin';
$$;
create or replace function public.sitepc_my_permissions(p_session text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select * into v from public.sitepc_resolve(p_session);
  return jsonb_build_object('role', 'site_operator', 'features', (select jsonb_object_agg(f.feature, public.perm_level(v.company_id, 'site_operator', f.feature)) from public.perm_features f));
end $$;

-- ── 5) 権限ロール設定の画面（表の閲覧・変更・初期値に戻す）──────────────────
create or replace function public.company_role_matrix() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_company uuid := public.app_company_id();
begin
  if v_company is null or public.app_perm('roles') not in ('E', 'V') then raise exception '権限がありません'; end if;
  return jsonb_build_object(
    'can_edit', public.app_perm('roles') = 'E',
    'roles', (select jsonb_agg(jsonb_build_object('key', r.role, 'label', r.label, 'note', r.note,
                'count', case r.role
                  when 'worker' then (select count(*) from public.staff s where s.company_id = v_company and coalesce(s.is_active, true))
                  when 'site_lead' then (select count(*) from public.staff s where s.company_id = v_company and coalesce(s.is_active, true) and s.role = '現場責任者')
                  when 'site_operator' then (select count(*) from public.app_site_credentials c where c.company_id = v_company)
                  else (select count(*) from public.app_profiles p where p.company_id = v_company and p.role = r.role) end) order by r.sort) from public.perm_roles r),
    'features', (select jsonb_agg(jsonb_build_object('key', f.feature, 'label', f.label, 'grp', f.grp) order by f.sort) from public.perm_features f),
    'defaults', (select jsonb_object_agg(x.feature, x.m) from (select d.feature, jsonb_object_agg(d.role, d.level) m from public.role_permission_defaults d group by d.feature) x),
    'current',  (select jsonb_object_agg(x.feature, x.m) from (select f.feature, jsonb_object_agg(r.role, public.perm_level(v_company, r.role, f.feature)) m
                   from public.perm_features f cross join public.perm_roles r group by f.feature) x),
    'history',  coalesce((select jsonb_agg(h order by h.at desc) from (select a.at, a.actor, a.feature, a.role, a.old_level, a.new_level
                   from public.role_permission_audit a where a.company_id = v_company order by a.at desc limit 20) h), '[]'::jsonb));
end $$;

-- p_changes: [{"role": "...", "feature": "...", "level": "E|S|M|V|N"}, ...]
create or replace function public.company_set_role_permissions(p_changes jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); c jsonb; v_role text; v_feat text; v_lvl text; v_old text; v_def text; n int := 0; v_actor text := public.app_actor_label();
begin
  if v_company is null or public.app_perm('roles') <> 'E' then raise exception '権限ロール設定を変えられるのは、編集権限のある人（既定は本部）だけです'; end if;
  if jsonb_typeof(coalesce(p_changes, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_changes) = 0 then raise exception '変更がありません'; end if;
  if jsonb_array_length(p_changes) > 200 then raise exception '一度に変えられるのは200件までです'; end if;
  for c in select * from jsonb_array_elements(p_changes) loop
    v_role := c->>'role'; v_feat := c->>'feature'; v_lvl := c->>'level';
    if not exists (select 1 from public.perm_roles where role = v_role) then raise exception 'ロールが正しくありません'; end if;
    if not exists (select 1 from public.perm_features where feature = v_feat) then raise exception '機能が正しくありません'; end if;
    if v_lvl is null or v_lvl not in ('E', 'S', 'M', 'V', 'N') then raise exception '権限の種類が正しくありません'; end if;
    -- 本部が自分を締め出さないように、権限ロール設定の本部の編集は固定
    if v_feat = 'roles' and v_role = 'company_admin' and v_lvl <> 'E' then raise exception '本部の「権限ロール設定」の編集は変えられません'; end if;
    v_old := public.perm_level(v_company, v_role, v_feat);
    if v_old = v_lvl then continue; end if;
    select d.level into v_def from public.role_permission_defaults d where d.role = v_role and d.feature = v_feat;
    if v_lvl = v_def then
      delete from public.role_permission_overrides where company_id = v_company and role = v_role and feature = v_feat;
    else
      insert into public.role_permission_overrides(company_id, feature, role, level, updated_by) values (v_company, v_feat, v_role, v_lvl, v_actor)
        on conflict (company_id, feature, role) do update set level = excluded.level, updated_by = excluded.updated_by, updated_at = now();
    end if;
    insert into public.role_permission_audit(company_id, feature, role, old_level, new_level, actor) values (v_company, v_feat, v_role, v_old, v_lvl, v_actor);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.company_reset_role_permissions() returns int
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); o record; n int := 0; v_actor text := public.app_actor_label(); v_def text;
begin
  if v_company is null or public.app_perm('roles') <> 'E' then raise exception '権限ロール設定を変えられるのは、編集権限のある人（既定は本部）だけです'; end if;
  for o in select * from public.role_permission_overrides where company_id = v_company loop
    select d.level into v_def from public.role_permission_defaults d where d.role = o.role and d.feature = o.feature;
    insert into public.role_permission_audit(company_id, feature, role, old_level, new_level, actor) values (v_company, o.feature, o.role, o.level, v_def, v_actor);
    n := n + 1;
  end loop;
  delete from public.role_permission_overrides where company_id = v_company;
  return n;
end $$;

-- ── 6) 切り替え: スタッフ情報（0414〜0417）─────────────────────────────
-- 現場PC: 自現場の勤務員だけ。表（staff_info）が N なら見られない
create or replace function public.sitepc_staff_profile(p_session text, p_staff_no text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_c uuid; v_site uuid; v_staff uuid; v_name text;
begin
  select r.company_id, r.site_id into v_c, v_site from public.sitepc_resolve(p_session) r;
  if public.perm_level(v_c, 'site_operator', 'staff_info') not in ('E', 'V', 'S') then raise exception '現場PCには、スタッフ情報を見る権限がありません（権限ロール設定）'; end if;
  select s.id into v_staff from public.staff s join public.staff_sites ss on ss.staff_id = s.id and ss.site_id = v_site
   where s.company_id = v_c and s.staff_no = p_staff_no;
  if v_staff is null then raise exception 'この現場の勤務員ではありません'; end if;
  select st.name into v_name from public.sites st where st.id = v_site;
  insert into public.staff_profile_views(company_id, staff_id, viewer_kind, viewer, what) values (v_c, v_staff, 'site', v_name, 'profile');
  return public.staff_profile_json(v_staff);
end $$;

create or replace function public.sitepc_staff_image(p_session text, p_staff_no text, p_kind text, p_credential_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_c uuid; v_site uuid; v_staff uuid; v_name text;
begin
  select r.company_id, r.site_id into v_c, v_site from public.sitepc_resolve(p_session) r;
  if public.perm_level(v_c, 'site_operator', 'staff_info') not in ('E', 'V', 'S') then raise exception '現場PCには、スタッフ情報を見る権限がありません（権限ロール設定）'; end if;
  select s.id into v_staff from public.staff s join public.staff_sites ss on ss.staff_id = s.id and ss.site_id = v_site
   where s.company_id = v_c and s.staff_no = p_staff_no;
  if v_staff is null then raise exception 'この現場の勤務員ではありません'; end if;
  select st.name into v_name from public.sites st where st.id = v_site;
  insert into public.staff_profile_views(company_id, staff_id, viewer_kind, viewer, what)
    values (v_c, v_staff, 'site', v_name, case when p_kind = 'face' then 'face' else 'credential' end);
  return public.staff_image_b64(v_staff, p_kind, p_credential_id);
end $$;

-- プロフィールの申請の確認・承認、本人確認資料の写真は、編集権限（本社）だけ
create or replace function public.company_list_requests() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_company_id();
begin
  if v_company is null then raise exception '権限がありません'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'submitted_at') from (
      select jsonb_build_object('id', q.id, 'staff_no', s.staff_no, 'name', s.name, 'category', q.category, 'payload', q.payload,
               'current', public.profile_request_current(q.staff_id, q.category, q.payload),
               'has_image', q.image is not null, 'submitted_at', q.submitted_at) as x
        from public.profile_requests q join public.staff s on s.id = q.staff_id
       where q.company_id = v_company and q.status = 'pending' and public.app_can_edit_staff(q.staff_id)) z), '[]'::jsonb);
end $$;

create or replace function public.company_request_image(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.profile_requests;
begin
  select * into r from public.profile_requests where id = p_id and company_id = public.app_company_id();
  if r.id is null or not public.app_can_edit_staff(r.staff_id) then raise exception '見られる申請ではありません'; end if;
  insert into public.staff_profile_views(company_id, staff_id, viewer_kind, viewer, what)
    values (r.company_id, r.staff_id, 'hq', public.app_actor_label(), case r.category when 'face' then 'face' when 'id_doc' then 'id_doc' else 'credential' end);
  if r.image is null then return null; end if;
  return jsonb_build_object('mime', r.image_mime, 'base64', replace(encode(r.image, 'base64'), E'\n', ''));
end $$;

create or replace function public.company_request_decide(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.profile_requests; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into r from public.profile_requests where id = p_id and company_id = public.app_company_id() for update;
  if r.id is null or not public.app_can_edit_staff(r.staff_id) then raise exception '承認できる申請ではありません'; end if;
  if r.status <> 'pending' then raise exception 'この申請はすでに処理されています'; end if;
  if v_note is not null and char_length(v_note) > 300 then raise exception 'コメントは300文字までです'; end if;
  if p_approve then
    perform public.profile_request_apply(r);
    update public.profile_requests set status = 'approved', decided_at = now(), decided_by = public.app_actor_label(), note = v_note, image = null where id = r.id;
  else
    if v_note is null then raise exception '差し戻しの理由を入力してください'; end if;
    update public.profile_requests set status = 'rejected', decided_at = now(), decided_by = public.app_actor_label(), note = v_note, image = null where id = r.id;
  end if;
end $$;

create or replace function public.company_staff_id_doc(p_staff_no text, p_doc_type text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_staff uuid; v_company uuid;
begin
  select s.id, s.company_id into v_staff, v_company from public.staff s where s.staff_no = p_staff_no and s.company_id = public.app_company_id();
  if v_staff is null or not public.app_can_edit_staff(v_staff) then raise exception '見られる勤務員ではありません'; end if;
  insert into public.staff_profile_views(company_id, staff_id, viewer_kind, viewer, what) values (v_company, v_staff, 'hq', public.app_actor_label(), 'id_doc');
  return public.staff_id_doc_b64(v_staff, p_doc_type);
end $$;

-- ── 7) 切り替え: 訂正・休暇の申請と承認（0418・0420）────────────────────
create or replace function public.company_corrections_list(p_view text default 'open') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); v_lvl text := public.app_perm('requests');
begin
  if v_company is null then raise exception '権限がありません'; end if;
  if v_lvl not in ('E', 'V', 'S') then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(public.jyoban_correction_json(c) || jsonb_build_object(
             'can_lead', c.status = 'pending_lead' and public.app_perm_staff_ok('requests', 'edit', c.staff_id),
             'can_hq', c.status = 'pending_hq' and v_lvl = 'E' and public.app_perm_staff_ok('requests', 'edit', c.staff_id)) order by c.created_at)
      from public.jyoban_correction_requests c
     where c.company_id = v_company and public.app_perm_staff_ok('requests', 'view', c.staff_id)
       and ((p_view = 'recent' and c.status in ('approved', 'rejected') and coalesce(c.hq_at, c.lead_at, c.created_at) > now() - interval '30 days')
         or (p_view <> 'recent' and c.status in ('pending_lead', 'pending_hq')))), '[]'::jsonb);
end $$;

create or replace function public.company_correction_decide(p_id uuid, p_stage text, p_ok boolean, p_note text default null, p_slot_id uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.jyoban_correction_requests;
begin
  select * into r from public.jyoban_correction_requests where id = p_id and company_id = public.app_company_id();
  if r.id is null or not public.app_perm_staff_ok('requests', 'edit', r.staff_id) then raise exception '確認できる依頼ではありません'; end if;
  if p_stage = 'hq' and public.app_perm('requests') <> 'E' then raise exception '本社の承認は、編集権限のある人（本社）だけです'; end if;
  perform public.jyoban_correction_decide_core(p_id, p_stage, p_ok, p_note, 'company', auth.uid(), public.app_actor_label(), p_slot_id);
end $$;

create or replace function public.sitepc_corrections_list(p_session text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v record; v_lvl text;
begin
  select * into v from public.sitepc_resolve(p_session);
  v_lvl := public.perm_level(v.company_id, 'site_operator', 'requests');
  if v_lvl not in ('E', 'V', 'S') then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(public.jyoban_correction_json(c) || jsonb_build_object('can_lead', c.status = 'pending_lead' and v_lvl in ('E', 'S'), 'can_hq', false) order by c.created_at)
      from public.jyoban_correction_requests c
     where c.company_id = v.company_id
       and (c.site_id = v.site_id or exists (select 1 from public.staff_sites ss where ss.staff_id = c.staff_id and ss.site_id = v.site_id))
       and (c.status in ('pending_lead', 'pending_hq')
            or (c.status in ('approved', 'rejected') and coalesce(c.hq_at, c.lead_at, c.created_at) > now() - interval '30 days'))), '[]'::jsonb);
end $$;

create or replace function public.sitepc_correction_lead(p_session text, p_id uuid, p_ok boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v record; r public.jyoban_correction_requests;
begin
  select * into v from public.sitepc_resolve(p_session);
  if public.perm_level(v.company_id, 'site_operator', 'requests') not in ('E', 'S') then raise exception '現場PCには、訂正の確認の権限がありません（権限ロール設定）'; end if;
  select * into r from public.jyoban_correction_requests c
   where c.id = p_id and c.company_id = v.company_id
     and (c.site_id = v.site_id or exists (select 1 from public.staff_sites ss where ss.staff_id = c.staff_id and ss.site_id = v.site_id));
  if r.id is null then raise exception 'この現場の依頼ではありません'; end if;
  perform public.jyoban_correction_decide_core(p_id, 'lead', p_ok, p_note, 'sitepc', null,
    '現場PC（' || coalesce((select s.name from public.sites s where s.id = v.site_id), '') || '）', null);
end $$;

-- 休暇（会社の段階）: 見られるのは閲覧以上、承認・却下は編集権限（本社）だけ
create or replace function public.company_list_leave()
returns setof public.leave_requests language sql stable security definer set search_path = public as $$
  select r.* from public.leave_requests r
   where r.company_id = public.app_company_id() and public.app_perm_ok('requests', 'view', r.site_id)
   order by r.submitted_at desc;
$$;

create or replace function public.company_approve_leave(p_id uuid, p_approver jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.leave_requests set status = '会社承認', company_approver = p_approver
   where id = p_id and company_id = public.app_company_id() and status = '現場承認'
     and public.app_perm('requests') = 'E' and public.app_perm_ok('requests', 'edit', site_id);
  if not found then raise exception '対象の申請が見つかりません（現場承認済みで、承認できる権限のある現場のものだけ承認できます）'; end if;
end $$;

create or replace function public.company_reject_leave(p_id uuid, p_by text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.leave_requests set status = '却下', rejected_by = p_by
   where id = p_id and company_id = public.app_company_id()
     and public.app_perm('requests') = 'E' and public.app_perm_ok('requests', 'edit', site_id);
  if not found then raise exception '対象の申請が見つかりません（承認できる権限のある現場のものだけ却下できます）'; end if;
end $$;

-- ── 8) 権限 ──────────────────────────────────────────────────────
revoke all on function public.perm_level(uuid,text,text) from public, anon, authenticated;
revoke all on function public.app_perm(text) from public, anon;
revoke all on function public.app_perm_ok(text,text,uuid) from public, anon;
revoke all on function public.app_perm_staff_ok(text,text,uuid) from public, anon;
revoke all on function public.app_can_edit_staff(uuid) from public, anon;
revoke all on function public.company_my_permissions() from public, anon;
revoke all on function public.sitepc_my_permissions(text) from public;
revoke all on function public.company_role_matrix() from public, anon;
revoke all on function public.company_set_role_permissions(jsonb) from public, anon;
revoke all on function public.company_reset_role_permissions() from public, anon;
grant execute on function public.app_perm(text) to authenticated;
grant execute on function public.app_perm_ok(text,text,uuid) to authenticated;
grant execute on function public.app_perm_staff_ok(text,text,uuid) to authenticated;
grant execute on function public.app_can_edit_staff(uuid) to authenticated;
grant execute on function public.company_my_permissions() to authenticated;
grant execute on function public.sitepc_my_permissions(text) to anon, authenticated;
grant execute on function public.company_role_matrix() to authenticated;
grant execute on function public.company_set_role_permissions(jsonb) to authenticated;
grant execute on function public.company_reset_role_permissions() to authenticated;
