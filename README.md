# Lock-In

One app for training, food and recovery, with a coach that speaks up when something should change.

- **Today** shows what to do now: the workout, the run, what to eat, and advice from the coach.
- **Plans** are built from a sentence. The coach fills in what it understood, asks what is missing, and drafts workouts, runs, cooking days and meals. You edit the draft by hand or by asking, and one tap starts it. One tap also undoes it.
- **Workouts** are pre-filled. A tap logs a set and starts the rest timer. Weights go up when you are ready for it.
- **Food** has a diary, recipes with macros worked out from the ingredient list, cooking days with shopping lists, and a built-in table of common foods (English and Finnish names).
- **Progress** covers weight, waist, photos, lifts, activity and sleep.

It installs to the home screen, works offline and keeps its data on the device. An account is only needed to sync between devices.

## How the advice works

- The advice comes from tested rules in `src/core`, not from the AI. It works without an AI key.
- The AI handles conversation, plan drafts, recipes and food photos. It proposes changes, every proposal is checked in code, and nothing changes until you tap.
- Findings the advice builds on are listed in `src/core/evidence.ts` with a source and a strength. For other questions the coach searches PubMed for recent studies. Only topic words are sent.
- Personal limits (a fixed protein amount, low salt, a smaller calorie deficit for under-18s) are enforced in code, whatever the AI says.

The app gives general fitness information. It is not medical advice.

## Put it on your phone

1. Fork this repository, or push it to a public repository named `lock-in`.
2. On GitHub, open Settings, then Pages, and set Source to GitHub Actions. Every push to `main` is tested, built and published to `https://<your-username>.github.io/lock-in/`.
3. On an iPhone, open that address in Safari and choose Share, then Add to Home Screen.

Your data never goes into the repository.

## Connect an AI service

In the app: Settings, then Coach and AI. Paste a key from one of these:

- **Gemini**, <https://aistudio.google.com/apikey>. Free to start, sometimes busy.
- **Groq**, <https://console.groq.com/keys>. Fast, free to start, reads photos with its vision model.
- **Claude**, or any service with an OpenAI-compatible API.
- **Ollama** on your own computer: `OLLAMA_ORIGINS=https://<your-username>.github.io ollama serve`

Pick a second service under "If it's busy, use" and the app switches when the first one fails. Keys stay on the device. With an account they also sync, encrypted.

## Accounts and sync (optional)

`worker/` is a Cloudflare Worker that fits the free tier. Sign-up is by invitation, and each person's data is separate.

```bash
cd worker
npm install
npx wrangler login
npx wrangler d1 create lock-in        # copy the database_id into wrangler.toml
npm run db:migrate
npx wrangler secret put SYNC_TOKEN    # long random string (openssl rand -hex 32): setup code for the first account
npx wrangler secret put TOKEN_KEY     # another one: encrypts Withings and Oura logins
npm run deploy
```

Set `ALLOWED_ORIGIN` in `worker/wrangler.toml` to your own Pages address. To update the server later, run `npm run db:migrate` and `npm run deploy`.

- **First account:** Settings, then Account and sync. Enter the server address and create an account with `SYNC_TOKEN` as the code.
- **Inviting people:** create an invite on the same screen. A code works once and expires after 14 days.
- **Server address filled in for everyone:** add a repository variable `SERVER_URL` on GitHub with the Worker address.

Users never see each other's data. Whoever runs the server can technically read its database.

## Devices

- **Apple Health** (steps, energy, exercise, nutrition): a web app cannot read it directly, so an iPhone Shortcut sends the day's totals. The guide is in Settings, then Health and devices. Needs an account.
- **Withings:** create an app at <https://developer.withings.com/> with callback `https://<worker-address>/oauth/withings/callback`, then set the secrets `WITHINGS_CLIENT_ID` and `WITHINGS_CLIENT_SECRET`.
- **Oura:** create an app at <https://cloud.ouraring.com/oauth/applications> with redirect `https://<worker-address>/oauth/oura/callback`, then set `OURA_CLIENT_ID` and `OURA_CLIENT_SECRET`.
- **Strong, Hevy and Cronometer** exports can be imported under Settings, then Your data.

## Development

```bash
npm install
npm run dev      # http://localhost:5173/lock-in/
npm test
npm run build
```

```
src/core/      rules, plan and meal builders, evidence, catalogues. Plain TypeScript, tested
src/ai/        AI services, the coach conversation, plan drafting, recipes and photos
src/app/       actions that read and write data, and the changes the coach may propose
src/db/        local database, first-run data, sync
src/features/  larger pieces shared by screens
src/pages/     screens
src/ui/        design tokens in use: buttons, cards, sheets, charts, icons
worker/        optional server: accounts, sync, Withings, Oura, Apple Health
```
