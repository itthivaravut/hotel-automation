# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

A single **Google Apps Script** (`.gs`) file that polls the Google My Business API every hour and sends a LINE Notify alert whenever a new review falls below a configurable star threshold. There is no build system, package manager, or test runner — the script runs entirely inside the Google Apps Script runtime.

> Note: `.claude/launch.json` references a Next.js dev server, but there is no Next.js application in this repo. Ignore it.

## Deployment Workflow

Google Apps Script has no local execution environment. All code runs in Google's cloud editor. Two ways to deploy changes:

**Manual (copy-paste):**
1. Open [script.google.com](https://script.google.com) and open (or create) the project.
2. Paste the contents of `google-reviews-line-notify.gs` into the editor.
3. Save and run functions from the editor's toolbar.

**CLI via [clasp](https://github.com/google/clasp):**
```bash
npm install -g @google/clasp
clasp login
clasp push          # upload .gs files to the bound project
clasp run <function>  # run a function remotely (requires GCP project setup)
```

## Initial Setup (one-time)

1. In the script editor, enable the **Google My Business API** under *Services*.
2. Edit the `CONFIG` object at the top of `google-reviews-line-notify.gs`:
   - `LINE_NOTIFY_TOKEN` — from https://notify-bot.line.me/
   - `GMB_ACCOUNT_ID` — format: `accounts/<id>`
   - `GMB_LOCATION_ID` — format: `locations/<id>`
   - `MIN_STAR_THRESHOLD` — reviews **below** this number trigger an alert (default `4`)
3. Run `setupHourlyTrigger()` once to register the time-based trigger.

## Key Functions

| Function | Purpose |
|---|---|
| `checkGoogleReviews()` | Main entry point — fetches reviews, filters low-rated, sends LINE alerts. Scheduled to run hourly. |
| `setupHourlyTrigger()` | Registers (or re-registers) the hourly time-based trigger. Run once after deploy. |
| `testLineNotify()` | Sends a test message to LINE to verify the token works. |
| `listAllReviews()` | Logs all reviews to Apps Script Logger for debugging. |

## Deduplication Logic

Notified review IDs are persisted in `PropertiesService.getScriptProperties()` under the key `notified_reviews` (JSON array, capped at the 500 most recent IDs to avoid storage overflow). A review is only alerted once regardless of how many times the hourly job runs.

## API Details

- **Google My Business API v4** endpoint: `mybusiness.googleapis.com/v4/{account}/{location}/reviews`
- Auth is handled automatically via `ScriptApp.getOAuthToken()` — no manual OAuth setup needed within Apps Script.
- `starRating` values from the API are strings (`ONE`…`FIVE`); `starRatingToNumber()` converts them to integers.
