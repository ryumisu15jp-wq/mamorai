-- 0429: 社内教育（動画研修＋理解度テスト）。会社がコース（単元＝動画＋テスト）を作り、勤務員が勤務員アプリで受講する。
--   コース → 単元（動画のURL・分数・合格点・問題）。単元は削除せず、外す（is_active=false）だけなので、受講記録は残る。
--   問題の答えは勤務員には渡さない（採点はDB）。動画は https のURLだけ（保存先は会社が用意する）。
--   依存: 0421（app_perm_ok / app_perm_staff_ok / perm_features）、0411（worker_by_device）。追加のみ・冪等。
create table if not exists public.edu_courses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  title text not null,
  kind text not null default '社内教育',
  description text,
  due_on date,
  is_published boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.edu_lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.edu_courses(id),
  company_id uuid not null references public.companies(id),
  title text not null,
  video_url text,
  minutes int not null default 5 check (minutes between 1 and 600),
  pass_score int not null default 80 check (pass_score between 1 and 100),
  questions jsonb not null default '[]'::jsonb,
  sort int not null default 0,
  is_active boolean not null default true
);
create table if not exists public.edu_progress (
  staff_id uuid not null references public.staff(id),
  lesson_id uuid not null references public.edu_lessons(id),
  company_id uuid not null references public.companies(id),
  percent int not null default 0 check (percent between 0 and 100),
  video_done boolean not null default false,
  passed boolean not null default false,
  best_score int, total int,
  updated_at timestamptz not null default now(),
  passed_at timestamptz,
  primary key (staff_id, lesson_id)
);
create table if not exists public.edu_attempts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id),
  lesson_id uuid not null references public.edu_lessons(id),
  company_id uuid not null references public.companies(id),
  score int not null, total int not null, passed boolean not null,
  answers jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists edu_lessons_course on public.edu_lessons(course_id, sort);
create index if not exists edu_courses_company on public.edu_courses(company_id, sort);
create index if not exists edu_attempts_staff on public.edu_attempts(staff_id, lesson_id, created_at desc);
alter table public.edu_courses  enable row level security;
alter table public.edu_lessons  enable row level security;
alter table public.edu_progress enable row level security;
alter table public.edu_attempts enable row level security;
revoke all on public.edu_courses, public.edu_lessons, public.edu_progress, public.edu_attempts from anon, authenticated;

-- 管理者（本部）は、研修の作成も「編集」（0425 と同じ方針）
update public.role_permission_defaults set level = 'E' where role = 'company_admin' and feature = 'edu_manage' and level <> 'E';

-- 問題の形を確かめる（[{"q":"…","choices":["…","…"],"answer":0}] を 0〜20問）
create or replace function public.edu_check_questions(p_q jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare e jsonb; n int := 0; out jsonb := '[]'::jsonb;
begin
  if p_q is null or jsonb_typeof(p_q) <> 'array' then return '[]'::jsonb; end if;
  if jsonb_array_length(p_q) > 20 then raise exception '問題は、1単元あたり20問までです'; end if;
  for e in select * from jsonb_array_elements(p_q) loop
    n := n + 1;
    if jsonb_typeof(e->'choices') <> 'array' or jsonb_array_length(e->'choices') not between 2 and 6 then raise exception '問題%: 選択肢は2〜6個にしてください', n; end if;
    if coalesce(btrim(e->>'q'), '') = '' or char_length(e->>'q') > 200 then raise exception '問題%: 問題文を1〜200文字で入れてください', n; end if;
    if exists (select 1 from jsonb_array_elements_text(e->'choices') c where btrim(c) = '' or char_length(c) > 100) then raise exception '問題%: 選択肢は、1〜100文字で入れてください', n; end if;
    if jsonb_typeof(e->'answer') <> 'number' or (e->>'answer')::int not between 0 and jsonb_array_length(e->'choices') - 1 then raise exception '問題%: 正解の番号が正しくありません', n; end if;
    out := out || jsonb_build_array(jsonb_build_object('q', btrim(e->>'q'), 'choices', e->'choices', 'answer', (e->>'answer')::int));
  end loop;
  return out;
end $$;

-- ── 会社（管理コンソール）──
create or replace function public.company_edu_courses() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_company uuid := public.app_company_id();
begin
  if v_company is null or not public.app_perm_ok('edu_manage', 'view') then raise exception '研修を見る権限がありません'; end if;
  return jsonb_build_object('can_edit', public.app_perm_ok('edu_manage', 'edit'), 'courses', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'title', c.title, 'kind', c.kind, 'description', c.description, 'due_on', c.due_on, 'is_published', c.is_published,
      'lessons', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'video_url', l.video_url, 'minutes', l.minutes,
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
      insert into public.edu_lessons(course_id, company_id, title, video_url, minutes, pass_score, questions, sort)
      values (v_id, v_company, btrim(le->>'title'), v_url, coalesce((le->>'minutes')::int, 5), coalesce((le->>'pass_score')::int, 80), public.edu_check_questions(le->'questions'), i) returning id into lid;
    else
      update public.edu_lessons set title = btrim(le->>'title'), video_url = v_url, minutes = coalesce((le->>'minutes')::int, 5), pass_score = coalesce((le->>'pass_score')::int, 80),
             questions = public.edu_check_questions(le->'questions'), sort = i, is_active = true where id = lid;
    end if;
    keep := keep || lid; i := i + 1;
  end loop;
  update public.edu_lessons set is_active = false where course_id = v_id and not (id = any(keep));
  return v_id;
end $$;

-- 受講の状況（勤務員 × コース）。見られる範囲は受講記録（edu_records）の権限
create or replace function public.company_edu_records(p_course uuid default null)
returns table (staff_id uuid, staff_no text, name text, course_id uuid, course_title text, lessons_total int, lessons_passed int, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.id, s.staff_no::text, s.name::text, c.id, c.title,
         (select count(*)::int from public.edu_lessons l where l.course_id = c.id and l.is_active),
         (select count(*)::int from public.edu_lessons l join public.edu_progress p on p.lesson_id = l.id and p.staff_id = s.id where l.course_id = c.id and l.is_active and p.passed),
         (select max(p.updated_at) from public.edu_lessons l join public.edu_progress p on p.lesson_id = l.id and p.staff_id = s.id where l.course_id = c.id)
    from public.staff s join public.edu_courses c on c.company_id = s.company_id and c.is_published
   where s.company_id = public.app_company_id() and coalesce(s.is_active, true) and (p_course is null or c.id = p_course)
     and public.app_perm_staff_ok('edu_records', 'view', s.id)
   order by s.staff_no, c.sort;
$$;

-- ── 勤務員（端末の本人登録）──
create or replace function public.worker_edu_courses(p_device_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w record;
begin
  select * into w from public.worker_by_device(p_device_secret);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'title', c.title, 'kind', c.kind, 'description', c.description, 'due_on', c.due_on,
      'lessons', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'minutes', l.minutes, 'has_test', jsonb_array_length(l.questions) > 0,
                              'percent', coalesce(p.percent, 0), 'video_done', coalesce(p.video_done, false), 'passed', coalesce(p.passed, false),
                              'best_score', p.best_score, 'total', p.total) order by l.sort)
                            from public.edu_lessons l left join public.edu_progress p on p.lesson_id = l.id and p.staff_id = w.staff_id
                           where l.course_id = c.id and l.is_active), '[]'::jsonb))
      order by c.sort, c.created_at)
    from public.edu_courses c where c.company_id = w.company_id and c.is_published), '[]'::jsonb);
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
  return jsonb_build_object('id', l.id, 'title', l.title, 'video_url', l.video_url, 'minutes', l.minutes, 'pass_score', l.pass_score,
    'percent', coalesce(p.percent, 0), 'video_done', coalesce(p.video_done, false) or l.video_url is null, 'passed', coalesce(p.passed, false),
    'questions', coalesce((select jsonb_agg(jsonb_build_object('q', q->>'q', 'choices', q->'choices')) from jsonb_array_elements(l.questions) q), '[]'::jsonb));
end $$;

create or replace function public.worker_edu_progress(p_device_secret text, p_lesson uuid, p_percent int, p_done boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w record; l public.edu_lessons; p public.edu_progress;
begin
  select * into w from public.worker_by_device(p_device_secret);
  select l2.* into l from public.edu_lessons l2 join public.edu_courses c on c.id = l2.course_id
   where l2.id = p_lesson and l2.company_id = w.company_id and l2.is_active and c.is_published;
  if l.id is null then raise exception '単元が見つかりません'; end if;
  if p_percent is null or p_percent not between 0 and 100 then raise exception '進み具合が正しくありません'; end if;
  insert into public.edu_progress(staff_id, lesson_id, company_id, percent, video_done, updated_at)
  values (w.staff_id, l.id, w.company_id, p_percent, coalesce(p_done, false) or p_percent >= 90, now())
  on conflict (staff_id, lesson_id) do update set percent = greatest(edu_progress.percent, excluded.percent),
         video_done = edu_progress.video_done or excluded.video_done, updated_at = now()
  returning * into p;
  if jsonb_array_length(l.questions) = 0 and p.video_done and not p.passed then   -- テストのない単元は、動画を見終えたら完了
    update public.edu_progress set passed = true, passed_at = now() where staff_id = w.staff_id and lesson_id = l.id returning * into p;
  end if;
  return jsonb_build_object('percent', p.percent, 'video_done', p.video_done, 'passed', p.passed);
end $$;

create or replace function public.worker_edu_submit(p_device_secret text, p_lesson uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w record; l public.edu_lessons; p public.edu_progress; n int; i int; v_score int := 0; v_pass boolean; wrong jsonb := '[]'::jsonb;
begin
  select * into w from public.worker_by_device(p_device_secret);
  select l2.* into l from public.edu_lessons l2 join public.edu_courses c on c.id = l2.course_id
   where l2.id = p_lesson and l2.company_id = w.company_id and l2.is_active and c.is_published;
  if l.id is null then raise exception '単元が見つかりません'; end if;
  n := jsonb_array_length(l.questions);
  if n = 0 then raise exception 'この単元には、テストがありません'; end if;
  select * into p from public.edu_progress where staff_id = w.staff_id and lesson_id = l.id;
  if l.video_url is not null and not coalesce(p.video_done, false) then raise exception '先に、動画を最後まで見てください'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) <> n then raise exception 'すべての問題に答えてください'; end if;
  for i in 0 .. n - 1 loop
    if jsonb_typeof(p_answers->i) <> 'number' then raise exception 'すべての問題に答えてください'; end if;
    if (p_answers->>i)::int = (l.questions->i->>'answer')::int then v_score := v_score + 1; else wrong := wrong || to_jsonb(i); end if;
  end loop;
  v_pass := v_score * 100 >= l.pass_score * n;
  insert into public.edu_attempts(staff_id, lesson_id, company_id, score, total, passed, answers) values (w.staff_id, l.id, w.company_id, v_score, n, v_pass, p_answers);
  insert into public.edu_progress(staff_id, lesson_id, company_id, percent, video_done, passed, best_score, total, updated_at, passed_at)
  values (w.staff_id, l.id, w.company_id, 100, true, v_pass, v_score, n, now(), case when v_pass then now() end)
  on conflict (staff_id, lesson_id) do update set passed = edu_progress.passed or excluded.passed,
         best_score = greatest(coalesce(edu_progress.best_score, 0), excluded.best_score), total = excluded.total, updated_at = now(),
         passed_at = coalesce(edu_progress.passed_at, excluded.passed_at);
  return jsonb_build_object('score', v_score, 'total', n, 'passed', v_pass, 'pass_score', l.pass_score, 'wrong', wrong);
end $$;

revoke all on function public.edu_check_questions(jsonb) from public, anon, authenticated;
revoke all on function public.company_edu_courses() from public, anon;
revoke all on function public.company_edu_save_course(uuid,text,text,text,date,boolean,jsonb) from public, anon;
revoke all on function public.company_edu_records(uuid) from public, anon;
revoke all on function public.worker_edu_courses(text) from public;
revoke all on function public.worker_edu_lesson(text,uuid) from public;
revoke all on function public.worker_edu_progress(text,uuid,int,boolean) from public;
revoke all on function public.worker_edu_submit(text,uuid,jsonb) from public;
grant execute on function public.company_edu_courses() to authenticated;
grant execute on function public.company_edu_save_course(uuid,text,text,text,date,boolean,jsonb) to authenticated;
grant execute on function public.company_edu_records(uuid) to authenticated;
grant execute on function public.worker_edu_courses(text) to anon, authenticated;
grant execute on function public.worker_edu_lesson(text,uuid) to anon, authenticated;
grant execute on function public.worker_edu_progress(text,uuid,int,boolean) to anon, authenticated;
grant execute on function public.worker_edu_submit(text,uuid,jsonb) to anon, authenticated;
