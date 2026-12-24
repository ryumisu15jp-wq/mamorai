-- 0432: 社内教育の動画は、最後まで見終えるまで「視聴完了」にしない。動画ファイルをアプリからアップロードできる。
--   ・視聴時間はサーバーが数える（worker_edu_beat）。端末が送る「見た秒数」は、実時間を超えて増やせない。
--     動画の長さ（duration_sec）の95%以上を見て、最後まで再生（ended）したときだけ、視聴完了。
--   ・旧 worker_edu_progress（進み具合の%）では、完了にならない（%の報告は無視）。
--   ・動画ファイルの置き場所: Storage の公開バケット edu-videos。会社のフォルダ（会社ID）にだけ、研修の作成権限がある人が置ける。
--     ファイル名は推測できないランダムなID。URLを知っている人は見られる（社内研修用。機密の動画は置かない）。
--   依存: 0429（edu_*）。追加のみ・冪等。
alter table public.edu_lessons  add column if not exists duration_sec int check (duration_sec is null or duration_sec between 5 and 43200);
alter table public.edu_progress add column if not exists watched_sec int default 0;
alter table public.edu_progress add column if not exists last_beat_at timestamptz;

create or replace function public.company_edu_courses() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_company uuid := public.app_company_id();
begin
  if v_company is null or not public.app_perm_ok('edu_manage', 'view') then raise exception '研修を見る権限がありません'; end if;
  return jsonb_build_object('can_edit', public.app_perm_ok('edu_manage', 'edit'), 'company_id', v_company, 'courses', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'title', c.title, 'kind', c.kind, 'description', c.description, 'due_on', c.due_on, 'is_published', c.is_published,
      'lessons', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'video_url', l.video_url, 'minutes', l.minutes, 'duration_sec', l.duration_sec,
                                  'pass_score', l.pass_score, 'questions', l.questions) order by l.sort) from public.edu_lessons l where l.course_id = c.id and l.is_active), '[]'::jsonb))
      order by c.sort, c.created_at)
    from public.edu_courses c where c.company_id = v_company), '[]'::jsonb));
end $$;

create or replace function public.company_edu_save_course(p_id uuid, p_title text, p_kind text, p_description text, p_due_on date, p_published boolean, p_lessons jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_company uuid := public.app_company_id(); v_id uuid := p_id; le jsonb; i int := 0; lid uuid; keep uuid[] := '{}'; v_url text;
begin
  if v_company is null or not public.app_perm_ok('edu_manage', 'edit') then raise exception '研修を作る権限がありません'; end if;
  if coalesce(btrim(p_title), '') = '' or char_length(p_title) > 80 then raise exception 'コース名は、1〜80文字で入れてください'; end if;
  if p_lessons is null or jsonb_typeof(p_lessons) <> 'array' or jsonb_array_length(p_lessons) > 30 then raise exception '単元は、30件までです'; end if;
  if v_id is null then
    insert into public.edu_courses(company_id, title, kind, description, due_on, is_published, sort)
    values (v_company, btrim(p_title), coalesce(nullif(btrim(p_kind), ''), '社内教育'), nullif(btrim(coalesce(p_description, '')), ''), p_due_on, coalesce(p_published, false),
            coalesce((select max(sort) + 1 from public.edu_courses where company_id = v_company), 0)) returning id into v_id;
  else
    update public.edu_courses set title = btrim(p_title), kind = coalesce(nullif(btrim(p_kind), ''), '社内教育'), description = nullif(btrim(coalesce(p_description, '')), ''),
           due_on = p_due_on, is_published = coalesce(p_published, false), updated_at = now()
     where id = v_id and company_id = v_company;
    if not found then raise exception 'コースが見つかりません'; end if;
  end if;
  for le in select * from jsonb_array_elements(p_lessons) loop
    if coalesce(btrim(le->>'title'), '') = '' or char_length(le->>'title') > 80 then raise exception '単元名は、1〜80文字で入れてください'; end if;
    v_url := nullif(btrim(coalesce(le->>'video_url', '')), '');
    if v_url is not null and (v_url !~ '^https://[^\s]+$' or char_length(v_url) > 500) then raise exception '動画のURLは、https:// から始まるURLを入れてください'; end if;
    lid := nullif(le->>'id', '')::uuid;
    if lid is not null and not exists (select 1 from public.edu_lessons where id = lid and course_id = v_id) then lid := null; end if;
    if lid is null then
      insert into public.edu_lessons(course_id, company_id, title, video_url, minutes, duration_sec, pass_score, questions, sort)
      values (v_id, v_company, btrim(le->>'title'), v_url, coalesce((le->>'minutes')::int, 5), nullif(le->>'duration_sec', '')::int, coalesce((le->>'pass_score')::int, 80), public.edu_check_questions(le->'questions'), i) returning id into lid;
    else
      update public.edu_lessons set title = btrim(le->>'title'), video_url = v_url, minutes = coalesce((le->>'minutes')::int, 5), duration_sec = nullif(le->>'duration_sec', '')::int, pass_score = coalesce((le->>'pass_score')::int, 80),
             questions = public.edu_check_questions(le->'questions'), sort = i, is_active = true where id = lid;
    end if;
    keep := keep || lid; i := i + 1;
  end loop;
  update public.edu_lessons set is_active = false where course_id = v_id and not (id = any(keep));
  return v_id;
end $$;

create or replace function public.worker_edu_lesson(p_device_secret text, p_lesson uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w record; l public.edu_lessons; p public.edu_progress;
begin
  select * into w from public.worker_by_device(p_device_secret);
  select l2.* into l from public.edu_lessons l2 join public.edu_courses c on c.id = l2.course_id
   where l2.id = p_lesson and l2.company_id = w.company_id and l2.is_active and c.is_published;
  if l.id is null then raise exception '単元が見つかりません'; end if;
  select * into p from public.edu_progress where staff_id = w.staff_id and lesson_id = l.id;
  return jsonb_build_object('id', l.id, 'title', l.title, 'video_url', l.video_url, 'minutes', l.minutes, 'duration_sec', l.duration_sec, 'watched_sec', coalesce(p.watched_sec, 0), 'pass_score', l.pass_score,
    'percent', coalesce(p.percent, 0), 'video_done', coalesce(p.video_done, false) or l.video_url is null, 'passed', coalesce(p.passed, false),
    'questions', coalesce((select jsonb_agg(jsonb_build_object('q', q->>'q', 'choices', q->'choices')) from jsonb_array_elements(l.questions) q), '[]'::jsonb));
end $$;

-- 視聴の記録。p_delta_sec=前回から端末で再生した秒数（最大30）。サーバーは、前回の記録からの実時間（×1.25＋2秒）を超えては足さない
create or replace function public.worker_edu_beat(p_device_secret text, p_lesson uuid, p_delta_sec int, p_ended boolean default false, p_duration_sec int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w record; l public.edu_lessons; p public.edu_progress; v_delta int; v_elapsed numeric; v_required int; v_watched int; v_done boolean;
begin
  select * into w from public.worker_by_device(p_device_secret);
  select l2.* into l from public.edu_lessons l2 join public.edu_courses c on c.id = l2.course_id
   where l2.id = p_lesson and l2.company_id = w.company_id and l2.is_active and c.is_published;
  if l.id is null then raise exception '単元が見つかりません'; end if;
  if l.video_url is null then raise exception 'この単元には、動画がありません'; end if;
  select * into p from public.edu_progress where staff_id = w.staff_id and lesson_id = l.id;
  v_elapsed := case when p.last_beat_at is null then 15 else extract(epoch from (now() - p.last_beat_at)) end;
  v_delta := greatest(0, least(coalesce(p_delta_sec, 0), 30, floor(v_elapsed * 1.25 + 2)::int));
  v_required := greatest(5, coalesce(l.duration_sec, case when p_duration_sec between 5 and 43200 then p_duration_sec end, l.minutes * 60));
  v_watched := coalesce(p.watched_sec, 0) + v_delta;
  v_done := coalesce(p.video_done, false) or (coalesce(p_ended, false) and v_watched * 100 >= v_required * 95);
  insert into public.edu_progress(staff_id, lesson_id, company_id, percent, video_done, watched_sec, last_beat_at, updated_at)
  values (w.staff_id, l.id, w.company_id, least(100, v_watched * 100 / v_required), v_done, v_watched, now(), now())
  on conflict (staff_id, lesson_id) do update set percent = greatest(edu_progress.percent, excluded.percent), video_done = excluded.video_done,
         watched_sec = excluded.watched_sec, last_beat_at = excluded.last_beat_at, updated_at = now()
  returning * into p;
  if v_done and jsonb_array_length(l.questions) = 0 and not p.passed then   -- テストのない単元は、見終えたら完了
    update public.edu_progress set passed = true, passed_at = now() where staff_id = w.staff_id and lesson_id = l.id returning * into p;
  end if;
  return jsonb_build_object('percent', p.percent, 'watched_sec', p.watched_sec, 'required_sec', v_required, 'video_done', p.video_done, 'passed', p.passed);
end $$;

-- 旧: 進み具合(%)の報告では完了にならない。古い画面が動かなくならないよう、現在の状態だけ返す
create or replace function public.worker_edu_progress(p_device_secret text, p_lesson uuid, p_percent int, p_done boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w record; p public.edu_progress;
begin
  select * into w from public.worker_by_device(p_device_secret);
  select * into p from public.edu_progress where staff_id = w.staff_id and lesson_id = p_lesson and company_id = w.company_id;
  return jsonb_build_object('percent', coalesce(p.percent, 0), 'video_done', coalesce(p.video_done, false), 'passed', coalesce(p.passed, false));
end $$;

revoke all on function public.company_edu_courses() from public, anon;
revoke all on function public.company_edu_save_course(uuid,text,text,text,date,boolean,jsonb) from public, anon;
revoke all on function public.worker_edu_lesson(text,uuid) from public;
revoke all on function public.worker_edu_beat(text,uuid,int,boolean,int) from public;
revoke all on function public.worker_edu_progress(text,uuid,int,boolean) from public;
grant execute on function public.company_edu_courses() to authenticated;
grant execute on function public.company_edu_save_course(uuid,text,text,text,date,boolean,jsonb) to authenticated;
grant execute on function public.worker_edu_lesson(text,uuid) to anon, authenticated;
grant execute on function public.worker_edu_beat(text,uuid,int,boolean,int) to anon, authenticated;
grant execute on function public.worker_edu_progress(text,uuid,int,boolean) to anon, authenticated;

-- 動画ファイルの置き場所（Supabase Storage がある環境だけ）
do $do$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('edu-videos', 'edu-videos', true, 524288000, array['video/mp4', 'video/webm', 'video/quicktime'])
    on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  end if;
  if to_regclass('storage.objects') is not null then
    drop policy if exists edu_videos_insert on storage.objects;
    create policy edu_videos_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'edu-videos' and (storage.foldername(name))[1] = public.app_company_id()::text and public.app_perm_ok('edu_manage', 'edit'));
    drop policy if exists edu_videos_delete on storage.objects;
    create policy edu_videos_delete on storage.objects for delete to authenticated
      using (bucket_id = 'edu-videos' and (storage.foldername(name))[1] = public.app_company_id()::text and public.app_perm_ok('edu_manage', 'edit'));
  end if;
end $do$;
