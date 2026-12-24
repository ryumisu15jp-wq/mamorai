-- 0428: 勤務員アプリのポイント（本人の残高と履歴）。端末の本人登録（device secret）で本人だけが見える。
--   あわせて 0426 の取り消しを直す: 取り消しの行は、元の付与と同じ期限を持つ（期限切れの付与を取り消しても、残高から二重に引かれない）。追加のみ・冪等。
create or replace function public.company_points_cancel(p_ledger_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); l public.point_ledger;
begin
  select * into l from public.point_ledger where id = p_ledger_id and company_id = v_company and kind = 'grant';
  if not found or not public.app_perm_staff_ok('points_grant', 'edit', l.staff_id) then raise exception '取り消せる付与が見つかりません'; end if;
  begin
    insert into public.point_ledger(company_id, staff_id, points, kind, reason, cancels, granted_by, granted_label, expires_at)
    values (v_company, l.staff_id, -l.points, 'cancel', '取り消し：' || l.reason, l.id, auth.uid(), public.app_actor_label(), l.expires_at);
  exception when unique_violation then raise exception 'この付与は、すでに取り消されています'; end;
end $$;
-- すでにある取り消しの行にも、元の付与の期限をそろえる（0426 のあとに作られた分）
update public.point_ledger c set expires_at = g.expires_at
  from public.point_ledger g where c.cancels = g.id and c.kind = 'cancel' and c.expires_at is distinct from g.expires_at;

-- 本人の残高・今月の付与・いちばん近い期限・直近の履歴（50件）。付与した人の名前は出さない
create or replace function public.worker_points_summary(p_device_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w record; v_month timestamptz := (date_trunc('month', now() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo');
begin
  select * into w from public.worker_by_device(p_device_secret);
  return jsonb_build_object(
    'balance', coalesce((select sum(l.points) from public.point_ledger l where l.staff_id = w.staff_id and (l.expires_at is null or l.expires_at > now())), 0),
    'granted_this_month', coalesce((select sum(l.points) from public.point_ledger l where l.staff_id = w.staff_id and l.created_at >= v_month and l.points > 0), 0),
    'next_expiry', (select min(g.expires_at) from public.point_ledger g
                     where g.staff_id = w.staff_id and g.kind = 'grant' and g.expires_at > now()
                       and not exists (select 1 from public.point_ledger c where c.cancels = g.id)),
    'entries', coalesce((select jsonb_agg(e order by e.at desc) from (
        select l.created_at as at, l.points, l.kind, l.reason, l.expires_at
          from public.point_ledger l where l.staff_id = w.staff_id order by l.created_at desc limit 50) e), '[]'::jsonb));
end $$;
revoke all on function public.worker_points_summary(text) from public;
grant execute on function public.worker_points_summary(text) to anon, authenticated;
