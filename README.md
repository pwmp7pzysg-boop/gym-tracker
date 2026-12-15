# Setline

A quick, private workout tracker. Start a workout, add exercises, log sets, finish, and watch your progress over time. Built with Next.js (App Router) and TypeScript.

Logging workouts needs no account and runs entirely in your browser. An optional account adds private videos, progress photos and a community wall: see [STORAGE.md](STORAGE.md).

## Run locally

Requires Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Other scripts:

| Command             | What it does                             |
| ------------------- | ---------------------------------------- |
| `npm run lint`      | ESLint                                   |
| `npm run typecheck` | Generates Next route types, then `tsc`   |
| `npm run build`     | Production build                         |
| `npm start`         | Serves the production build              |

## Supabase (optional accounts and media)

The app is linked to a Supabase project through two environment variables. Workouts stay in the browser; a copy is sent only when a signed-in user copies them, attaches a video to one, or finishes a challenge.

1. Copy `.env.example` to `.env.local`.
2. Fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Supabase: Project Settings → API). Use the **public** anon/publishable key only, never the `service_role` or secret key.
3. Restart `npm run dev`, then use **Settings → Cloud connection → Check connection**.

`.env.local` is git-ignored. The client lives in `src/lib/supabase.ts`.

## Where your data lives

- All workouts, custom exercises, settings, and any workout in progress are saved in this browser's `localStorage` under the key `setline.data`.
- The in-progress workout is saved on every change, so a refresh or closed tab doesn't lose it.
- Data does **not** sync between browsers or devices, and clearing site data for the app deletes it.
- The stored format is versioned (`version: 1`) and validated on load. If saved data can't be read, the app keeps the original under a separate `setline.data.unreadable.<timestamp>` key, tells you, and starts fresh instead of overwriting it.
- If the browser blocks storage (for example some private modes), the app says so and works in memory only.

## Back up and move your workouts

1. Open **Settings → Export backup**. This downloads `setline-backup-YYYY-MM-DD.json`.
2. In the other browser (or after clearing data), open **Settings → Import backup** and pick that file.

Imports are fully validated before anything changes. If you already have data, you're asked to confirm before it is replaced.

## Demo memberships

The **Membership** page shows three fictional plans (Basic 15 KWD, Plus 25 KWD, Premium 40 KWD per month). "Try this plan" asks for confirmation, then activates the plan locally; you can switch plans or cancel at any time.

This is entirely simulated: there is no payment form, card entry, payment provider, or charge. The selected plan is stored in `localStorage` under its own key, `setline.membership`, separate from workout data, so membership changes never touch workouts and are not part of the backup file. Workout logging, history, and progress work the same with or without a plan.

## Units

Switch between kg and lb in Settings. Every set stores the weight and unit it was entered in; switching only changes how weights are displayed (converted values are rounded to 0.1), so the original numbers are never altered.

## Project layout

```
src/app/          Routes: Today (/), /workout, /history, /history/[id], /progress, /videos, /community, /achievements, /membership, /settings, /admin
src/components/   Shell, set rows, exercise editor and picker, dialogs, progress chart
src/lib/          Types, storage store, validation, stats, units, built-in exercises, demo memberships
```
