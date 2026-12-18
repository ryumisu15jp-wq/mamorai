-- 0420_correction_approvals: 上下番の訂正の依頼の「確認」と「承認」（現場責任者 → 本社）
-- 依存: 0419（jyoban_correction_requests）、0413（jyoban_do_void / jyoban_do_add / app_actor_label）、0414（app_can_view_staff）、0418（app_has_role）、0411（sitepc_resolve）。追加のみ・冪等。
--
-- 流れ（勤務員の依頼 → 現場責任者が確認 → 本社が承認）
--   ・現場責任者の確認: 現場PC（自現場）／支店（担当現場）／本社PC・管理者。確認すると「本社の確認待ち」になる。差し戻しは理由が必須
--   ・本社の承認: 本社PC・管理者だけ。承認すると、元の記録に「取り消し」を付け、新しい記録を足す（記録は消さない。0413 の取消・後から登録と同じ仕組みで、誰がいつ直したかが残る）
--   ・どちらかの確認で差し戻すと、依頼は「差し戻し」になり、理由が勤務員の画面に届く
--   ・承認のとき、勤務枠が特定できなければエラー（勤務枠を選んで承認するか、現場の画面から「後から登録」）
--   ・氏名などの実データはコード・テスト・ログに書かない

-- ── 1) 確認・承認の中身（内部。直接は呼べない）─────────────────────────
create or replace function public.jyoban_correction_decide_core(
  p_id uuid, p_stage text, p_ok boolean, p_note text, p_kind text, p_user uuid, p_label text, p_slot uuid
) returns void language plpgsql security definer set search_path = public as $$
declare r public.jyoban_correction_requests; v_note text := nullif(btrim(coalesce(p_note, '')), '');
        v_rep public.jyoban_reports; v_slot uuid; v_staff public.staff; v_dow int; n int; v_reason text;
begin
  select * into r from public.jyoban_correction_requests where id = p_id for update;
  if r.id is null then raise exception '依頼が見つかりません'; end if;
  if v_note is not null and char_length(v_note) > 300 then raise exception 'コメントは300文字までです'; end if;
  if p_stage = 'lead' then
    if r.status <> 'pending_lead' then raise exception 'この依頼は、現場責任者の確認待ちではありません'; end if;
    if p_ok then
      update public.jyoban_correction_requests set status = 'pending_hq', lead_by = p_label, lead_at = now(), lead_note = v_note where id = r.id;
    else
      if v_note is null then raise exception '差し戻しの理由を入力してください'; end if;
      update public.jyoban_correction_requests set status = 'rejected', lead_by = p_label, lead_at = now(), lead_note = v_note where id = r.id;
    end if;
  elsif p_stage = 'hq' then
    if r.status <> 'pending_hq' then raise exception 'この依頼は、本社の確認待ちではありません'; end if;
    if not p_ok then
      if v_note is null then raise exception '差し戻しの理由を入力してください'; end if;
      update public.jyoban_correction_requests set status = 'rejected', hq_by = p_label, hq_at = now(), hq_note = v_note where id = r.id;
    else
      select * into v_staff from public.staff where id = r.staff_id;
      -- いまの記録（あれば）
      select * into v_rep from public.jyoban_reports x
       where x.company_id = r.company_id and x.work_date = r.work_date and x.type = r.type and x.voided_at is null
         and (x.staff_id = r.staff_id or (x.staff_id is null and x.staff_no = v_staff.staff_no))
       order by x.received_at limit 1;
      -- 勤務枠: 指定 → 依頼 → いまの記録 → 同じ日の別の記録 → 現場の勤務枠が1つだけならそれ
      v_slot := coalesce(p_slot, r.slot_id, v_rep.slot_id);
      if v_slot is null then
        select x.slot_id into v_slot from public.jyoban_reports x
         where x.company_id = r.company_id and x.work_date = r.work_date and x.staff_id = r.staff_id and x.voided_at is null and x.slot_id is not null limit 1;
      end if;
      if v_slot is null then
        v_dow := extract(dow from r.work_date)::int;
        select count(*), (array_agg(s.id))[1] into n, v_slot from public.jyoban_slots s
         where s.site_id = r.site_id and coalesce(s.is_active, true) and (s.weekdays is null or v_dow = any(s.weekdays));
        if n <> 1 then raise exception '勤務枠を特定できません。勤務枠を選んで承認するか、現場の画面から「後から登録」してください'; end if;
      end if;
      v_reason := left('訂正の承認：' || r.reason, 200);
      if v_rep.id is not null then perform public.jyoban_do_void(v_rep.id, v_reason, p_kind, p_user, p_label); end if;
      perform public.jyoban_do_add(v_slot, r.work_date, r.type, v_staff.staff_no, r.requested_hm, v_reason, p_kind, p_user, p_label);
      update public.jyoban_correction_requests set status = 'approved', hq_by = p_label, hq_at = now(), hq_note = v_note, slot_id = v_slot where id = r.id;
    end if;
  else
    raise exception '確認の段階が正しくありません';
  end if;
end $$;

-- 一覧の1行（本社・現場PC共通）
create or replace function public.jyoban_correction_json(r public.jyoban_correction_requests) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', r.id, 'staff_no', s.staff_no, 'name', s.name, 'site_name', st.name, 'work_date', r.work_date, 'type', r.type,
    'current_hm', r.current_hm, 'requested_hm', r.requested_hm, 'reason', r.reason, 'status', r.status, 'created_at', r.created_at,
    'lead_by', r.lead_by, 'lead_at', r.lead_at, 'lead_note', r.lead_note, 'hq_by', r.hq_by, 'hq_at', r.hq_at, 'hq_note', r.hq_note)
    from public.staff s left join public.sites st on st.id = r.site_id where s.id = r.staff_id;
$$;

-- ── 2) 本社PC・管理者・支店 ──────────────────────────────────────────
-- p_view: 'open'=確認待ち（現場責任者・本社） / 'recent'=直近30日の処理済み
create or replace function public.company_corrections_list(p_view text default 'open') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); v_hq boolean := public.app_has_role(array['company_admin', 'hq_operator']);
begin
  if v_company is null then raise exception '権限がありません'; end if;
  return coalesce((
    select jsonb_agg(public.jyoban_correction_json(c) || jsonb_build_object('can_lead', c.status = 'pending_lead', 'can_hq', v_hq and c.status = 'pending_hq')
                     order by c.created_at)
      from public.jyoban_correction_requests c
     where c.company_id = v_company and public.app_can_view_staff(c.staff_id)
       and ((p_view = 'recent' and c.status in ('approved', 'rejected') and coalesce(c.hq_at, c.lead_at, c.created_at) > now() - interval '30 days')
         or (p_view <> 'recent' and c.status in ('pending_lead', 'pending_hq')))), '[]'::jsonb);
end $$;

-- p_stage: 'lead'（現場責任者の確認）／'hq'（本社の承認）。承認の p_slot_id は、勤務枠を特定できないときだけ指定する
create or replace function public.company_correction_decide(p_id uuid, p_stage text, p_ok boolean, p_note text default null, p_slot_id uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.jyoban_correction_requests;
begin
  select * into r from public.jyoban_correction_requests where id = p_id and company_id = public.app_company_id();
  if r.id is null or not public.app_can_view_staff(r.staff_id) then raise exception '確認できる依頼ではありません'; end if;
  if p_stage = 'hq' and not public.app_has_role(array['company_admin', 'hq_operator']) then raise exception '本社の承認は、本社・管理者だけです'; end if;
  perform public.jyoban_correction_decide_core(p_id, p_stage, p_ok, p_note, 'company', auth.uid(), public.app_actor_label(), p_slot_id);
end $$;

-- ── 3) 現場PC（現場責任者の確認だけ。自現場の勤務員の依頼）────────────────
create or replace function public.sitepc_corrections_list(p_session text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select * into v from public.sitepc_resolve(p_session);
  return coalesce((
    select jsonb_agg(public.jyoban_correction_json(c) || jsonb_build_object('can_lead', c.status = 'pending_lead', 'can_hq', false) order by c.created_at)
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
  select * into r from public.jyoban_correction_requests c
   where c.id = p_id and c.company_id = v.company_id
     and (c.site_id = v.site_id or exists (select 1 from public.staff_sites ss where ss.staff_id = c.staff_id and ss.site_id = v.site_id));
  if r.id is null then raise exception 'この現場の依頼ではありません'; end if;
  perform public.jyoban_correction_decide_core(p_id, 'lead', p_ok, p_note, 'sitepc', null,
    '現場PC（' || coalesce((select s.name from public.sites s where s.id = v.site_id), '') || '）', null);
end $$;

-- ── 4) 権限 ──────────────────────────────────────────────────────
revoke all on function public.jyoban_correction_decide_core(uuid,text,boolean,text,text,uuid,text,uuid) from public, anon, authenticated;
revoke all on function public.jyoban_correction_json(public.jyoban_correction_requests) from public, anon, authenticated;
revoke all on function public.company_corrections_list(text) from public, anon;
revoke all on function public.company_correction_decide(uuid,text,boolean,text,uuid) from public, anon;
revoke all on function public.sitepc_corrections_list(text) from public;
revoke all on function public.sitepc_correction_lead(text,uuid,boolean,text) from public;
grant execute on function public.company_corrections_list(text) to authenticated;
grant execute on function public.company_correction_decide(uuid,text,boolean,text,uuid) to authenticated;
grant execute on function public.sitepc_corrections_list(text) to anon, authenticated;
grant execute on function public.sitepc_correction_lead(text,uuid,boolean,text) to anon, authenticated;
