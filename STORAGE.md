# Accounts, storage and community

Workout logging needs none of this: it still works offline, without an account. Signing in adds private videos, photos and reports, and an optional community wall.

## Buckets

| Bucket | Access | Max file | Who can write | Used for |
| --- | --- | --- | --- | --- |
| `gym-assets` | Public | 5 MB | Admins | Site graphics (empty for now) |
| `exercise-demonstrations` | Public | 50 MB | Admins | Community → Learn |
| `community-workouts` | Public | 50 MB | Server function only | Approved, cleaned copies |
| `fitness-challenges` | Public | 50 MB | Admins | Challenge covers |
| `achievement-templates` | Public | 5 MB | Admins | Empty: cards are drawn in code |
| `personal-workout-videos` | Private | 50 MB | Owner, to a reserved path | Video diary |
| `progress-photos` | Private | 10 MB | Owner, to a reserved path | Progress photos |
| `workout-analysis` | Private | 10 MB | Owner, to a reserved path | Saved side-by-side frames |
| `personal-reports` | Private | 5 MB | Owner, to a reserved path | CSV reports, achievement cards |

Private files open through signed links that last 10 minutes.

## How an upload works

1. The browser checks type, size and length, then asks the `media` function to reserve a place.
2. `reserve_upload` checks type, size, quota and duplicates under a per-user lock and picks a random file name.
3. The browser uploads in resumable 6 MB pieces. Storage accepts only the exact reserved path.
4. The function reads the stored file and checks its fingerprint, real type and (MP4/MOV) real length. Anything wrong is deleted.

WebM length is checked only in the browser, so WebM relies on the size limit on the server. WebM can't be shared.

## How sharing works

Consent → admin review → a cleaned copy (location, device details, dates and timed metadata removed) goes to `community-workouts` under an unrelated random name. The original stays private. Removing a post deletes the public file; links may keep working for about 5 minutes because of caching, and downloads can't be recalled.

## Settings

- Limits live in one row of `public.app_limits`: 60 s and 50 MB per video, 200 MB and 200 files per person, 10 shares a day. Change them in the Supabase Table Editor.
- Make someone an admin (after they've signed up), in the SQL editor:

```sql
insert into public.user_roles (user_id, role) select id, 'admin' from auth.users where email = 'them@example.com';
```

## Files

- `supabase/migrations/`: tables, access rules and buckets
- `supabase/functions/media/`: trusted server function. `inspect.ts` checks and cleans files
- `supabase/tests/access_rules.sql`: attacks the access rules, prints PASS/FAIL, always rolls back

There is no automatic technique analysis. Comparison and ratings are the user's own.
