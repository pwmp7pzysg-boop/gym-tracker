-- Part 1: the table. Applied to Supabase project uucdnvdryvuokboejenu on 2026-12-13
-- (migration name: create_workout_logs).
create table public.workout_logs (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  workout_date date        not null default current_date,
  exercise     text        not null check (length(trim(exercise)) > 0),
  muscle_group text        not null check (length(trim(muscle_group)) > 0),
  sets         integer     not null check (sets > 0),
  reps         integer     not null check (reps > 0),
  weight_kg    numeric(6,2) not null check (weight_kg >= 0),
  completed    boolean     not null default true,
  notes        text
);

comment on table public.workout_logs is 'One row = one exercise done in a workout.';

create index workout_logs_workout_date_idx on public.workout_logs (workout_date);
create index workout_logs_exercise_idx on public.workout_logs (exercise);

-- No login yet: keep rows private. With RLS on and no policies,
-- the public (publishable/anon) key can't read or write this table.
alter table public.workout_logs enable row level security;
