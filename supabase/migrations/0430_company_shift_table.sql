-- 0430: シフト管理表（管理コンソール）。現場×月の勤務表を、会社の画面から作る・保存する。
--   勤務区分（記号・開始・終了・休憩・出勤か）は会社ごとに持つ（shift_patterns）。無い間は既定の区分を返す。
--   勤務表の保存先は、現場PCと同じ shift_snapshots（現場×月で1行）。現場PCの画面・配置予定表は、そのまま読める。
--   権限は『勤務表（shift）』: 見る=V以上、保存=E（担当現場だけのロール(S)は担当現場だけ）。本部も編集（0425 と同じ方針）。
--   依存: 0400（shift_snapshots, shift_hopes, staff_sites）、0421（app_perm_ok）。追加のみ・冪等。
create table if not exists public.shift_patterns (
  company_id uuid not null references public.companies(id),
  key        text not null,
  label      text not null,
  start_hm   text,
  end_hm     text,
  break_min  int not null default 0 check (break_min between 0 and 480),
  working    boolean not null default true,
  sort       int not null default 0,
  primary key (company_id, key)
);
alter table public.shift_patterns enable row level security;
revoke all on public.shift_patterns from anon, authenticated;

update public.role_permission_defaults set level = 'E' where role = 'company_admin' and feature = 'shift' and level <> 'E';

-- 既定の区分（会社が決めるまでの初期値。現場PCの画面と同じ記号）
create or replace function public.shift_default_patterns() returns jsonb
language sql immutable set search_path = public as $$
  select '[
    {"key":"責","label":"責任者","start":"09:00","end":"18:00","break_min":60,"working":true},
    {"key":"日A","label":"日勤A","start":"08:00","end":"17:00","break_min":60,"working":true},
    {"key":"日B","label":"日勤B","start":"09:00","end":"18:00","break_min":60,"working":true},
    {"key":"日C","label":"日勤C","start":"10:00","end":"19:00","break_min":60,"working":true},
    {"key":"夜A","label":"夜勤A","start":"21:00","end":"09:00","break_min":120,"working":true},
    {"key":"夜B","label":"夜勤B","start":"22:00","end":"08:00","break_min":120,"working":true},
    {"key":"当","label":"当務","start":"08:00","end":"09:00","break_min":180,"working":true},
    {"key":"研","label":"研修","start":"09:00","end":"17:00","break_min":60,"working":true},
    {"key":"明","label":"明休","start":"","end":"","break_min":0,"working":false},
    {"key":"休","label":"公休","start":"","end":"","break_min":0,"working":false},
    {"key":"有","label":"有給","start":"","end":"","break_min":0,"working":false},
    {"key":"×","label":"不可","start":"","end":"","break_min":0,"working":false}
  ]'::jsonb;
$$;

create or replace function public.shift_company_patterns(p_company uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_agg(jsonb_build_object('key', key, 'label', label, 'start', coalesce(start_hm, ''), 'end', coalesce(end_hm, ''), 'break_min', break_min, 'working', working) order by sort, key)
       from public.shift_patterns where company_id = p_company),
    public.shift_default_patterns());
$$;

-- 現場×月: 区分・名簿・勤務表・勤務員の希望をまとめて返す
create or replace function public.company_shift_load(p_site uuid, p_ym text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); snap record;
begin
  if p_ym is null or p_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception '対象月が正しくありません'; end if;
  if v_company is null or not public.app_perm_ok('shift', 'view', p_site) then raise exception '勤務表を見る権限がありません'; end if;
  select * into snap from public.shift_snapshots where site_id = p_site and ym = p_ym;
  return jsonb_build_object(
    'can_edit', public.app_perm_ok('shift', 'edit', p_site),
    'patterns', public.shift_company_patterns(v_company),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('no', s.staff_no, 'name', s.name) order by s.staff_no)
                         from public.staff s
                        where s.company_id = v_company and coalesce(s.is_active, true)
                          and (s.site_id = p_site or exists (select 1 from public.staff_sites ss where ss.staff_id = s.id and ss.site_id = p_site))), '[]'::jsonb),
    'grid', coalesce(snap.grid, '{}'::jsonb),
    'hopes', coalesce((select jsonb_agg(jsonb_build_object('staff_no', h.staff_no, 'days', coalesce(h.hopes, '{}'::jsonb), 'note', h.note))
                         from public.shift_hopes h where h.site_id = p_site and h.ym = p_ym), '[]'::jsonb));
end $$;

-- 勤務表の保存（現場×月で上書き）。区分キーは、会社の区分（または空）だけ
create or replace function public.company_shift_save(p_site uuid, p_ym text, p_grid jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); v_days int; v_keys text[]; v_clean jsonb := '{}'::jsonb; v_roster jsonb; r record; cell text; i int; row_ jsonb;
begin
  if p_ym is null or p_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception '対象月が正しくありません'; end if;
  if v_company is null or not public.app_perm_ok('shift', 'edit', p_site) then raise exception '勤務表を保存する権限がありません'; end if;
  if p_grid is null or jsonb_typeof(p_grid) <> 'object' then raise exception '勤務表の形が正しくありません'; end if;
  v_days := extract(day from (date_trunc('month', (p_ym || '-01')::date) + interval '1 month - 1 day'))::int;
  select coalesce(array_agg(x->>'key'), '{}') into v_keys from jsonb_array_elements(public.shift_company_patterns(v_company)) x;
  select coalesce(jsonb_agg(jsonb_build_object('no', s.staff_no, 'name', s.name) order by s.staff_no), '[]'::jsonb) into v_roster
    from public.staff s where s.company_id = v_company and coalesce(s.is_active, true)
     and (s.site_id = p_site or exists (select 1 from public.staff_sites ss where ss.staff_id = s.id and ss.site_id = p_site));
  for r in select * from jsonb_each(p_grid) loop
    if not exists (select 1 from jsonb_array_elements(v_roster) x where x->>'no' = r.key) then continue; end if;   -- 名簿にない人は保存しない
    if jsonb_typeof(r.value) <> 'array' or jsonb_array_length(r.value) > v_days then raise exception '勤務表の日数が月の日数を超えています'; end if;
    row_ := '[]'::jsonb;
    for i in 0 .. v_days - 1 loop
      cell := coalesce(r.value->>i, '');
      if cell <> '' and not (cell = any(v_keys)) then raise exception '勤務区分「%」は登録されていません', cell; end if;
      row_ := row_ || to_jsonb(cell);
    end loop;
    v_clean := v_clean || jsonb_build_object(r.key, row_);
  end loop;
  insert into public.shift_snapshots(company_id, site_id, ym, staff, grid, saved_at)
  values (v_company, p_site, p_ym, v_roster, v_clean, (now() at time zone 'Asia/Tokyo')::date)
  on conflict (site_id, ym) do update set staff = excluded.staff, grid = excluded.grid, saved_at = excluded.saved_at;
end $$;

-- 区分の設定（会社全体）。全部入れ替え。使っている区分を消しても、保存済みの勤務表は変わらない（次の保存で「未登録」になる）
create or replace function public.company_shift_set_patterns(p_patterns jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); e jsonb; i int := 0; seen text[] := '{}'; k text; s text; en text;
begin
  if v_company is null or not public.app_perm_ok('shift', 'edit') then raise exception '勤務区分を変更する権限がありません'; end if;
  if p_patterns is null or jsonb_typeof(p_patterns) <> 'array' or jsonb_array_length(p_patterns) not between 1 and 40 then raise exception '勤務区分は、1〜40件で入れてください'; end if;
  delete from public.shift_patterns where company_id = v_company;
  for e in select * from jsonb_array_elements(p_patterns) loop
    k := btrim(coalesce(e->>'key', ''));
    if k = '' or char_length(k) > 3 then raise exception '記号は、1〜3文字で入れてください'; end if;
    if k = any(seen) then raise exception '記号「%」が重なっています', k; end if;
    seen := seen || k;
    if coalesce(btrim(e->>'label'), '') = '' or char_length(e->>'label') > 20 then raise exception '区分の名前は、1〜20文字で入れてください'; end if;
    s := coalesce(e->>'start', ''); en := coalesce(e->>'end', '');
    if coalesce((e->>'working')::boolean, true) then
      if s !~ '^([01]\d|2[0-3]):[0-5]\d$' or en !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception '「%」は、開始・終了を HH:MM で入れてください', k; end if;
    end if;
    insert into public.shift_patterns(company_id, key, label, start_hm, end_hm, break_min, working, sort)
    values (v_company, k, btrim(e->>'label'), nullif(s, ''), nullif(en, ''), coalesce((e->>'break_min')::int, 0), coalesce((e->>'working')::boolean, true), i);
    i := i + 1;
  end loop;
end $$;

revoke all on function public.shift_default_patterns() from public, anon, authenticated;
revoke all on function public.shift_company_patterns(uuid) from public, anon, authenticated;
revoke all on function public.company_shift_load(uuid,text) from public, anon;
revoke all on function public.company_shift_save(uuid,text,jsonb) from public, anon;
revoke all on function public.company_shift_set_patterns(jsonb) from public, anon;
grant execute on function public.company_shift_load(uuid,text) to authenticated;
grant execute on function public.company_shift_save(uuid,text,jsonb) to authenticated;
grant execute on function public.company_shift_set_patterns(jsonb) to authenticated;
