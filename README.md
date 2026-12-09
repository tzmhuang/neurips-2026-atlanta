# NeurIPS 2026 Atlanta — Interactive Schedule, Calendar & Poster Guide

A fast, mobile-first, zero-dependency static web app for browsing the **NeurIPS 2026 Atlanta Hub** (Georgia World Congress Center, Building C · Dec 9–13, 2026 · EST).

## What's Included
- **Interactive Calendar & Agenda View (Dec 9–13):**
  - 3 Atlanta Invited Talks, 3 Tutorials, 6 Oral Sessions (with all 25 individual 15-min Oral talks), 6 Poster Sessions, 26 Full-Day Workshops (Sat Dec 12 & Sun Dec 13), 3 Competitions, 5 Affinity Events, 7 Socials/Receptions/Meetups, and optional Coffee/Lunch Breaks.
  - Visual day timeline with overlap handling + clean chronological agenda list.
  - One-tap `.ics` export for individual events or your full starred itinerary (Apple Calendar / Google Calendar compatible).
- **All 1,778 Atlanta Posters (Sessions 1–6):**
  - Unified browser covering Wed Dec 9 (S1 & S2), Thu Dec 10 (S3 & S4), and Fri Dec 11 (S5 & S6).
  - Categorized into 12 research areas, with Oral/Spotlight filtering, Hall C1 board-row map (`A200s–A1300s`), direct NeurIPS & OpenReview links, and smooth paginated mobile scrolling.
- **Universal Instant Search:** Search across all events, oral talks, workshops, tutorials, 1,778 posters, authors, institutions, rooms, and board numbers (`#A920`) from one search bar.
- **Personal Plan & Hall C1 Walking Route:** Star events and posters (saved locally in your browser), detect schedule overlaps, and auto-sort starred posters by Hall C1 board number.
- **Venue & Logistics Guide:** Official GWCC Building C opening hours (Tue Dec 8 – Sun Dec 13), maps, Quiet/Prayer rooms, First Aid, and catering notes.

## Deploy to GitHub Pages (2 minutes)
1. Initialize and push this folder to a GitHub repository:
   ```bash
   git init
   git add index.html styles.css app.js data.js README.md
   git commit -m "Add NeurIPS 2026 Atlanta interactive schedule and poster guide"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
2. On GitHub, go to **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, and click **Save**.
4. Open `https://<your-username>.github.io/<repo-name>/` on your phone (you can also tap **Share → Add to Home Screen** on iOS/Android for an app-like experience!).

## Data Source
All schedule times, rooms, talks, workshops, tutorials, and poster assignments are extracted directly from the official `neurips.cc` 2026 program (`neurips-2026-orals-posters.json`, official Schedule, and Atlanta hub page) and converted to local Atlanta time (`America/New_York`, EST).
