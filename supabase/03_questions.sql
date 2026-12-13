-- Part 3: two questions I'd really ask my data. Run on 2026-12-13.

-- Q1: Which exercise did I lift the most weight on?
select exercise, weight_kg, sets, reps, workout_date
from public.workout_logs
order by weight_kg desc
limit 1;

-- Q2: What did I do in today's workout?
select current_date as today, exercise, muscle_group, sets, reps, weight_kg
from public.workout_logs
where workout_date = current_date
order by id;
