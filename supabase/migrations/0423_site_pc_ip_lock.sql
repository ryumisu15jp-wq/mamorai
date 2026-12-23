-- 0423: 現場管理PCのIP制限（追加のみ・何度流しても同じ結果）
--   ・現場PCで最初にログインに成功したIPを、その現場のPCとして記録する（初回自動記録）
--   ・記録後は、別のIPからは現場PINが合っていてもログインできない
--   ・開いたセッションも、そのIPに結び付ける（セッションの持ち出し対策）
--   ・IPが変わったときは、管理者・本社・本部が「記録をリセット」する（次のログインで記録し直す）
--   ・IP制限は、現場ごとに止められる（既定は「使う」）
--   IPはDBへの接続元（PostgREST の request.headers）から取る。取れないとき（テスト等）は、新規の記録だけ行わない。

create table if not exists public.site_pc_ip_policy (
  site_id      uuid primary key references public.sites(id) on delete cascade,
  company_id   uuid not null references public.companies(id),
  ip_lock      boolean not null default true,
  allowed_ips  text[] not null default '{}',
  recorded_at  timestamptz,
  updated_at   timestamptz not null default now()
);
alter table public.site_pc_ip_policy enable row level security;   -- ポリシーなし＝関数経由のみ

alter table public.app_site_sessions add column if not exists client_ip text;

-- リクエストの接続元IP（プロキシ経由は先頭のIP）。取れなければ null
create or replace function public.app_client_ip() returns text
language plpgsql stable set search_path = public as $$
declare h json; v text;
begin
  begin h := nullif(current_setting('request.headers', true), '')::json; exception when others then h := null; end;
  if h is null then return null; end if;
  v := coalesce(nullif(btrim(h->>'cf-connecting-ip'), ''), nullif(btrim(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)), ''), nullif(btrim(h->>'x-real-ip'), ''));
  return left(v, 64);
end $$;

-- 現場PCのログイン（0411 から、IP制限を追加）
create or replace function public.app_site_open_session(p_company_code text, p_site_code text, p_pin text, p_label text default null)
returns table(session_token text, site_id uuid, company_id uuid, site_name text, expires_at timestamptz)
language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare v_cc text := upper(btrim(coalesce(p_company_code, ''))); v_sc text := upper(btrim(coalesce(p_site_code, '')));
        v_fail int; c public.app_site_credentials; v_token text; v_ip text := public.app_client_ip(); pol public.site_pc_ip_policy;
begin
  select count(*) into v_fail from public.app_site_login_attempts a
   where a.company_code = v_cc and a.site_code = v_sc and a.attempted_at > now() - interval '15 minutes';
  if v_fail >= 10 then
    raise exception '現場PINの入力ミスが続いたため一時的にロックしています。15分後にお試しください';
  end if;
  select * into c from public.app_site_credentials x
   where x.company_code = v_cc and x.site_code = v_sc and x.pin_hash = extensions.crypt(coalesce(p_pin, ''), x.pin_hash);
  if c.site_id is null then
    insert into public.app_site_login_attempts(company_code, site_code) values (v_cc, v_sc);
    return;
  end if;

  -- IP制限（PINが合っていたときだけ判定する）
  select * into pol from public.site_pc_ip_policy p where p.site_id = c.site_id;
  if not found then
    insert into public.site_pc_ip_policy(site_id, company_id) values (c.site_id, c.company_id)
      on conflict on constraint site_pc_ip_policy_pkey do nothing;
    select * into pol from public.site_pc_ip_policy p where p.site_id = c.site_id;
  end if;
  if pol.ip_lock then
    if coalesce(array_length(pol.allowed_ips, 1), 0) = 0 then
      if v_ip is not null then
        update public.site_pc_ip_policy set allowed_ips = array[v_ip], recorded_at = now(), updated_at = now() where site_id = c.site_id;
      end if;
    elsif v_ip is null or not (v_ip = any(pol.allowed_ips)) then
      raise exception 'このPCからは現場にログインできません（登録済みのPCと異なります）。PCを替えたときは、管理者に「PCの登録をリセット」を依頼してください';
    end if;
  end if;

  delete from public.app_site_login_attempts a where a.company_code = v_cc and a.site_code = v_sc;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.app_site_sessions(token_hash, company_id, site_id, label, expires_at, client_ip)
    values (encode(extensions.digest(v_token, 'sha256'), 'hex'), c.company_id, c.site_id, left(p_label, 200), now() + interval '12 hours', v_ip);
  delete from public.app_site_sessions s where s.expires_at < now() - interval '7 days';
  session_token := v_token; site_id := c.site_id; company_id := c.company_id; site_name := c.site_name;
  expires_at := now() + interval '12 hours';
  return next;
end $$;

-- セッション → 会社・現場（0411 から、IPの結び付けを追加）
create or replace function public.sitepc_resolve(p_session text)
returns table(company_id uuid, site_id uuid)
language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare s public.app_site_sessions; v_ip text := public.app_client_ip(); v_lock boolean;
begin
  if p_session is null or length(p_session) < 32 then raise exception 'SESSION: 現場のログインが切れました。もう一度ログインしてください'; end if;
  select * into s from public.app_site_sessions x
   where x.token_hash = encode(extensions.digest(p_session, 'sha256'), 'hex')
     and x.revoked_at is null and x.expires_at > now();
  if s.site_id is null then raise exception 'SESSION: 現場のログインが切れました。もう一度ログインしてください'; end if;
  -- ログインしたIPと違うIPからの利用は無効（IP制限を使っている現場だけ）
  if s.client_ip is not null and v_ip is not null and v_ip <> s.client_ip then
    select coalesce(p.ip_lock, false) into v_lock from public.site_pc_ip_policy p where p.site_id = s.site_id;
    if coalesce(v_lock, false) then raise exception 'SESSION: 現場のログインが切れました。もう一度ログインしてください'; end if;
  end if;
  update public.app_site_sessions set last_used_at = now(), expires_at = greatest(expires_at, now() + interval '12 hours')
   where token_hash = s.token_hash;
  company_id := s.company_id; site_id := s.site_id;
  return next;
end $$;

-- 設定の確認・変更（管理者・本社・本部など、現場を管理できる人）
create or replace function public.company_get_site_ip_lock(p_site_id uuid)
returns table(ip_lock boolean, registered boolean, registered_ip text, recorded_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.app_can_manage_site(p_site_id) then raise exception 'この現場の設定を見る権限がありません'; end if;
  return query
    select coalesce(p.ip_lock, true), coalesce(array_length(p.allowed_ips, 1), 0) > 0, p.allowed_ips[1], p.recorded_at
      from (select 1) d left join public.site_pc_ip_policy p on p.site_id = p_site_id;
end $$;

create or replace function public.company_set_site_ip_lock(p_site_id uuid, p_lock boolean, p_reset boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare v_company uuid;
begin
  if not public.app_can_manage_site(p_site_id) then raise exception 'この現場の設定を変える権限がありません'; end if;
  select s.company_id into v_company from public.sites s where s.id = p_site_id;
  if v_company is null then raise exception '現場が見つかりません'; end if;
  insert into public.site_pc_ip_policy(site_id, company_id, ip_lock) values (p_site_id, v_company, coalesce(p_lock, true))
    on conflict (site_id) do update set ip_lock = coalesce(p_lock, true), updated_at = now();
  if coalesce(p_reset, false) then
    update public.site_pc_ip_policy set allowed_ips = '{}', recorded_at = null, updated_at = now() where site_id = p_site_id;
    update public.app_site_sessions set revoked_at = now() where site_id = p_site_id and revoked_at is null;
  end if;
end $$;

revoke all on function public.app_client_ip()                          from public, anon, authenticated;
revoke all on function public.company_get_site_ip_lock(uuid)           from public, anon;
revoke all on function public.company_set_site_ip_lock(uuid,boolean,boolean) from public, anon;
grant execute on function public.company_get_site_ip_lock(uuid)        to authenticated;
grant execute on function public.company_set_site_ip_lock(uuid,boolean,boolean) to authenticated;
revoke all on function public.app_site_open_session(text,text,text,text) from public;
grant execute on function public.app_site_open_session(text,text,text,text) to anon, authenticated;
revoke all on function public.sitepc_resolve(text) from public, anon, authenticated;
