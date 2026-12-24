-- 0431: 勤務カレンダーと勤務希望を1つに。勤務員のカレンダーに、公開された勤務表（予定）と、自分の希望を出す。
--   勤務表は、会社が「公開」するまで勤務員には見えない（作成中の勤務表を見せない）。公開後の修正は、すぐ反映される。
--   worker_shift_month … 本人の、その月の予定（公開済みの勤務表の自分の行）・勤務区分・出した希望。他人の行は返さない。
--   依存: 0430（shift_company_patterns, company_shift_*）、0411（worker_by_device, worker_pick_site, shift_hopes）。追加のみ・冪等。
alter table public.shift_snapshots add column if not exists published boolean default false;

-- 勤務表の読み出しに、公開の状態を足す（0430 の置き換え）
create or replace function public.company_shift_load(p_site uuid, p_ym text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); snap record;
begin
  if p_ym is null or p_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception '対象月が正しくありません'; end if;
  if v_company is null or not public.app_perm_ok('shift', 'view', p_site) then raise exception '勤務表を見る権限がありません'; end if;
  select * into snap from public.shift_snapshots where site_id = p_site and ym = p_ym;
  return jsonb_build_object(
    'can_edit', public.app_perm_ok('shift', 'edit', p_site),
    'published', coalesce(snap.published, false),
    'patterns', public.shift_company_patterns(v_company),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('no', s.staff_no, 'name', s.name) order by s.staff_no)
                         from public.staff s
                        where s.company_id = v_company and coalesce(s.is_active, true)
                          and (s.site_id = p_site or exists (select 1 from public.staff_sites ss where ss.staff_id = s.id and ss.site_id = p_site))), '[]'::jsonb),
    'grid', coalesce(snap.grid, '{}'::jsonb),
    'hopes', coalesce((select jsonb_agg(jsonb_build_object('staff_no', h.staff_no, 'days', coalesce(h.hopes, '{}'::jsonb), 'note', h.note))
                         from public.shift_hopes h where h.site_id = p_site and h.ym = p_ym), '[]'::jsonb));
end $$;

create or replace function public.company_shift_set_published(p_site uuid, p_ym text, p_published boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_company_id();
begin
  if p_ym is null or p_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception '対象月が正しくありません'; end if;
  if v_company is null or not public.app_perm_ok('shift', 'edit', p_site) then raise exception '勤務表を公開する権限がありません'; end if;
  update public.shift_snapshots set published = coalesce(p_published, false) where site_id = p_site and ym = p_ym and company_id = v_company;
  if not found then raise exception '先に勤務表を保存してください'; end if;
end $$;

create or replace function public.worker_shift_month(p_device_secret text, p_ym text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w record; r record; v_days jsonb := '{}'::jsonb; v_row jsonb; i int; v_key text; v_hope record; v_site uuid;
begin
  select * into w from public.worker_by_device(p_device_secret);
  if p_ym is null or p_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception '対象月が正しくありません'; end if;
  for r in
    select sn.grid, s.name as site_name
      from public.shift_snapshots sn join public.sites s on s.id = sn.site_id
     where sn.company_id = w.company_id and sn.ym = p_ym and coalesce(sn.published, false)
       and (sn.site_id = w.site_id or exists (select 1 from public.staff_sites ss where ss.staff_id = w.staff_id and ss.site_id = sn.site_id))
     order by s.name
  loop
    v_row := r.grid -> w.staff_no;
    if v_row is null or jsonb_typeof(v_row) <> 'array' then continue; end if;
    for i in 0 .. jsonb_array_length(v_row) - 1 loop
      v_key := coalesce(v_row->>i, '');
      if v_key <> '' and not (v_days ? (i + 1)::text) then
        v_days := v_days || jsonb_build_object((i + 1)::text, jsonb_build_object('key', v_key, 'site', r.site_name));
      end if;
    end loop;
  end loop;
  v_site := public.worker_pick_site(w.staff_id, w.company_id, w.site_id, null);
  select h.hopes, h.note, h.submitted_at into v_hope from public.shift_hopes h where h.site_id = v_site and h.staff_no = w.staff_no and h.ym = p_ym;
  return jsonb_build_object(
    'patterns', public.shift_company_patterns(w.company_id),
    'days', v_days,
    'hope', case when v_hope.hopes is null then null else jsonb_build_object('days', v_hope.hopes, 'note', v_hope.note, 'submitted_at', v_hope.submitted_at) end);
end $$;

revoke all on function public.company_shift_load(uuid,text) from public, anon;
revoke all on function public.company_shift_set_published(uuid,text,boolean) from public, anon;
revoke all on function public.worker_shift_month(text,text) from public;
grant execute on function public.company_shift_load(uuid,text) to authenticated;
grant execute on function public.company_shift_set_published(uuid,text,boolean) to authenticated;
grant execute on function public.worker_shift_month(text,text) to anon, authenticated;
