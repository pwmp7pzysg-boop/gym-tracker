-- Part 2: three real rows from this week. Run on 2026-12-13.
-- id, created_at and completed fill themselves in.
insert into public.workout_logs (workout_date, exercise, muscle_group, sets, reps, weight_kg, notes) values
  ('2026-12-10', 'Deadlift',    'Back',  3, 5,  100, null),
  ('2026-12-12', 'Back Squat',  'Legs',  3, 8,   80, null),
  ('2026-12-13', 'Bench Press', 'Chest', 4, 10,  60, null);
