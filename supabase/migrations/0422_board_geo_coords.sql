-- 0422_board_geo_coords.sql — 上下番ボードの報告に、位置（緯度・経度・誤差）を含める（管理コンソールで地図を開くため）
--   0413 の jyoban_board_json に geo_lat / geo_lng / geo_accuracy_m を足すだけ。ほかは変えない。
--   位置が入るのは、位置確認の対象（geo_status がある）の上番・下番の報告だけ。見られる人は、これまでの一覧と同じ（本社・管制・現場PC）。
-- 安全・冪等: create or replace のみ（権限は 0413 のまま）。依存: 0412, 0413。

create or replace function public.jyoban_board_json(p_company_id uuid, p_site_ids uuid[], p_date date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'date', p_date,
    'now_local', to_char(public.jyoban_now_local(), 'YYYY-MM-DD"T"HH24:MI'),
    'sites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'code', s.code,
        'slots', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', j.id, 'site_id', j.site_id, 'name', j.name, 'work_start', j.work_start, 'work_end', j.work_end,
            'departure_required', j.departure_required, 'departure_due', j.departure_due,
            'onduty_required', j.onduty_required, 'onduty_due', j.onduty_due,
            'wakeup_required', coalesce(j.wakeup_required, false), 'wakeup_due', j.wakeup_due,
            'offduty_required', coalesce(j.offduty_required, false), 'offduty_due', j.offduty_due,
            'grace_min', j.grace_min, 'weekdays', to_jsonb(j.weekdays), 'is_active', j.is_active,
            'required_by_dow', to_jsonb(j.required_by_dow),
            'roster', coalesce((
              select jsonb_agg(jsonb_build_object('staff_no', st.staff_no, 'name', st.name, 'phone', st.phone) order by st.staff_no)
                from public.jyoban_slot_staff ss join public.staff st on st.id = ss.staff_id
               where ss.slot_id = j.id and coalesce(st.is_active, true)), '[]'::jsonb),
            'ack', (
              select jsonb_build_object('at', to_char(a.created_at at time zone 'Asia/Tokyo', 'YYYY-MM-DD"T"HH24:MI'),
                                        'memo', a.memo, 'by', coalesce(a.acked_label, '本社'))
                from public.jyoban_acks a where a.slot_id = j.id and a.work_date = p_date),
            'reports', coalesce((
              select jsonb_agg(jsonb_build_object(
                'id', r.id, 'type', r.type, 'staff_no', r.staff_no, 'staff_name', r.staff_name,
                'phone', (select st2.phone from public.staff st2 where st2.id = r.staff_id),
                'other_kind', r.other_kind, 'eta', r.eta, 'note', r.note,
                'received_at', to_char(r.received_at at time zone 'Asia/Tokyo', 'YYYY-MM-DD"T"HH24:MI'),
                'voided', r.voided_at is not null, 'void_reason', r.void_reason, 'voided_by', r.voided_by,
                'entered_by', r.entered_by, 'entry_reason', r.entry_reason,
                'geo_status', r.geo_status, 'geo_distance_m', r.geo_distance_m,
                'geo_lat', r.geo_lat, 'geo_lng', r.geo_lng, 'geo_accuracy_m', r.geo_accuracy_m) order by r.received_at)
                from public.jyoban_reports r where r.slot_id = j.id and r.work_date = p_date), '[]'::jsonb)
          ) order by j.sort_order, j.work_start, j.name)
            from public.jyoban_slots j where j.site_id = s.id and j.is_active), '[]'::jsonb)
      ) order by s.name)
        from public.sites s
       where s.company_id = p_company_id and (p_site_ids is null or s.id = any(p_site_ids))), '[]'::jsonb));
$$;
