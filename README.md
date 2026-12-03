# Tally

A personal timesheet with weekly goals. Set a weekly hour target for each part of your
work (job search, study, German, Summer of Bitcoin, project building, seminar work), log
time on a calendar, and get a review of how the week went at the end. A job application
tracker with deadlines sits alongside it, on the same calendar.

React + TypeScript (Vite). There is no server and no account: data is kept in your browser
and saved to a JSON file on your computer after every change.

![Week](docs/calendar-week.png)

| Week review | Applications |
|---|---|
| ![Review](docs/review.png) | ![Applications](docs/applications.png) |

| Month | Dark theme | Phone |
|---|---|---|
| ![Month](docs/calendar-month.png) | ![Dark](docs/calendar-dark.png) | ![Phone](docs/phone-review.png) |

## Run it

You need Node 18 or newer.

```
npm install
npm run dev
```

Open http://localhost:5173 and choose **Start fresh**. Then click **Set up backup file** at
the top right and pick where the file goes (see "Your data" below).

To use it every day without a terminal, run `npm run build` and host the `dist` folder
anywhere static, for example Cloudflare Pages (free). The automatic file backup needs
`https://` or `localhost`.

## What's in it

| Screen | What it does |
|---|---|
| Calendar, week | A time grid for the week. Click an empty slot to log time there, click a block to edit it. Each day shows its total and a bar towards its share of the goal (✓ when reached). Application deadlines and interviews show along the top. **Mark off** turns a day into a rest day. The side panel shows each category against its goal and what's coming up in the next two weeks. |
| Calendar, month | Hours per day split by category, deadlines, and each week's hit rate in the right column. Click a day to open its week. |
| Timer | Pick a category in the top bar and press Start. It survives reloads and shows in the tab title. Stop logs the session and opens it so you can add a note and a focus rating. |
| Log time | Category, date, start and end (or just a duration), focus 1 to 5, what you worked on, and optionally which job application it was for. |
| Week review | The result for the week: a verdict, the goal hit rate, hours against the goal, goals met, days worked, on-track days, the current streak, average and longest session, average focus, and applications sent. Then the gap per category, hours per day against the daily goal, takeaways, the last six weeks, and your own notes on the week. |
| Applications | Applied → screening → interview → offer counts, applications sent this week against your goal, a table you can filter by status and sort by next date, inline status changes, and everything due in the next 7 days (overdue in red, within 3 days in amber). |
| Application | Company, role, link, source, location, work mode, salary, found and applied dates, CV/cover letter version, contact, notes, any number of dated deadlines (application, assessment, interview, offer response, follow-up), the status history, and the time logged against it. |
| Settings | Backup file, export and import, categories with colours and weekly goals, week start (Monday or Sunday), applications per week, theme. |

Light and dark themes (following the system by default), phone layouts, keyboard focus
styles, and reduced motion when the device asks for it.

### How the week is scored

- **Goal per category.** Each category has a weekly target in hours. The six default
  targets add up to 41 h and are placeholders: change them in Settings.
- **Days off.** A day marked off removes a seventh of every goal, so rest doesn't count as
  failure. The applications goal is scaled the same way.
- **Goal hit rate.** Each category counts only up to its own goal, then the total is divided
  by the total goal. Ten extra hours of project work can't hide five missing hours of German.
- **Verdict.** For a finished week: Goal met (100%), Strong week (80%+), Partly there (50%+),
  Off track. For the current week it compares with where you'd be if the goal were spread
  evenly over the working days so far (today counts by how much of 08:00–22:00 has passed):
  On pace, Nearly on pace, Behind pace, Well behind pace.
- **On-track day.** A working day that reached its share of the week's goal (total goal ÷
  working days). The **streak** counts on-track days in a row up to today; days off are
  skipped, not broken, and today only counts once it's on track.
- **Focus.** The average rating, weighted by session length, over sessions you rated.
- **Funnel.** Uses each application's status history, so one rejected after an interview
  still counts as having reached interview.

## Your data

Data lives in two places:

1. **This browser (IndexedDB)**, so the app opens instantly. Clearing browsing data, a
   browser reset or uninstalling the browser can delete it. Tally asks the browser not to
   clear it on its own to free space, which the Settings page reports.
2. **A JSON file you choose**, written after every change, in Chrome, Edge and Opera. Put it
   in Documents or a synced folder (OneDrive, Dropbox, Google Drive). Clearing browser data
   cannot touch it.

**If browser data is cleared**, open Tally, choose **Restore from a backup file** and pick the
file. Everything comes back, and saving to that file continues.

**After a browser restart**, Chrome asks again for permission to write to the file. The top
bar then shows **Reconnect backup file**: one click. Until then, changes are kept in the
browser only.

**Firefox and Safari** can't write to a file by themselves. Use **Download a copy** in
Settings now and then; the top bar turns amber when the last copy is more than three days
old and there are changes since.

**Two computers.** If you open Tally with the same file on another computer, it notices when
the file is newer than the browser and asks which to keep. It doesn't merge, so use one
computer at a time.

The file is plain JSON (`"app": "tally"`), so you can read it or process it with other tools.

## Things to know

- **No reminders**, by choice. Deadlines show in the calendar, the Coming up panel, and a red
  count on the Applications tab when something is overdue.
- **Times are local.** A session that runs past midnight is filed under the day it started.
  The longest single session is 16 hours.
- **Tested** with 17 unit tests and a scripted click-through in Chrome at desktop and phone
  sizes, in both themes, with no console errors. The backup file was tested against Chrome's
  private file system standing in for the file picker. The real picker, and the permission
  prompt after a browser restart, need a person to click, so try them once yourself: set up
  the file, restart the browser, reconnect.

## Tests

```
npm test            # unit tests
npm run typecheck
npm run build
```

The unit tests cover week boundaries for Monday and Sunday starts, daylight-saving changes,
month grids, durations past midnight, the week score (capping per category, days off,
on-track days, weighted focus, pace), the streak, the application funnel and deadline
ordering, laying out overlapping sessions, and reading backup files (round trip, wrong
files, newer versions, broken entries).

## Project layout

```
src/
  main.tsx               start the app
  App.tsx                top bar, routes, welcome screen, dialogs, toasts
  store.tsx              app state, saving to the browser and the backup file
  types.ts               the data model
  ui.tsx                 opening dialogs and navigating from anywhere
  lib/
    dates.ts             local dates, weeks, month grids, formatting
    stats.ts             week score, pace, streak, funnel, deadlines
    data.ts              defaults, checking and repairing loaded data
    storage.ts           IndexedDB, the backup file, export and import
  pages/
    CalendarPage.tsx     week grid, side panel, month view
    ReviewPage.tsx       the week review
    ApplicationsPage.tsx funnel, table, due list
    SettingsPage.tsx     data, categories, week, theme
  components/            session and application dialogs, timer, backup status, charts
  index.css              the whole look
tests/                   vitest
docs/                    screenshots
```
