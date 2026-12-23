-- 0427: 現場の追加（管理コンソールの「現場の設定」から）。現場と、現場PCのログイン（会社コード＋現場コード＋PIN）を同時に作る。
--   0418 の company_create_site は、管理者のみ・画面なし・現場コードの大文字化なし（ログインは大文字で照合するため、小文字だと入れなくなる）。
--   こちらは、権限ロール設定の「現場の設定（site_settings）」の編集（本社・本部）で動き、コードを大文字にそろえ、重複を断る。追加のみ・冪等。
create or replace function public.company_add_site(p_name text, p_code text, p_dept text, p_pin text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_company uuid := public.app_company_id(); v_ccode text; v_site uuid;
        v_name text := btrim(coalesce(p_name, '')); v_code text := upper(btrim(coalesce(p_code, '')));
begin
  if v_company is null or not public.app_perm_ok('site_settings', 'edit') then raise exception '現場を追加する権限がありません'; end if;
  if v_name = '' or char_length(v_name) > 60 then raise exception '現場名は、1〜60文字で入れてください'; end if;
  if v_code !~ '^[A-Z0-9][A-Z0-9_-]{1,19}$' then raise exception '現場コードは、英数字・ハイフン・アンダースコアの2〜20文字で入れてください（例 A-01）'; end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4,8}$' then raise exception '現場PINは、4〜8桁の数字で入れてください'; end if;
  if exists (select 1 from public.sites s where s.company_id = v_company and upper(s.code) = v_code)
     or exists (select 1 from public.app_site_credentials c where c.company_id = v_company and c.site_code = v_code) then
    raise exception 'その現場コード（%）は、すでに使われています', v_code;
  end if;
  select upper(code) into v_ccode from public.companies where id = v_company;
  insert into public.sites(name, code, dept, company_id, is_active)
    values (v_name, v_code, nullif(btrim(coalesce(p_dept, '')), ''), v_company, true) returning id into v_site;
  insert into public.app_site_credentials(company_code, site_code, pin_hash, site_id, company_id, site_name)
    values (v_ccode, v_code, extensions.crypt(p_pin, extensions.gen_salt('bf')), v_site, v_company, v_name);
  return v_site;
end $$;
revoke all on function public.company_add_site(text,text,text,text) from public, anon;
grant execute on function public.company_add_site(text,text,text,text) to authenticated;
