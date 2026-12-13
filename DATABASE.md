# Database

The gym tracker's data lives in one table in the Supabase project `uucdnvdryvuokboejenu`.

## The table: `workout_logs`

**One row = one exercise I did in a workout** (for example: bench press, 4 sets of 10 reps at 60 kg, on 13 Dec).

| Column | Type | Must be filled? | Why it's there |
| --- | --- | --- | --- |
| `id` | number (bigint) | Fills itself | A unique number for every row, so each entry can be found, changed or deleted on its own. |
| `created_at` | date and time | Fills itself (now) | When the row was added to the database. |
| `workout_date` | date | Yes (default: today) | The day I trained. Separate from `created_at` because I might log yesterday's workout today. **Used to filter** (for example "today's workout"). |
| `exercise` | text | Yes | Which exercise, like "Bench Press". **Used to filter** and to compare progress. |
| `muscle_group` | text | Yes | The body area, like "Chest", "Legs" or "Back". **Used to filter.** |
| `sets` | whole number | Yes, more than 0 | How many sets I did. |
| `reps` | whole number | Yes, more than 0 | Reps in each set. |
| `weight_kg` | decimal number | Yes, 0 or more | The weight in kilograms. A number (not text) so it can be sorted and compared. 0 means a bodyweight exercise. Up to 2 decimals, for weights like 62.5 kg. |
| `completed` | true/false | Yes (default: true) | Whether I finished the exercise as planned. |
| `notes` | text | No, can be empty | Anything extra, like "felt easy" or "new gym". |

### Rules built into the table

- Numbers can't be negative, and sets and reps must be at least 1.
- Exercise and muscle group can't be blank.
- `workout_date` and `exercise` have indexes, so filtering by them stays fast as the table grows.
- **Row Level Security is on, with no policies.** The app has no login yet, so nobody using the website's public key can read or change these rows. I see them in the Supabase dashboard (Table Editor), which uses my account.

The exact SQL is in [`supabase/01_create_table.sql`](supabase/01_create_table.sql).

### What's not included (on purpose)

No website changes, no login, and no other tables. The website still saves workouts in the browser; this table is a separate first step.

## The rows

Three exercises from this week, added on 13 Dec 2026. `id`, `created_at` and `completed` filled themselves in.

| id | workout_date | exercise | muscle_group | sets | reps | weight_kg | completed | notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 2026-12-10 | Deadlift | Back | 3 | 5 | 100.00 | true | (empty) |
| 2 | 2026-12-12 | Back Squat | Legs | 3 | 8 | 80.00 | true | (empty) |
| 3 | 2026-12-13 | Bench Press | Chest | 4 | 10 | 60.00 | true | (empty) |

The SQL is in [`supabase/02_insert_rows.sql`](supabase/02_insert_rows.sql).
