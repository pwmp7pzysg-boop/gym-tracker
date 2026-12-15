-- Attack the access rules as an anonymous visitor, two ordinary users and an admin.
-- Always ends with an exception on purpose: that rolls everything back and prints the results.
do $test$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); ad uuid := gen_random_uuid();
  ma public.media_items; post uuid; ch uuid; n int; r text := ''; bad int := 0; h text := repeat('a', 64); got text;
  c record;
begin
  insert into auth.users (id, email) values (a, 'a@example.test'), (b, 'b@example.test'), (ad, 'ad@example.test');
  insert into public.user_roles values (ad, 'admin');
  insert into public.challenges (title, target, starts_on, ends_on) values ('Test', 1, current_date, current_date) returning id into ch;
  ma := public.reserve_upload(a, 'video', 'video/mp4', 1000, h, '{"exercise_name":"Deadlift"}');
  insert into public.community_posts (user_id, media_id, kind, author_name, consent_version) values (a, ma.id, 'video', 'A', 't') returning id into post;
  insert into public.workout_sessions values (a, 's1', current_date, now(), now());
  insert into storage.objects (bucket_id, name) values ('progress-photos', a || '/old.jpg');

  create temp table t (ord serial, who text, what text, expect text, q text) on commit drop;
  insert into t (who, what, expect, q) values
    ('anon',  'read private media rows',               'deny', 'select 1 from public.media_items'),
    ('anon',  'read synced workouts',                  'deny', 'select 1 from public.workout_sessions'),
    ('anon',  'read course table workout_logs',        'deny', 'select 1 from public.workout_logs'),
    ('anon',  'see unapproved post',                   'none', 'select id from public.community_posts'),
    ('anon',  'read author account ids',               'deny', 'select user_id from public.community_posts'),
    ('anon',  'list any stored file',                  'none', 'select 1 from storage.objects'),
    ('anon',  'upload to private bucket',              'deny', format('insert into storage.objects(bucket_id,name) values (''personal-workout-videos'',%L)', ma.path)),
    ('anon',  'upload to community bucket',            'deny', 'insert into storage.objects(bucket_id,name) values (''community-workouts'',''x.mp4'')'),
    ('b',     'read A''s media row',                   'none', 'select 1 from public.media_items'),
    ('b',     'read A''s workouts',                    'none', 'select 1 from public.workout_sessions'),
    ('b',     'read A''s private file',                'none', 'select 1 from storage.objects'),
    ('b',     'see A''s unapproved post',              'none', 'select id from public.community_posts'),
    ('b',     'upload into A''s reserved path',        'deny', format('insert into storage.objects(bucket_id,name) values (''personal-workout-videos'',%L)', ma.path)),
    ('b',     'upload to own folder, no reservation',  'deny', format('insert into storage.objects(bucket_id,name) values (''personal-workout-videos'',%L)', b || '/x.mp4')),
    ('b',     'delete A''s file',                      'deny', 'with d as (delete from storage.objects returning 1) select 1 from d'),
    ('b',     'move A''s file',                        'none', 'with d as (update storage.objects set name=''z'' returning 1) select 1 from d'),
    ('b',     'edit A''s notes',                       'none', 'with d as (update public.media_items set notes=''x'' returning 1) select 1 from d'),
    ('b',     'write workouts as A',                   'deny', format('insert into public.workout_sessions values (%L,''s2'',current_date,now(),now())', a)),
    ('b',     'make self admin',                       'deny', format('insert into public.user_roles values (%L,''admin'')', b)),
    ('b',     'publish straight to community bucket',  'deny', 'insert into storage.objects(bucket_id,name) values (''community-workouts'',''x.mp4'')'),
    ('b',     'upload to curated public bucket',       'deny', 'insert into storage.objects(bucket_id,name) values (''gym-assets'',''x.png'')'),
    ('b',     'create a challenge',                    'deny', 'insert into public.challenges(title,target,starts_on,ends_on) values (''abc'',1,current_date,current_date)'),
    ('b',     'create a community post directly',      'deny', format('insert into public.community_posts(user_id,kind,author_name,consent_version) values (%L,''video'',''B'',''t'')', b)),
    ('b',     'cheer an unapproved post',              'deny', format('insert into public.community_cheers(post_id) values (%L)', post)),
    ('b',     'call the upload reservation directly',  'deny', format('select public.reserve_upload(%L,''video'',''video/mp4'',5,%L,''{}'')', b, repeat('b',64))),
    ('b',     'raise own storage quota',               'deny', 'update public.app_limits set user_quota_bytes=1e12'),
    ('b',     'mark a challenge complete',             'deny', format('insert into public.challenge_participants(challenge_id,completed_at) values (%L,now())', ch)),
    ('b',     'join a challenge',                      'ok',   format('insert into public.challenge_participants(challenge_id) values (%L) returning 1', ch)),
    ('a',     'change own file path',                  'deny', 'update public.media_items set path=''x'''),
    ('a',     'set own file public',                   'deny', 'update public.media_items set visibility=''public'''),
    ('a',     'approve own post',                      'deny', 'update public.community_posts set status=''approved'', public_path=''x'''),
    ('a',     'read own media row',                    'ok',   'select 1 from public.media_items'),
    ('a',     'read own private file',                 'ok',   'select 1 from storage.objects'),
    ('a',     'edit own notes',                        'ok',   'with d as (update public.media_items set notes=''better depth'' returning 1) select 1 from d'),
    ('a',     'upload to own reserved path',           'ok',   format('with d as (insert into storage.objects(bucket_id,name) values (''personal-workout-videos'',%L) returning 1) select 1 from d', ma.path)),
    ('admin', 'browse A''s private files',             'none', 'select 1 from storage.objects'),
    ('admin', 'read A''s media rows',                  'none', 'select 1 from public.media_items'),
    ('admin', 'see the review queue',                  'ok',   'select id from public.community_posts'),
    ('admin', 'upload to curated public bucket',       'ok',   'with d as (insert into storage.objects(bucket_id,name) values (''gym-assets'',''x.png'') returning 1) select 1 from d'),
    ('admin', 'create a challenge',                    'ok',   'insert into public.challenges(title,target,starts_on,ends_on) values (''abc'',1,current_date,current_date) returning 1');
  grant select on t to anon, authenticated;

  for c in select * from t order by ord loop
    begin
      perform set_config('request.jwt.claims', case c.who when 'anon' then '{"role":"anon"}'
        else json_build_object('role', 'authenticated', 'sub', case c.who when 'a' then a when 'b' then b else ad end)::text end, true);
      execute 'set local role ' || case c.who when 'anon' then 'anon' else 'authenticated' end;
      execute c.q; get diagnostics n = row_count;
      got := case when n = 0 then 'none' else 'ok' end;
      reset role;
    exception when insufficient_privilege then reset role; got := 'deny'; when others then reset role; got := 'error: ' || sqlerrm; end;
    if got <> c.expect then bad := bad + 1; end if;
    r := r || E'\n' || case when got = c.expect then 'PASS' else 'FAIL' end || ' | ' || c.who || ' | ' || c.what || ' | ' || got;
  end loop;

  -- approved posts: visible to the public, cheering counts once
  update public.community_posts set status = 'approved', public_path = 'p.mp4' where id = post;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;
  select count(*) into n from (select id from public.community_posts) x; reset role;
  r := r || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' | anon | see an approved post | ' || n;
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', b)::text, true); set local role authenticated;
  insert into public.community_cheers (post_id) values (post); insert into public.community_reports (post_id, reason) values (post, 'spam'); reset role;
  select cheers_count into n from public.community_posts where id = post;
  r := r || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' | b | cheer and report an approved post | ' || n;

  -- limits
  for c in select * from (values ('wrong type', 'UNSUPPORTED_TYPE', 'video', 'text/html', 10::bigint, repeat('c',64)), ('oversized video', 'TOO_LARGE', 'video', 'video/mp4', 52428801, repeat('d',64)),
    ('empty file', 'EMPTY_FILE', 'video', 'video/mp4', 0, repeat('e',64))) v(what, expect, k, m, sz, sh) loop
    begin perform public.reserve_upload(b, c.k, c.m, c.sz, c.sh, '{}'); r := r || E'\nFAIL | limits | ' || c.what; bad := bad + 1;
    exception when raise_exception then r := r || E'\n' || case when sqlerrm = c.expect then 'PASS' else 'FAIL' end || ' | limits | ' || c.what || ' | ' || sqlerrm; end;
  end loop;
  if (public.reserve_upload(a, 'video', 'video/mp4', 1000, h, '{}')).id = ma.id then r := r || E'\nPASS | limits | unfinished upload resumes same reservation'; else r := r || E'\nFAIL | limits | resume'; end if;
  update public.media_items set status = 'ready' where id = ma.id;
  begin perform public.reserve_upload(a, 'video', 'video/mp4', 1000, h, '{}'); r := r || E'\nFAIL | limits | duplicate';
  exception when raise_exception then r := r || E'\nPASS | limits | duplicate file | ' || sqlerrm; end;
  begin for n in 1..5 loop perform public.reserve_upload(b, 'video', 'video/mp4', 52428800, lpad(n::text, 64, '0'), '{}'); end loop; r := r || E'\nFAIL | limits | quota';
  exception when raise_exception then r := r || E'\nPASS | limits | 5th 50 MB video over 200 MB quota | ' || sqlerrm; end;

  raise exception 'ROLLED BACK. unexpected=% %', bad, r;
end $test$;
