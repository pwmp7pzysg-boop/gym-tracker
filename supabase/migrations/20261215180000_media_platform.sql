-- Media platform: accounts, synced workouts, private media, community sharing, challenges.
-- Adds new objects only. public.workout_logs is not touched.
--
-- Trust model
--   * Browsers get the publishable key plus the user's own session. RLS limits them to their own rows.
--   * Anything that must be trusted (upload checks, quotas, publishing, moderation, deletion) is done
--     by the `media` Edge Function with the service role, which never reaches the browser.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------- people ----------

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (display_name = btrim(display_name) and length(display_name) between 2 and 40),
  created_at   timestamptz not null default now()
);

-- Roles are granted only with SQL by the project owner. No client policy can write here.
create table public.user_roles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       text not null check (role = 'admin'),
  created_at timestamptz not null default now()
);

create function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.user_roles r where r.user_id = (select auth.uid()) and r.role = 'admin') $$;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated, service_role;

-- ---------- configurable limits (one row) ----------

create table public.app_limits (
  id                boolean primary key default true check (id),
  max_video_bytes   bigint  not null default 52428800  check (max_video_bytes between 1048576 and 52428800),
  max_video_seconds integer not null default 60        check (max_video_seconds between 5 and 600),
  max_photo_bytes   bigint  not null default 10485760  check (max_photo_bytes between 102400 and 10485760),
  max_report_bytes  bigint  not null default 5242880   check (max_report_bytes between 1024 and 5242880),
  user_quota_bytes  bigint  not null default 209715200 check (user_quota_bytes > 0),
  max_files_per_user integer not null default 200      check (max_files_per_user > 0),
  max_shares_per_day integer not null default 10       check (max_shares_per_day > 0)
);
insert into public.app_limits default values;

-- ---------- workout statistics (structured, opt-in copy of the browser data) ----------

create table public.workout_sessions (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id          text not null check (length(id) between 1 and 200),
  local_date  date not null,
  started_at  timestamptz not null,
  finished_at timestamptz not null,
  synced_at   timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.workout_sets (
  user_id        uuid not null default auth.uid(),
  session_id     text not null,
  position       integer not null check (position between 0 and 2000),
  exercise_id    text not null check (length(exercise_id) between 1 and 200),
  exercise_name  text not null check (length(exercise_name) between 1 and 200),
  exercise_group text not null default 'Other' check (length(exercise_group) <= 60),
  weight         numeric(7,2) not null check (weight between 0 and 2200),
  unit           text not null check (unit in ('kg', 'lb')),
  reps           integer not null check (reps between 1 and 999),
  primary key (user_id, session_id, position),
  foreign key (user_id, session_id) references public.workout_sessions (user_id, id) on delete cascade
);

-- ---------- challenges ----------

create table public.challenges (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(btrim(title)) between 3 and 80),
  description text not null default '' check (length(description) <= 500),
  target      integer not null check (target between 1 and 366),
  starts_on   date not null,
  ends_on     date not null,
  cover_path  text,
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);
comment on column public.challenges.target is 'Number of synced workouts needed between starts_on and ends_on.';

create table public.challenge_participants (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  joined_at    timestamptz not null default now(),
  completed_at timestamptz,
  primary key (challenge_id, user_id)
);
create index challenge_participants_user_idx on public.challenge_participants (user_id);

-- ---------- private media ----------

create table public.media_items (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  kind             text not null check (kind in ('video', 'photo', 'comparison', 'report', 'card')),
  bucket           text not null,
  path             text not null unique,
  mime             text not null,
  bytes            bigint not null check (bytes > 0),
  sha256           text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  duration_s       numeric(8,2),
  status           text not null default 'pending' check (status in ('pending', 'ready')),
  visibility       text not null default 'private' check (visibility in ('private', 'in_review', 'public')),
  title            text check (length(title) <= 120),
  notes            text check (length(notes) <= 2000),
  technique_rating smallint check (technique_rating between 1 and 5),
  session_id       text,
  exercise_id      text check (length(exercise_id) <= 200),
  exercise_name    text check (length(exercise_name) <= 200),
  exercise_group   text check (length(exercise_group) <= 60),
  taken_on         date not null default current_date,
  sets             integer check (sets between 1 and 100),
  reps             integer check (reps between 1 and 999),
  weight           numeric(7,2) check (weight between 0 and 2200),
  unit             text check (unit in ('kg', 'lb')),
  is_pr            boolean not null default false,
  challenge_id     uuid references public.challenges (id) on delete set null,
  created_at       timestamptz not null default now(),
  ready_at         timestamptz,
  foreign key (user_id, session_id) references public.workout_sessions (user_id, id) on delete set null (session_id),
  unique (user_id, kind, sha256)  -- the same file can't be stored twice
);
create index media_items_user_taken_idx on public.media_items (user_id, taken_on desc);
create index media_items_session_idx on public.media_items (user_id, session_id);
create index media_items_challenge_idx on public.media_items (challenge_id);

-- ---------- community ----------

create table public.community_posts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  media_id        uuid references public.media_items (id) on delete set null,
  kind            text not null check (kind in ('video', 'card')),
  author_name     text not null,
  caption         text not null default '' check (length(caption) <= 280),
  exercise_id     text,
  exercise_name   text,
  exercise_group  text,
  sets            integer,
  reps            integer,
  weight          numeric(7,2),
  unit            text,
  is_pr           boolean not null default false,
  challenge_id    uuid references public.challenges (id) on delete set null,
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'removed')),
  consent_version text not null,
  consented_at    timestamptz not null default now(),
  public_path     text unique,
  mime            text,
  cheers_count    integer not null default 0,
  review_note     text check (length(review_note) <= 300),
  reviewed_by     uuid references auth.users (id) on delete set null,
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now(),
  check (status <> 'approved' or public_path is not null)
);
create index community_posts_status_idx on public.community_posts (status, created_at desc);
create index community_posts_user_idx on public.community_posts (user_id);
create index community_posts_challenge_idx on public.community_posts (challenge_id);
create index community_posts_reviewer_idx on public.community_posts (reviewed_by);
create index community_posts_media_idx on public.community_posts (media_id);
create unique index community_posts_one_active on public.community_posts (media_id) where status in ('pending', 'approved');

create table public.community_cheers (
  post_id    uuid not null references public.community_posts (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index community_cheers_user_idx on public.community_cheers (user_id);

create function private.count_cheers() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.community_posts set cheers_count = cheers_count + 1 where id = new.post_id;
  else
    update public.community_posts set cheers_count = greatest(cheers_count - 1, 0) where id = old.post_id;
  end if;
  return null;
end $$;
revoke all on function private.count_cheers() from public;
create trigger community_cheers_count after insert or delete on public.community_cheers
  for each row execute function private.count_cheers();

create table public.community_reports (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.community_posts (id) on delete cascade,
  reporter_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reason      text not null check (reason in ('inappropriate', 'privacy', 'unsafe', 'spam', 'other')),
  details     text not null default '' check (length(details) <= 500),
  status      text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  created_at  timestamptz not null default now(),
  unique (post_id, reporter_id)
);
create index community_reports_reporter_idx on public.community_reports (reporter_id);
create index community_reports_open_idx on public.community_reports (status, created_at);

create table public.exercise_demos (
  id          uuid primary key default gen_random_uuid(),
  exercise_id text not null check (length(exercise_id) between 1 and 200),
  title       text not null check (length(btrim(title)) between 3 and 120),
  path        text not null unique,
  mime        text not null,
  created_at  timestamptz not null default now()
);

-- ---------- row level security ----------

alter table public.profiles               enable row level security;
alter table public.user_roles             enable row level security;
alter table public.app_limits             enable row level security;
alter table public.workout_sessions       enable row level security;
alter table public.workout_sets           enable row level security;
alter table public.challenges             enable row level security;
alter table public.challenge_participants enable row level security;
alter table public.media_items            enable row level security;
alter table public.community_posts        enable row level security;
alter table public.community_cheers       enable row level security;
alter table public.community_reports      enable row level security;
alter table public.exercise_demos         enable row level security;

-- Start from zero, then grant exactly what each role needs.
revoke all on public.profiles, public.user_roles, public.app_limits, public.workout_sessions, public.workout_sets,
  public.challenges, public.challenge_participants, public.media_items, public.community_posts,
  public.community_cheers, public.community_reports, public.exercise_demos from anon, authenticated;
grant all on public.profiles, public.user_roles, public.app_limits, public.workout_sessions, public.workout_sets,
  public.challenges, public.challenge_participants, public.media_items, public.community_posts,
  public.community_cheers, public.community_reports, public.exercise_demos to service_role;

grant select on public.app_limits, public.challenges, public.exercise_demos to anon, authenticated;
create policy "limits are readable" on public.app_limits for select to anon, authenticated using (true);
create policy "challenges are readable" on public.challenges for select to anon, authenticated using (true);
create policy "demos are readable" on public.exercise_demos for select to anon, authenticated using (true);

grant insert, update, delete on public.challenges to authenticated;
create policy "admins add challenges" on public.challenges for insert to authenticated with check ((select private.is_admin()));
create policy "admins edit challenges" on public.challenges for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admins delete challenges" on public.challenges for delete to authenticated using ((select private.is_admin()));

grant insert, delete on public.exercise_demos to authenticated;
create policy "admins add demos" on public.exercise_demos for insert to authenticated with check ((select private.is_admin()));
create policy "admins delete demos" on public.exercise_demos for delete to authenticated using ((select private.is_admin()));

grant select, insert (id, display_name), update (display_name) on public.profiles to authenticated;
create policy "own profile read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile create" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "own profile edit" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select on public.user_roles to authenticated;
create policy "own role read" on public.user_roles for select to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.workout_sessions, public.workout_sets to authenticated;
create policy "own sessions" on public.workout_sessions for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own sets" on public.workout_sets for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- completed_at is left out on purpose: only the Edge Function can mark a challenge complete.
grant select, delete, insert (challenge_id) on public.challenge_participants to authenticated;
create policy "own participation read" on public.challenge_participants for select to authenticated using (user_id = (select auth.uid()));
create policy "join a challenge" on public.challenge_participants for insert to authenticated with check (user_id = (select auth.uid()));
create policy "leave a challenge" on public.challenge_participants for delete to authenticated using (user_id = (select auth.uid()));

-- Owners can read their media rows and edit descriptive fields. Path, status and visibility are server-only.
grant select on public.media_items to authenticated;
grant update (title, notes, technique_rating) on public.media_items to authenticated;
create policy "own media read" on public.media_items for select to authenticated using (user_id = (select auth.uid()));
create policy "own media edit" on public.media_items for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select (id, kind, author_name, caption, exercise_id, exercise_name, exercise_group, sets, reps, weight, unit, is_pr,
  challenge_id, status, public_path, mime, cheers_count, created_at) on public.community_posts to anon;
grant select (id, user_id, media_id, kind, author_name, caption, exercise_id, exercise_name, exercise_group, sets, reps, weight, unit,
  is_pr, challenge_id, status, public_path, mime, cheers_count, review_note, created_at) on public.community_posts to authenticated;
create policy "approved posts are public" on public.community_posts for select to anon using (status = 'approved');
create policy "approved, own, or admin" on public.community_posts for select to authenticated
  using (status = 'approved' or user_id = (select auth.uid()) or (select private.is_admin()));

grant select, delete, insert (post_id) on public.community_cheers to authenticated;
create policy "own cheers read" on public.community_cheers for select to authenticated using (user_id = (select auth.uid()));
create policy "cheer an approved post" on public.community_cheers for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.community_posts p where p.id = post_id and p.status = 'approved'));
create policy "take back a cheer" on public.community_cheers for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert (post_id, reason, details) on public.community_reports to authenticated;
create policy "own reports or admin" on public.community_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select private.is_admin()));
create policy "report an approved post" on public.community_reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and exists (select 1 from public.community_posts p where p.id = post_id and p.status = 'approved'));

-- ---------- trusted upload reservation (service role only) ----------

-- Checks type, size and quota under a per-user lock, then reserves a server-chosen path.
-- The storage insert policy only accepts a file whose exact path is reserved here.
create function public.reserve_upload(p_user uuid, p_kind text, p_mime text, p_bytes bigint, p_sha256 text, p_details jsonb)
returns public.media_items
language plpgsql security invoker set search_path = ''
as $$
declare
  lim      public.app_limits;
  item     public.media_items;
  v_bucket text;
  v_ext    text;
  v_max    bigint;
  v_id     uuid := gen_random_uuid();
  used     bigint;
  files    integer;
begin
  select * into strict lim from public.app_limits;

  v_bucket := case p_kind when 'video' then 'personal-workout-videos' when 'photo' then 'progress-photos'
                          when 'comparison' then 'workout-analysis' when 'report' then 'personal-reports' when 'card' then 'personal-reports' end;
  v_ext := case
    when p_kind = 'video'      and p_mime = 'video/mp4'       then 'mp4'
    when p_kind = 'video'      and p_mime = 'video/quicktime' then 'mov'
    when p_kind = 'video'      and p_mime = 'video/webm'      then 'webm'
    when p_kind in ('photo', 'comparison') and p_mime = 'image/jpeg' then 'jpg'
    when p_kind = 'card'       and p_mime = 'image/png'       then 'png'
    when p_kind = 'report'     and p_mime = 'text/csv'        then 'csv'
  end;
  if v_bucket is null or v_ext is null then raise exception 'UNSUPPORTED_TYPE'; end if;

  v_max := case when p_kind = 'video' then lim.max_video_bytes when p_kind in ('photo', 'comparison') then lim.max_photo_bytes else lim.max_report_bytes end;
  if p_bytes is null or p_bytes < 1 then raise exception 'EMPTY_FILE'; end if;
  if p_bytes > v_max then raise exception 'TOO_LARGE'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));

  select * into item from public.media_items m where m.user_id = p_user and m.kind = p_kind and m.sha256 = p_sha256;
  if found then
    if item.status = 'ready' then raise exception 'DUPLICATE'; end if;
    return item;  -- same unfinished file: hand back the reservation so the upload can resume
  end if;

  select coalesce(sum(m.bytes), 0), count(*) into used, files from public.media_items m where m.user_id = p_user;
  if used + p_bytes > lim.user_quota_bytes then raise exception 'QUOTA_EXCEEDED'; end if;
  if files >= lim.max_files_per_user then raise exception 'TOO_MANY_FILES'; end if;

  insert into public.media_items (id, user_id, kind, bucket, path, mime, bytes, sha256, title, notes, technique_rating, session_id,
    exercise_id, exercise_name, exercise_group, taken_on, sets, reps, weight, unit, is_pr, challenge_id)
  values (v_id, p_user, p_kind, v_bucket, p_user::text || '/' || v_id::text || '.' || v_ext, p_mime, p_bytes, p_sha256,
    nullif(btrim(p_details ->> 'title'), ''), nullif(btrim(p_details ->> 'notes'), ''), (p_details ->> 'technique_rating')::smallint,
    p_details ->> 'session_id', p_details ->> 'exercise_id', p_details ->> 'exercise_name', p_details ->> 'exercise_group',
    coalesce((p_details ->> 'taken_on')::date, current_date), (p_details ->> 'sets')::integer, (p_details ->> 'reps')::integer,
    (p_details ->> 'weight')::numeric, p_details ->> 'unit', coalesce((p_details ->> 'is_pr')::boolean, false), (p_details ->> 'challenge_id')::uuid)
  returning * into item;
  return item;
end $$;
revoke all on function public.reserve_upload(uuid, text, text, bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.reserve_upload(uuid, text, text, bigint, text, jsonb) to service_role;

-- ---------- buckets ----------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('gym-assets',              'gym-assets',              true,  5242880,  array['image/png', 'image/jpeg', 'image/webp']),
  ('exercise-demonstrations', 'exercise-demonstrations', true,  52428800, array['video/mp4', 'video/webm']),
  ('community-workouts',      'community-workouts',      true,  52428800, array['video/mp4', 'video/quicktime', 'image/png']),
  ('fitness-challenges',      'fitness-challenges',      true,  52428800, array['image/png', 'image/jpeg', 'image/webp', 'video/mp4']),
  ('achievement-templates',   'achievement-templates',   true,  5242880,  array['image/png', 'image/jpeg', 'image/webp']),
  ('personal-workout-videos', 'personal-workout-videos', false, 52428800, array['video/mp4', 'video/quicktime', 'video/webm']),
  ('progress-photos',         'progress-photos',         false, 10485760, array['image/jpeg']),
  ('workout-analysis',        'workout-analysis',        false, 10485760, array['image/jpeg']),
  ('personal-reports',        'personal-reports',        false, 5242880,  array['text/csv', 'image/png'])
on conflict (id) do nothing;

-- ---------- storage policies ----------

-- Private buckets: upload only to a path reserved for you; read only your own files.
-- There is no client UPDATE or DELETE policy: files can't be swapped after checking,
-- and deletion goes through the Edge Function so the row and the file go together.
create policy "upload to own reserved path" on storage.objects for insert to authenticated
  with check (
    bucket_id in ('personal-workout-videos', 'progress-photos', 'workout-analysis', 'personal-reports')
    and (storage.foldername(objects.name))[1] = (select auth.uid())::text
    and exists (select 1 from public.media_items m
                where m.path = objects.name and m.bucket = objects.bucket_id
                  and m.user_id = (select auth.uid()) and m.status = 'pending')
  );
create policy "read own private files" on storage.objects for select to authenticated
  using (
    bucket_id in ('personal-workout-videos', 'progress-photos', 'workout-analysis', 'personal-reports')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Public buckets are readable by URL. Only admins can write to (or list) the curated ones.
-- community-workouts has no client policy at all: only the Edge Function publishes there.
create policy "admins manage curated buckets" on storage.objects for all to authenticated
  using (bucket_id in ('gym-assets', 'exercise-demonstrations', 'fitness-challenges', 'achievement-templates') and (select private.is_admin()))
  with check (bucket_id in ('gym-assets', 'exercise-demonstrations', 'fitness-challenges', 'achievement-templates') and (select private.is_admin()));
