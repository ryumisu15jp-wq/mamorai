-- 0426: ポイント付与（MVP）。会社が勤務員にポイントを付与し、残高と履歴を持つ。
--   1pt = 1円相当。会社付与のみ。期限は付与から N か月（既定12）。月の予算を超える付与はできない（予算が空なら上限なし）。
--   交換（ギフト等）はこの版には含めない。依存: 0421（app_perm / app_perm_ok / app_perm_staff_ok）。追加のみ・冪等。
create table if not exists public.point_settings (
  company_id uuid primary key references public.companies(id),
  monthly_budget int check (monthly_budget is null or monthly_budget >= 0),
  expiry_months int not null default 12 check (expiry_months between 1 and 60),
  updated_at timestamptz not null default now()
);
create table if not exists public.point_reasons (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  label text not null,
  points int not null check (points between 1 and 1000),
  sort int not null default 0,
  unique (company_id, label)
);
create table if not exists public.point_ledger (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  staff_id uuid not null references public.staff(id),
  points int not null check (points <> 0),
  kind text not null check (kind in ('grant', 'cancel')),
  reason text not null,
  cancels uuid references public.point_ledger(id),
  granted_by uuid,
  granted_label text,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);
create unique index if not exists point_ledger_cancel_once on public.point_ledger(cancels) where cancels is not null;
create index if not exists point_ledger_staff on public.point_ledger(company_id, staff_id, created_at desc);
alter table public.point_settings enable row level security;
alter table public.point_reasons  enable row level security;
alter table public.point_ledger   enable row level security;
revoke all on public.point_settings, public.point_reasons, public.point_ledger from anon, authenticated;

-- 管理者（本部）は、ポイントの付与も「編集」（0425 と同じ方針）
update public.role_permission_defaults set level = 'E' where role = 'company_admin' and feature = 'points_grant' and level <> 'E';

-- 今月（日本時間）の付与の合計（取り消しを引いたもの）
create or replace function public.points_used_this_month(p_company uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(l.points), 0)::int from public.point_ledger l
   where l.company_id = p_company and l.created_at >= (date_trunc('month', now() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo');
$$;

-- 設定と、理由のプリセット、今月の使用額
create or replace function public.company_points_settings() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); s public.point_settings;
begin
  if v_company is null or not (public.app_perm_ok('points_grant', 'view') or public.app_perm_ok('points_budget', 'view')) then
    raise exception 'ポイントを見る権限がありません';
  end if;
  select * into s from public.point_settings where company_id = v_company;
  return jsonb_build_object(
    'monthly_budget', s.monthly_budget, 'expiry_months', coalesce(s.expiry_months, 12),
    'used_this_month', public.points_used_this_month(v_company),
    'can_grant', public.app_perm_ok('points_grant', 'edit'), 'can_configure', public.app_perm_ok('points_budget', 'edit'),
    'reasons', coalesce((select jsonb_agg(jsonb_build_object('label', r.label, 'points', r.points) order by r.sort, r.label) from public.point_reasons r where r.company_id = v_company), '[]'::jsonb));
end $$;

create or replace function public.company_points_set_settings(p_monthly_budget int, p_expiry_months int, p_reasons jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); r jsonb; i int := 0;
begin
  if v_company is null or not public.app_perm_ok('points_budget', 'edit') then raise exception 'ポイントの予算・理由を変える権限がありません'; end if;
  if p_monthly_budget is not null and p_monthly_budget < 0 then raise exception '月の予算は0以上にしてください'; end if;
  if p_expiry_months is null or p_expiry_months not between 1 and 60 then raise exception '期限は1〜60か月にしてください'; end if;
  insert into public.point_settings(company_id, monthly_budget, expiry_months, updated_at) values (v_company, p_monthly_budget, p_expiry_months, now())
  on conflict (company_id) do update set monthly_budget = excluded.monthly_budget, expiry_months = excluded.expiry_months, updated_at = now();
  if p_reasons is not null then
    if jsonb_typeof(p_reasons) <> 'array' or jsonb_array_length(p_reasons) > 30 then raise exception '理由は30件までです'; end if;
    delete from public.point_reasons where company_id = v_company;
    for r in select * from jsonb_array_elements(p_reasons) loop
      if coalesce(trim(r->>'label'), '') = '' or coalesce((r->>'points')::int, 0) not between 1 and 1000 then raise exception '理由の名前と、1〜1000のポイントを入れてください'; end if;
      insert into public.point_reasons(company_id, label, points, sort) values (v_company, trim(r->>'label'), (r->>'points')::int, i) on conflict (company_id, label) do nothing;
      i := i + 1;
    end loop;
  end if;
end $$;

-- 勤務員ごとの残高（期限内の付与 − 取り消し）
create or replace function public.company_points_overview()
returns table (staff_id uuid, staff_no text, name text, balance int, granted_this_month int)
language sql stable security definer set search_path = public as $$
  select s.id, s.staff_no::text, s.name::text,
         coalesce(sum(l.points) filter (where l.expires_at is null or l.expires_at > now()), 0)::int,
         coalesce(sum(l.points) filter (where l.created_at >= (date_trunc('month', now() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo')), 0)::int
    from public.staff s left join public.point_ledger l on l.staff_id = s.id
   where s.company_id = public.app_company_id() and coalesce(s.is_active, true) and public.app_perm_staff_ok('points_grant', 'view', s.id)
   group by s.id, s.staff_no, s.name
   order by s.staff_no;
$$;

create or replace function public.company_points_ledger(p_staff uuid default null, p_limit int default 100)
returns table (id uuid, staff_id uuid, staff_no text, name text, points int, kind text, reason text, granted_label text, created_at timestamptz, expires_at timestamptz, cancelled boolean)
language sql stable security definer set search_path = public as $$
  select l.id, l.staff_id, s.staff_no::text, s.name::text, l.points, l.kind, l.reason, l.granted_label, l.created_at, l.expires_at,
         exists (select 1 from public.point_ledger c where c.cancels = l.id)
    from public.point_ledger l join public.staff s on s.id = l.staff_id
   where l.company_id = public.app_company_id() and (p_staff is null or l.staff_id = p_staff) and public.app_perm_staff_ok('points_grant', 'view', l.staff_id)
   order by l.created_at desc limit least(greatest(coalesce(p_limit, 100), 1), 500);
$$;

create or replace function public.company_points_grant(p_staff uuid, p_points int, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); s public.point_settings; v_id uuid;
begin
  if v_company is null or not public.app_perm_staff_ok('points_grant', 'edit', p_staff) then raise exception 'この勤務員にポイントを付与する権限がありません'; end if;
  if p_points is null or p_points not between 1 and 1000 then raise exception '付与は1〜1000ポイントにしてください'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception '理由を入れてください'; end if;
  perform 1 from public.companies where id = v_company for update;   -- 同時の付与で予算を超えないよう、会社の行で順番待ち
  select * into s from public.point_settings where company_id = v_company;
  if s.monthly_budget is not null and public.points_used_this_month(v_company) + p_points > s.monthly_budget then
    raise exception '今月の予算（%ポイント）を超えるため付与できません（今月の使用 %ポイント）', s.monthly_budget, public.points_used_this_month(v_company);
  end if;
  insert into public.point_ledger(company_id, staff_id, points, kind, reason, granted_by, granted_label, expires_at)
  values (v_company, p_staff, p_points, 'grant', trim(p_reason), auth.uid(), public.app_actor_label(), now() + make_interval(months => coalesce(s.expiry_months, 12)))
  returning id into v_id;
  return v_id;
end $$;

-- 誤って付与したポイントの取り消し（元の行は残し、打ち消しの行を足す）
create or replace function public.company_points_cancel(p_ledger_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); l public.point_ledger;
begin
  select * into l from public.point_ledger where id = p_ledger_id and company_id = v_company and kind = 'grant';
  if not found or not public.app_perm_staff_ok('points_grant', 'edit', l.staff_id) then raise exception '取り消せる付与が見つかりません'; end if;
  begin
    insert into public.point_ledger(company_id, staff_id, points, kind, reason, cancels, granted_by, granted_label)
    values (v_company, l.staff_id, -l.points, 'cancel', '取り消し：' || l.reason, l.id, auth.uid(), public.app_actor_label());
  exception when unique_violation then raise exception 'この付与は、すでに取り消されています'; end;
end $$;

revoke all on function public.points_used_this_month(uuid) from public, anon, authenticated;
revoke all on function public.company_points_settings() from public, anon;
revoke all on function public.company_points_set_settings(int,int,jsonb) from public, anon;
revoke all on function public.company_points_overview() from public, anon;
revoke all on function public.company_points_ledger(uuid,int) from public, anon;
revoke all on function public.company_points_grant(uuid,int,text) from public, anon;
revoke all on function public.company_points_cancel(uuid) from public, anon;
grant execute on function public.company_points_settings() to authenticated;
grant execute on function public.company_points_set_settings(int,int,jsonb) to authenticated;
grant execute on function public.company_points_overview() to authenticated;
grant execute on function public.company_points_ledger(uuid,int) to authenticated;
grant execute on function public.company_points_grant(uuid,int,text) to authenticated;
grant execute on function public.company_points_cancel(uuid) to authenticated;
