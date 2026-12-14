# VandyPool

Split your Uber or Lyft to and from BNA with other Vanderbilt students.

A mobile-friendly web app built with **Next.js** (the website), **Supabase** (database,
sign-in and photo storage) and **Vercel** (hosting). Everything below has a free tier
except text messages.

## What's built

| Step | Feature | Main files |
| --- | --- | --- |
| 1 | Sign in with a @vanderbilt.edu email and a 6-digit code; quick profile; rider policy checkbox | `src/app/page.tsx`, `src/app/profile/` |
| 2 | Post a trip (to or from BNA, time window, meet-up spot on a campus map, people, bags) | `src/app/trips/new/`, `src/lib/spots.ts` |
| 3 | Matching, the matches screen, and gender / class-year filters that work both ways | `src/app/trips/[id]/`, `src/lib/matching.ts` |
| 4 | Ride group page: members, live group chat, "I'm here", leave group, hand off booking | `src/app/groups/[id]/` |
| 5 | "Check Uber" / "Check Lyft" buttons; the booker enters quotes; cheapest per person shown | `src/app/groups/[id]/price-check.tsx`, `src/lib/deeplinks.ts` |
| 6 | Receipt photo upload, exact fare split, pay-back button (Venmo, Zelle or Cash App), flag a receipt | `src/app/groups/[id]/receipt-upload.tsx` |
| 7 | Email and text alerts: new match, someone joins or leaves, 2-hour reminder, payment reminder | `src/lib/notify.ts`, `src/app/api/cron/reminders/` |
| 8 | Report / block, and a share-trip link for a friend or parent | `src/app/groups/[id]/report/`, `src/app/share/` |

The database rules (who can see what) live in `supabase/migrations/`, one file per step.
Phone numbers and payment handles are only shown to your group once it locks, 2 hours
before leaving. Gender is never shown to anyone.

## How matching works

- Every trip you post starts as a ride group of one.
- The matches screen lists other groups you could join: same direction, time windows that
  overlap by at least 15 minutes, 6 people max, bags that fit a standard car or XL, both
  people's filters include each other, and nobody has blocked anyone.
- Joining moves you into that group. The group leaves at the earliest time everyone can make.
- Groups lock 2 hours before leaving: no new joins, phone numbers appear, reminders go out.
- Ranking: bigger overlap first, then same meet-up spot, then groups with more people, then
  lowest estimated cost each.

## Set it up (about 30 minutes)

### 1. Supabase (database and sign-in)

1. Make a free account at [supabase.com](https://supabase.com) and create a project.
2. Open **SQL Editor**, paste all of `supabase/setup-all.sql`, and click Run (or run each file in `supabase/migrations/` **in order**, pasting the
   file's contents, click Run). Or, with the Supabase CLI: `supabase link` then `supabase db push`.
3. **Authentication → Sign In / Providers → Email**: keep Email on. Set the email OTP length to 6.
4. **Authentication → Emails → Templates → Magic Link**: replace the body with something
   like `Your VandyPool code is {{ .Token }}` so students get a code, not a link.
5. **Authentication → Emails → SMTP Settings**: set up custom SMTP (Resend works, see step 4).
   Supabase's built-in email only sends a handful of emails per hour, which is fine for
   testing but not for real students.
6. **Authentication → URL Configuration**: set Site URL to your Vercel address once you have it.
7. **Project Settings → API Keys**: copy the Project URL, the publishable key and the secret key.

### 2. Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
cp .env.example .env.local   # then fill in the values
npm install
npm run dev                  # open http://localhost:3000
```

### 3. Put it online with Vercel

1. Make a free account at [vercel.com](https://vercel.com) and import this GitHub repository.
2. Add the environment variables from `.env.example` in the Vercel project settings.
3. Deploy. Set `NEXT_PUBLIC_SITE_URL` to the address Vercel gives you, and put the same
   address in Supabase (step 1.6).

### 4. Alerts (optional at first)

The app works without these; alerts are just skipped.

- **Email**: [Resend](https://resend.com) (free tier). Verify a domain you own, then set
  `RESEND_API_KEY` and `EMAIL_FROM`. You can use the same account for Supabase SMTP.
- **Texts**: [Twilio](https://www.twilio.com). Texts cost about a cent each. US carriers
  require registering your number for app texts (A2P 10DLC or toll-free verification),
  which takes days to weeks, so start early. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`
  and `TWILIO_FROM`.
- **Reminders**: set `CRON_SECRET` in Vercel to a long random string. In GitHub, add
  repository secrets `SITE_URL` and `CRON_SECRET` (same value). The workflow in
  `.github/workflows/reminders.yml` then runs every 10 minutes.

## Before launch

- Check each meet-up pin on the map and fix the coordinates in `src/lib/spots.ts`.
- Update the estimated fares in `src/lib/rides.ts` each break.
- Try "Check Uber" and "Check Lyft" on an iPhone and an Android phone.
- Have a lawyer read the rider policy (`src/app/policy/page.tsx`).
- Check whether "Vandy" in the name needs Vanderbilt's permission.
- Reports show up in Supabase under **Table Editor → reports**.
