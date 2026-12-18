-- 0419_worker_attendance_requests: 勤務員アプリの「勤怠カレンダー」と「上下番の訂正の依頼」
-- 依存: 0406〜0413（jyoban_reports / jyoban_slots / sites）、0411（worker_by_device）、0400〜0402（leave_requests）。追加のみ・冪等。
--
-- 方針
--   ・カレンダー: 本人の上下番の記録（取り消されていないもの）と、承認済みの休暇、訂正の依頼中の日を、月ごとに返す（読み取りだけ。本人の分だけ）
--   ・訂正の依頼: 本人が「いまの記録」と「直したい時刻」と理由を送る → 現場責任者が確認 → 本社が確認 → 承認で、元の記録に「取り消し」を付け、新しい記録を足す
--       （記録は消さない。この承認と反映は PC の「申請・訂正の承認」で作る。ここでは本人の依頼・取り下げ・一覧まで）
--   ・本人は記録を消せない（既存の worker_* に取消はない）。依頼するだけ
--   ・氏名・時刻などの実データをコード・テスト・ログに書かない

-- ── 1) 訂正の依頼の表 ─────────────────────────────────────────────
create table if not exists public.jyoban_correction_requests (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id),
  staff_id     uuid not null references public.staff(id) on delete cascade,
  site_id      uuid references public.sites(id),
  slot_id      uuid references public.jyoban_slots(id),
  work_date    date not null,
  type         text not null,
  current_hm   text,                 -- いまの記録の時刻 'HH:MM'（押し忘れなら null）
  requested_hm text not null,        -- 直したい時刻 'HH:MM'
  reason       text not null,
  status       text not null default 'pending_lead',
  lead_by      text,  lead_at timestamptz,  lead_note text,   -- 現場責任者の確認
  hq_by        text,  hq_at   timestamptz,  hq_note   text,   -- 本社の確認
  created_at   timestamptz not null default now(),
  constraint jyoban_corr_type   check (type in ('onduty', 'offduty')),
  constraint jyoban_corr_hm     check ((current_hm is null or current_hm ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') and requested_hm ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  constraint jyoban_corr_reason check (char_length(btrim(reason)) between 1 and 300),
  constraint jyoban_corr_status check (status in ('pending_lead', 'pending_hq', 'approved', 'rejected', 'withdrawn'))
);
create index if not exists jyoban_corr_staff_idx   on public.jyoban_correction_requests(staff_id, work_date);
create index if not exists jyoban_corr_company_idx on public.jyoban_correction_requests(company_id, status, created_at);
-- 同じ日・同じ種類の依頼中は1件
create unique index if not exists jyoban_corr_one_pending
  on public.jyoban_correction_requests(staff_id, work_date, type) where status in ('pending_lead', 'pending_hq');
alter table public.jyoban_correction_requests enable row level security;
revoke all on public.jyoban_correction_requests from anon, authenticated;

-- ── 2) 勤怠カレンダー（本人の月の記録）─────────────────────────────────
-- 返り値: {ym, days:[{date, work, site, slot, onduty, offduty, minutes, leave, fix}]}  記録のある日だけ。時刻は日本時間の 'HH:MM'
create or replace function public.worker_attendance_month(p_device_secret text, p_ym text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w record; v_from date; v_to date;
begin
  select * into w from public.worker_by_device(p_device_secret);
  if p_ym is null or p_ym !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception '年月の形式が正しくありません（例: 2026-12）'; end if;
  v_from := (p_ym || '-01')::date;
  v_to := (v_from + interval '1 month')::date;
  return jsonb_build_object('ym', p_ym, 'days', coalesce((
    with rep as (
      select r.work_date, r.type, r.received_at, r.slot_id, r.site_id
        from public.jyoban_reports r
       where r.company_id = w.company_id and r.voided_at is null and r.type in ('onduty', 'offduty')
         and r.work_date >= v_from and r.work_date < v_to
         and (r.staff_id = w.staff_id or (r.staff_id is null and r.staff_no = w.staff_no))
    ), d as (
      select work_date,
             min(received_at) filter (where type = 'onduty')  as on_at,
             max(received_at) filter (where type = 'offduty') as off_at,
             (array_agg(slot_id order by received_at) filter (where type = 'onduty'))[1] as slot_id,
             (array_agg(site_id order by received_at) filter (where type = 'onduty'))[1] as site_id
        from rep group by work_date
    ), lv as (
      select g::date as work_date
        from public.leave_requests l, generate_series(l.date_from, l.date_to, interval '1 day') g
       where l.company_id = w.company_id and l.staff_no = w.staff_no and l.status = '会社承認'
         and g::date >= v_from and g::date < v_to
    ), fx as (
      select distinct c.work_date from public.jyoban_correction_requests c
       where c.staff_id = w.staff_id and c.status in ('pending_lead', 'pending_hq') and c.work_date >= v_from and c.work_date < v_to
    ), days as (
      select work_date from d union select work_date from lv union select work_date from fx
    )
    select jsonb_agg(jsonb_build_object(
             'date', x.work_date,
             'work', d.on_at is not null,
             'site', st.name, 'slot', sl.name,
             'onduty',  to_char(d.on_at  at time zone 'Asia/Tokyo', 'HH24:MI'),
             'offduty', to_char(d.off_at at time zone 'Asia/Tokyo', 'HH24:MI'),
             'minutes', case when d.on_at is not null and d.off_at is not null and d.off_at > d.on_at
                             then round(extract(epoch from (d.off_at - d.on_at)) / 60)::int end,
             'leave', exists (select 1 from lv where lv.work_date = x.work_date),
             'fix',   exists (select 1 from fx where fx.work_date = x.work_date)
           ) order by x.work_date)
      from days x
      left join d on d.work_date = x.work_date
      left join public.sites st on st.id = d.site_id
      left join public.jyoban_slots sl on sl.id = d.slot_id
  ), '[]'::jsonb));
end $$;

-- ── 3) 訂正の依頼（本人）────────────────────────────────────────────
create or replace function public.worker_correction_submit(
  p_device_secret text, p_work_date date, p_type text, p_requested_hm text, p_reason text
) returns uuid language plpgsql security definer set search_path = public as $$
declare w record; v_today date := (now() at time zone 'Asia/Tokyo')::date; v_cur text; v_slot uuid; v_site uuid; v_id uuid;
begin
  select * into w from public.worker_by_device(p_device_secret);
  if p_type not in ('onduty', 'offduty') then raise exception '訂正できるのは上番と下番です'; end if;
  if p_work_date is null or p_work_date > v_today or p_work_date < v_today - 31 then raise exception '訂正を依頼できるのは、きょうから31日前までの日です'; end if;
  if p_requested_hm is null or p_requested_hm !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception '時刻は「17:35」の形式で入力してください'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) = 0 then raise exception '理由を入力してください'; end if;
  if char_length(p_reason) > 300 then raise exception '理由は300文字までです'; end if;
  -- いまの記録（あれば）と、その勤務枠・現場
  select to_char(r.received_at at time zone 'Asia/Tokyo', 'HH24:MI'), r.slot_id, r.site_id into v_cur, v_slot, v_site
    from public.jyoban_reports r
   where r.company_id = w.company_id and r.work_date = p_work_date and r.type = p_type and r.voided_at is null
     and (r.staff_id = w.staff_id or (r.staff_id is null and r.staff_no = w.staff_no))
   order by r.received_at limit 1;
  if v_site is null then v_site := w.site_id; end if;
  -- 同じ日・同じ種類の依頼中は新しい内容で置き換える
  update public.jyoban_correction_requests set status = 'withdrawn' where staff_id = w.staff_id and work_date = p_work_date and type = p_type and status in ('pending_lead', 'pending_hq');
  insert into public.jyoban_correction_requests(company_id, staff_id, site_id, slot_id, work_date, type, current_hm, requested_hm, reason)
    values (w.company_id, w.staff_id, v_site, v_slot, p_work_date, p_type, v_cur, p_requested_hm, btrim(p_reason)) returning id into v_id;
  return v_id;
end $$;

create or replace function public.worker_correction_withdraw(p_device_secret text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare w record;
begin
  select * into w from public.worker_by_device(p_device_secret);
  update public.jyoban_correction_requests set status = 'withdrawn'
   where id = p_id and staff_id = w.staff_id and status in ('pending_lead', 'pending_hq');
end $$;

-- 本人の依頼の一覧（訂正の依頼：依頼中と、直近60日の処理済み）
create or replace function public.worker_corrections_list(p_device_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w record;
begin
  select * into w from public.worker_by_device(p_device_secret);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', c.id, 'work_date', c.work_date, 'type', c.type, 'current_hm', c.current_hm, 'requested_hm', c.requested_hm,
             'reason', c.reason, 'status', c.status, 'created_at', c.created_at,
             'lead_by', c.lead_by, 'lead_at', c.lead_at, 'hq_by', c.hq_by, 'hq_at', c.hq_at,
             'note', coalesce(c.hq_note, c.lead_note)) order by c.created_at desc)
      from public.jyoban_correction_requests c
     where c.staff_id = w.staff_id and c.status <> 'withdrawn'
       and (c.status in ('pending_lead', 'pending_hq') or c.created_at > now() - interval '60 days')), '[]'::jsonb);
end $$;

-- ── 4) 権限 ──────────────────────────────────────────────────────
revoke all on function public.worker_attendance_month(text,text) from public;
revoke all on function public.worker_correction_submit(text,date,text,text,text) from public;
revoke all on function public.worker_correction_withdraw(text,uuid) from public;
revoke all on function public.worker_corrections_list(text) from public;
grant execute on function public.worker_attendance_month(text,text) to anon, authenticated;
grant execute on function public.worker_correction_submit(text,date,text,text,text) to anon, authenticated;
grant execute on function public.worker_correction_withdraw(text,uuid) to anon, authenticated;
grant execute on function public.worker_corrections_list(text) to anon, authenticated;
