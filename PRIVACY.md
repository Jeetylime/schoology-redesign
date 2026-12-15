# Privacy policy — Redesign for Schoology

_Last updated: December 15, 2026_

Redesign for Schoology is a browser extension that restyles Schoology and adds
student tools: your schedule, due work, search and notifications. It runs entirely in
your browser. **It has no server, collects no analytics, and sends your data to
no one**: not the developer, and not any third party.

## What it reads

- **Schoology pages you open**, and the same Schoology requests those pages
  make: your course list, To-Do and upcoming lists, notifications, messages,
  grades and course materials. This data is used only to show it to you.
- **PowerSchool (optional, off by default):** if you turn on PowerSchool sync,
  the extension reads your own signed-in PowerSchool pages (`ps.wcasd.net`)
  to show official grades and assignments. Chrome asks for this access when you
  turn it on. Turning it off removes the access.
- **Calendars (optional):** if you add a Google Calendar secret iCal link or an
  iCloud public calendar link, the extension downloads that calendar, without
  cookies, to show its events. Chrome asks for this access the first time.

The extension never reads your passwords and never runs on sign-in, test,
quiz or assessment pages.

## What it stores

Everything is stored **only on your device** with Chrome's extension storage:

- your settings, school schedule, course names and shortcuts;
- a cache of recently loaded data (courses, due work, notifications, messages,
  grades and materials) so pages open instantly;
- saved copies of some Schoology pages, used to show them instantly next
  time. These are kept for a limited time;
- notes you write in Quick Notes.

Uninstalling the extension deletes all of it. **Backup** files are created
only when you choose to save one, and contain only your setup.

## What it sends

- Requests to **Schoology**, on the site you're using, signed in as you. These
  are the same requests its own pages make. The only change it makes to
  your account is **Mark read** on a message, when you click it.
- With the optional features on: read-only requests to **PowerSchool** and to
  the **calendar links you added**.
- **Desktop notifications** (off by default) are shown by your own browser.
- **Submit my school** (only if you use it) opens a GitHub page pre-filled with
  your school's schedule: bell times, Day rotation, days off, plus the school
  name and city you type. It shows you exactly what's included first, and
  nothing is posted unless you press Submit on GitHub, where it becomes a public issue.
  Community schools that are added ship inside the extension; the list is
  never downloaded.

Nothing is sent to the developer or to any other server. The extension does
not sell, share or transfer user data, does not use it for advertising or
credit decisions, and does not use it for anything unrelated to the features above.

## Permissions

| Permission | Why |
| --- | --- |
| Schoology sites | Restyle the pages and read your courses, due work and messages |
| `storage` | Save your settings and the local caches above |
| `notifications` | Desktop notifications and reminders, when you turn them on |
| `scripting`, `declarativeNetRequestWithHostAccess` | PowerSchool sync only: read PowerSchool when you open it, and let its assignment lookup accept the extension's request |
| PowerSchool, Google Calendar, iCloud (optional) | Asked for only when you turn those features on |
| `alarms` (optional) | Daily due-work reminders, when you turn them on |

## Contact

Questions or problems: open an issue at
<https://github.com/Jeetylime/schoology-redesign/issues>.
