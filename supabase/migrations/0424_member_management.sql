-- 0424: PCにログインできる社員の追加・管理を、本部（company_admin）に加えて本社（hq_operator）にも許可する（追加のみ・冪等）
--   ・本部: すべてのロールを追加・変更・外せる（0411 と同じ）
--   ・本社: 本部以外のロール（本社・管制・教育部）を追加・変更・外せる。本部の作成・変更・削除はできない（権限の引き上げ防止）
--   ・アカウント自体（メール・パスワード）の作成は、サーバーの service_role で行い、このDB関数でロールと担当現場を結び付ける

create or replace function public.app_require_member_manager() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_company uuid;
begin
  select p.company_id into v_company from public.app_profiles p
   where p.user_id = auth.uid() and p.role in ('company_admin', 'hq_operator');
  if v_company is null then raise exception 'アカウントを追加・変更できるのは、本部と本社だけです'; end if;
  return v_company;
end $$;

create or replace function public.app_actor_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_profiles p where p.user_id = auth.uid() and p.role = 'company_admin');
$$;

create or replace function public.company_list_members()
returns table(user_id uuid, email text, role text, site_ids uuid[], is_me boolean)
language plpgsql stable security definer set search_path = public, auth as $$
declare v_company uuid := public.app_require_member_manager();
begin
  return query
    select p.user_id, u.email::text, p.role,
           coalesce(array(select a.site_id from public.app_profile_sites a where a.user_id = p.user_id order by a.site_id), '{}'),
           p.user_id = auth.uid()
      from public.app_profiles p left join auth.users u on u.id = p.user_id
     where p.company_id = v_company and p.role <> 'platform_admin'
     order by u.email;
end $$;

create or replace function public.company_add_member(p_email text, p_role text, p_site_ids uuid[] default null)
returns uuid language plpgsql security definer set search_path = public, auth as $$
declare v_company uuid := public.app_require_member_manager(); v_user uuid; v_other uuid;
begin
  if p_role = 'company_admin' and not public.app_actor_is_admin() then
    raise exception '本部のアカウントを追加できるのは本部だけです';
  end if;
  perform public.app_check_member_input(v_company, p_role, p_site_ids);
  select u.id into v_user from auth.users u where lower(u.email) = lower(btrim(p_email));
  if v_user is null then
    raise exception 'このメールのアカウントがありません。先にアカウントを作成してください';
  end if;
  select p.company_id into v_other from public.app_profiles p where p.user_id = v_user;
  if found and v_other is distinct from v_company then raise exception 'このアカウントは他の会社に属しています'; end if;
  if found then raise exception 'このアカウントはすでに自社のメンバーです。ロールの変更を使ってください'; end if;
  insert into public.app_profiles(user_id, role, company_id) values (v_user, p_role, v_company);
  perform public.app_set_member_sites(v_company, v_user, p_role, p_site_ids);
  insert into public.app_role_audit(company_id, actor, target, action, detail)
    values (v_company, auth.uid(), v_user, 'add', jsonb_build_object('role', p_role, 'sites', p_site_ids));
  return v_user;
end $$;

create or replace function public.company_set_member_role(p_user_id uuid, p_role text, p_site_ids uuid[] default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_require_member_manager(); v_old text;
begin
  perform public.app_check_member_input(v_company, p_role, p_site_ids);
  select p.role into v_old from public.app_profiles p where p.user_id = p_user_id and p.company_id = v_company;
  if v_old is null or v_old = 'platform_admin' then raise exception '対象のメンバーが見つかりません'; end if;
  if (v_old = 'company_admin' or p_role = 'company_admin') and not public.app_actor_is_admin() then
    raise exception '本部のアカウントの変更は、本部だけができます';
  end if;
  if p_user_id = auth.uid() and p_role <> v_old then
    raise exception '自分のロールは変えられません（管理者がいなくなるのを防ぐため）';
  end if;
  update public.app_profiles set role = p_role where user_id = p_user_id;
  perform public.app_set_member_sites(v_company, p_user_id, p_role, p_site_ids);
  insert into public.app_role_audit(company_id, actor, target, action, detail)
    values (v_company, auth.uid(), p_user_id, 'set_role', jsonb_build_object('from', v_old, 'to', p_role, 'sites', p_site_ids));
end $$;

create or replace function public.company_remove_member(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_require_member_manager(); v_old text;
begin
  if p_user_id = auth.uid() then raise exception '自分は外せません'; end if;
  select p.role into v_old from public.app_profiles p where p.user_id = p_user_id and p.company_id = v_company;
  if v_old is null or v_old = 'platform_admin' then raise exception '対象のメンバーが見つかりません'; end if;
  if v_old = 'company_admin' and not public.app_actor_is_admin() then
    raise exception '本部のアカウントを外せるのは本部だけです';
  end if;
  delete from public.app_profile_sites where user_id = p_user_id;
  delete from public.app_profiles where user_id = p_user_id;
  insert into public.app_role_audit(company_id, actor, target, action, detail)
    values (v_company, auth.uid(), p_user_id, 'remove', jsonb_build_object('role', v_old));
end $$;

revoke all on function public.app_require_member_manager() from public, anon, authenticated;
revoke all on function public.app_actor_is_admin()         from public, anon, authenticated;
revoke all on function public.company_list_members()                       from public, anon;
revoke all on function public.company_add_member(text, text, uuid[])       from public, anon;
revoke all on function public.company_set_member_role(uuid, text, uuid[])  from public, anon;
revoke all on function public.company_remove_member(uuid)                  from public, anon;
grant execute on function public.company_list_members()                    to authenticated;
grant execute on function public.company_add_member(text, text, uuid[])    to authenticated;
grant execute on function public.company_set_member_role(uuid, text, uuid[]) to authenticated;
grant execute on function public.company_remove_member(uuid)               to authenticated;
