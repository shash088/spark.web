# SPARK

Mobile-first campus workspace for SRMIST Ghaziabad.

## Hosting

Upload the extracted source to a GitHub repository and import the repository
into Vercel or Netlify. Build command `npm run build`. Output directory `dist`.
GitHub Pages alone serves static assets and cannot run the social API.

The hosting owner configures `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` for a
dedicated Turso database in the host's private environment settings.
Tables are created automatically. Never commit database credentials.
Students use the same app address. Camera scanning requires HTTPS.

## Data

Attendance, per-subject targets, class times, mess menus and themes stay in
the current browser. Profiles, friend requests and group membership use the
shared database. SPARK profile identity is tied to a browser cookie. Clearing
it loses access to that profile. The profile does not verify SRM enrollment.

Real Ghaziabad hostel and class schedules can be entered or imported from
CSV. The package has no current official menu, SRM NetID authentication, or
live academic feed. The portal link opens the official portal.

IDs allow 100,000 student IDs and 100,000 group IDs. This is a private pilot
build. Public rollout needs recoverable accounts and abuse controls.
