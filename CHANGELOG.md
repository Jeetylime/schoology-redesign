# Changelog

All notable changes to Schoology Redesign. Versions are `1.0.N`, where *N* is
the commit number (set automatically by the pre-commit hook). Releases are
grouped by topic under `#` headings, each with a one-line summary; every
release is a `##` heading inside its group, newest first.

# Store-ready: any school, privacy & community schools

Ready for the Chrome Web Store: works for any school (with or without PowerSchool), asks for less access, has a privacy policy, and lets students share their school's schedule.

## 2026-12-15 — 1.0.131 · Redesign for Schoology

### Changed
- **New name: Redesign for Schoology.** A name that doesn't start with Schoology's trademark is safer for the Chrome Web Store. The short name is "Redesign", and the store description says it isn't affiliated with Schoology.

### Added
- **School submission issue template.** Submit my school uses it, so submitted schools get the `school-submission` label even from people who can't add labels themselves.

## 2026-12-15 — 1.0.130 · Any school, community schools, security pass

### Added
- **Community schools.** Students at any school can share their schedule so classmates can pick it during setup.
  - **Submit my school** (schedule dialog, All settings → School, the tour or search) asks for the school's name, city, district and website, and the first and last day of school. It shows exactly what's included, then opens a pre-filled GitHub issue. Nothing is posted until you press Submit on GitHub.
  - Only the schedule is included: bell times, Day rotation, days off and half days. No names, courses or grades.
  - Reviewed schools ship with the next update and appear under **Community schools** in the tour and in All settings. Nothing is downloaded. Maintainer steps are in `docs/COMMUNITY-SCHOOLS.md`.
- **Day rotation setting:** None, 2 days (A/B), or up to 10 days, in the tour, All settings and the schedule dialog. With None, "Day N" disappears everywhere and the badge reads "Today · Chem · 12 min left".
- **Privacy policy** (`PRIVACY.md`) for the store listing.

### Changed
- **Setup works for any school.**
  - On a first visit, WCASD's Schoology keeps Bayard Rustin. Any other Schoology site starts with no bell times, rotation or WCASD days off.
  - The tour's school step lets another school pick its rotation and enter bell times.
  - Choosing a school sets its Day number too.
- **PowerSchool and calendars ask for access when you turn them on** instead of at install. A small window explains why, then Chrome asks. Turning PowerSchool off gives the access back.
- **PowerSchool options only appear on WCASD's Schoology**, in settings, the tour and search.
- **README** describes the permissions and requests accurately.

### Fixed
- **Release zip** now includes the changelog, so What's new isn't empty.
- **Shared schedule files** keep the Day rotation.
- **Turning the rotation off and on again** keeps your Day number.
- **Two links** built from page data now go through the same safety check as every other link. The last `innerHTML` use was replaced with DOM calls.
- **Placeholder names** replace two real-looking names in code comments.

# Dark submissions, desktop notifications & inbox search

Submitting work looks right in dark mode, Schoology can notify you on the desktop, and search answers questions about your inbox.

## 2026-12-15 — 1.0.129 · Full-width top bar everywhere

### Changed
- **The top bar is full-width on every page.** It used to be centered at the page width on Home and other pages, but full-width on course pages. The page content keeps its width.

## 2026-12-15 — 1.0.128 · Desktop notifications just work

### Fixed
- **Desktop notifications** no longer need a separate permission. Turning on notifications for the Schoology site in Brave didn't grant them to the extension. Now they're part of the extension itself, with no extra prompt or warning.

### Added
- **Desktop notification switches** in All settings and in Developer → Pop-outs: the main switch, plus one for each kind (notifications, messages, posts and pop-outs).

## 2026-12-15 — 1.0.127 · Desktop notification tests

### Added
- **Developer → Pop-outs → Desktop notifications** has tools for testing desktop notifications:
  - **Status:** whether Brave has given permission, whether notifications are on, and which kinds are.
  - **Test buttons:** a sample of each kind (Notification, Message, Post, Pop-out). Tests skip the on/off setting and the once-only filter, but still need Brave's permission.
  - **Run the inbox check now** checks for new notifications and messages without waiting.
  - **Forget what was announced** clears the record of what's already been shown.

## 2026-12-15 — 1.0.126 · Dark submission boxes, desktop notifications, inbox questions

### Added
- **Desktop notifications** for new Schoology notifications, messages, Recent Activity posts and pop-outs raised in a background tab.
  - **Turning them on:** use the switch in the extension's toolbar menu (Brave asks for permission), then pick which kinds you want.
  - **Clicking one** opens the right page.
  - **When they work:** while a Schoology tab is open, even in the background. Each item notifies once, however many tabs are open.
  - **Testing:** Developer → Pop-outs has a test button.
- **Search answers about your inbox:**
  - "unread notifications" and "anything new" show your unread notifications.
  - "my messages" and "messages from west" show unread messages or your conversations with that person.
  - "what did I miss in chem" and "catch me up" show that class's notifications and this week's work.
- **Recent searches** show at the top when the search box is empty. Click one to run it again.

### Fixed
- **Schoology's submission box in dark mode:**
  - **All tabs:** the tab strip and button bar are no longer white, and the buttons no longer run off the edge or cover the comment box.
  - **Upload:** the file buttons can be seen.
  - **Create:** the editor is dark, with light icons.
  - **Resources:** your files sit beside the folder tree, and Import is the main button.
- **The text editor in dark mode:** comments, messages and discussion replies have a dark editing area, toolbar and menus.
- **Google Assignments and other outside tools** are shown dark in dark mode. A "Dark view for this tool" switch turns it off per tool, if pictures look wrong.
- **The "Submit Assignment" button** shows a white icon instead of a green square.

# Smarter search

Search understands plain questions and answers them from your schedule, To-Do list and PowerSchool, with a guide to everything you can type.

## 2026-12-14 — 1.0.125 · Ask search anything

### Added
- **Answers in search.** Ask in your own words, and the reply shows above the results.
  - **Your day:**
    - "next class" → which class, when, and how long until it starts.
    - "what period is it", "how long until the bell", "when does school end", "when is lunch", "my schedule tomorrow".
  - **Days and breaks:** "what day is it", "is there school friday", "when is winter break" (with the school days left and the day you're back), "what time is it".
  - **Work:** "what's due tomorrow", "homework this week", "tests this week", "english homework" and "overdue" give a count, then each assignment to open. "Missing work" lists what PowerSchool has as missing.
  - **Classes:**
    - "my grade in chem" and "my grades" give PowerSchool grades and your average.
    - "who teaches history" and "email my english teacher" give the teacher, room and email, and Enter starts an email.
    - "what room is cs in" gives the room.
    - "chem updates" and "english grades page" open that page of the class.
  - **Quick math:** "45/50" → 90%, "38 out of 42", "(88 + 92 + 79) / 3". Enter copies the result.
- **The search guide.** Type `?` or "what can I search" for every kind of question, as clickable examples, plus tips. It's also under Actions as "Search guide".
- **Understanding your wording:**
  - **Spellings:** "what's", "tmrw", "hw" and "tonite" work.
  - **Dates:** today, tonight, tomorrow, friday, next monday, this week, next week, dec 15 and "in 3 days".
  - **Course nicknames:** chem, cs, comp sci, pre-calc, math, ela, history, cyber, gym and more, plus initials and your short names.
- **Typos are fine everywhere in search:** "chemestry", "calender" and "grdaes" still find the right thing. Filler words are skipped, so "open my english class" finds English.

### Fixed
- **The top-bar due chip** on a page opened in a background tab stayed empty for up to a minute. It now fills in as soon as you look at the tab.

# Speed & consistency

Measured every page and fixed the slow spots, then put sizes, corners and chips on the design tokens so everything matches and follows your settings.

## 2026-12-14 — 1.0.124 · Speed and consistency pass

### Changed
- **Text sizes:** every hard-coded text size now uses the type scale (283 of them, 20 different sizes before), so all text follows your text-size setting. Two small steps, 11 and 12px, were added to the scale.
- **Corners:** every hard-coded corner radius now uses the theme's (196 of them). Themes like Frosted Glass and Developer Mono now apply everywhere.
- **Filter chips:** What's due, Recent Activity, Calendar and the account menu's notification filters share one size, one selected look and one count badge. Schoology's "Most Recent" button matches the chips beside it.
- **Section labels** ("TODAY · DAY 4", "JUMP TO", …) share one letter spacing, and font weights use the weight tokens.

### Performance
- **Saved copies:** the instant-page copy is no longer re-made after every visit when it's under 15 minutes old. This saves 40–60 ms per page on Home and Grades, and the work now waits for an idle moment.
- **Course lookups** use a table built once instead of scanning the course list for every course link (26 ms on Grades).

### Added
- **Developer → Health → Speed on this page:** how soon after Schoology finished building the page the redesign was ready, and every job that took over 8 ms.
  - Slow jobs also show in the browser's performance timeline as "sgyr: …".
  - Idle jobs are labeled.

# Short names, tests & polish

A live test of every page after the feature pack, with the fixes it found. Also short course names, one shared timer and an automated test suite.

## 2026-12-13 — 1.0.123 · Short names, fixes from a live test, tests

### Added
- **Short course names** where space is tight: your day on Home, the week planner, the tab timer, the top-bar chip and the toolbar popup.
  - **Automatic:** long names get short, e.g. "Organic Chemistry & Forensics" → "Organic Chem", "US History: 20th Century" → "US History", "Computer Science A" → "Comp Sci A".
  - **Your own:** set one in the new "Short name" field in Customize courses.
- **Developer → Pop-outs → "Test the new-post alert"** reads your real feed and shows the alert as if your two newest posts were new. Nothing is marked as seen.
- **Automated tests** (`dev/tests/`) for course names, settings, safe links, the pretend clock, the school schedule and feed reading.
  - Run `node dev/tests/run.js`, or open `dev/tests/index.html` in a browser for the two tests that need one.

### Changed
- **One shared timer** replaces about a dozen separate ones.
  - It ticks every 15 seconds on the clock, so countdowns change right on the minute.
  - Background tabs pause everything except the tab-title timer, and catch up when you come back.

### Fixed
- **What's due rows on Home** no longer leave a blank strip under each assignment. Add time and Snooze sit on the course line, and Add time shows its text instead of dots.
- **The calendar hover card** never appeared, because Schoology's calendar swallowed the mouse events. It now shows, in place of Schoology's gray tooltip.
- **Course pages** hide Schoology's "Upcoming" list when it only repeats "Due in this class".
- **Assignment pages:**
  - "Add to menu" sits next to "Copy link".
  - "Add to calendar" is a proper button.
- **Grades:** the history line is neutral grey, with the change in its tooltip, so it can't contradict the quarter-change chip beside it.
- **Calendar Agenda** leaves out empty days.
- **Messages:**
  - The select-all checkbox no longer overlaps New Message.
  - The filter box is a compact pill.
- **The pretend clock** now also moves the greeting and the top-bar Day chip, and the countdown ring takes the course's color.
- **Priorities:** "Start" on work missing in PowerSchool opens that class instead of the Grades page.
- **Link safety:** links like `//other-site.com/…` were allowed through; only ones back to Schoology are now. The new tests caught this.

# Recent Activity alerts

A pop-out when teachers or groups post something new.

## 2026-12-13 — 1.0.122 · New post alerts

### Added
- **A pop-out for new posts in Recent Activity**, e.g. "New post · Pre-Calc Hon" with who posted and the first line, or "3 new posts in Recent Activity".
  - **Clicking it** opens Home showing just the new posts. If you're already on Home, the page reloads with them.
  - **Checks** run about every 4 minutes and when you come back to a tab. All open tabs share one check, and the same posts never alert twice.
  - **Seen posts:** posts you've already seen on Home don't count.
  - **Turning it off:** use the "New posts in Recent Activity" switch in All settings, quick settings or Minimal's View menu. It's also off in Minimal mode and when pop-outs are off.
- **Developer → Health** lists the Recent Activity feed.

# Developer mode & Home polish

Developer mode rebuilt around a time override that actually works, a redesigned school-day card on Home, and fixes found reviewing the feature pack.

## 2026-12-13 — 1.0.121 · School-day card, redesigned again

### Changed
- **Home's school-day card** has a new design, and all of its text stays on one line.
  - **Left:** a ring in the course's color counts down to the next bell, with the minutes in the middle. Beside it are the class, when it ends and what's next.
  - **Before school and between classes:** the ring counts down to the start of the next class.
  - **Days off and after school:** a sun or check mark in the ring, with the break countdown.
  - **Right:** the day as a list, with each period's start time, a stripe in the course's color and its name. More than six periods run into a second column. Finished classes fade, the current one is highlighted, and clicking a row opens the course.
  - **Days off:** the list shows the next school day, headed with its date and Day.
- The welcome tour describes the new card.

## 2026-12-13 — 1.0.120 · Developer mode redesign, new school-day bar

### Changed
- **Developer mode** (account menu → Developer) is reorganized:
  - A **live clock header** shows the time the extension thinks it is, the school day and the period. It turns amber while you're pretending.
  - **Four tabs:** Time, Pop-outs, Health and Data.
  - **Time:** a date and time box, nudges (−1 h, −15 m, +15 m, +1 h, +1 day), and jumps built from your bell schedule: Before school, In class, Class ends in 4 min, Passing, Study hall, After school, 7:30 PM and Day off.
  - **Pop-outs:** pop-outs are listed by name ("New grade", not `grade`), and the switches explain what they do.
- **The school-day bar on Home** has two rows.
  - **Top row:** now and up next, plus the Day pill.
  - **Bottom row:** a full-width line of period tiles in each course's color, sized by period length. Wide tiles show icon, name and start time; narrow ones show the name, and short periods just the icon.
  - **During school:** finished periods fade, and the current one is outlined and fills up as class goes on.
- **On days off** the bar shows "Next school day" with the date, instead of repeating the first class beside the tiles.

### Fixed
- **"Pretend it's…" now works everywhere.** It used to move only the pop-outs' own clock, so nothing on the page changed.
  - The time is now shared by Home, the top-bar chip, the tab timer, study hall, the planner, Today and pop-outs, and they update the moment it changes.
  - It lasts across pages in that tab, and a corner pill reminds you, with a Real time button. The toolbar badge always keeps the real day.
- **"Run time checks"** now fires even for pop-outs that normally show once.
- The **Email teacher** button on course pages had no link.
- The **week planner** and **Priorities** open with the lighter pop-up, so the page no longer stalls, and double-clicking can't open two.
- **Quick Notes and "Add to menu"** no longer pick up the class-timer prefix ("◷ 12m · …") as a page title.

# Feature pack & polish

A full bug-fix pass, then every idea from the feature review: a study hall priorities screen, tests that stand out, snooze and time estimates, a week planner, grade history and goals, calendar filters and an agenda, a toolbar badge and reminders.

## 2026-12-13 — 1.0.119 · Feature pack and a bug-fix pass

### Added
- **Study hall screen.** When your current class is a study hall, a pop-out offers your plan, and Home shows your top three priorities with the minutes left.
  - **The plan:** a countdown to the bell, then a ranked list of what to do. Overdue and PowerSchool-missing work comes first, then tests within two days, work due tonight, and the rest by due date.
  - **Each item** gives its reason ("Test tomorrow · study for it") and your time estimate. "Fits now" marks what fits in the minutes left.
  - **Buttons:** check items off, **Start** the top one, or jump to focus mode or the week planner.
  - **Other times:** the same list opens from the command palette ("Priorities") or Minimal's Tools menu.
- **Tests stand out everywhere.** Titles with test, quiz, exam or assessment get a red Test tag in What's due, the due chip ("Test Tuesday"), the menu's due list, the Day pop-over, the week planner, the calendar and assignment pages. A **"Test tomorrow"** pop-out comes the afternoon before.
- **What's due on Home:**
  - **Snooze:** "Snooze" on a row hides it from every count until tomorrow morning. Snoozed rows are kept in their own list, and one click brings them back.
  - **Time estimates:** "Add time" on a row sets roughly how long it takes. The header then shows "About 1 h 20 m of work due by tomorrow".
- **Week planner** (`Alt+Shift+W`, the Day pop-over, the command palette or Minimal's Tools menu): the next five school days side by side. Each day shows its rotation Day and half or delay days, what's due (tests marked), events and your classes in order, plus overdue work and the next break.
- **More pop-outs:**
  - **Tomorrow preview** after the last bell, e.g. "Tomorrow: Day 4 · Chemistry first · 2 due · 1 test".
  - **Overdue**, once a day.
  - **Friday recap:** what you checked off, and what's due next week.
- **Class timer in the tab title**, e.g. "◷ 12m · Chemistry", during class and passing time. It can be turned off.
- **Break countdown** on Home after school and on days off ("Winter break in 6 school days"), and in the planner.
- **Course pages** get a column of cards:
  - **Due in this class**, including Missing from PowerSchool.
  - **Teacher:** name, room, absences and an Email button (PowerSchool).
  - **Notes:** that class's Quick Notes and open to-dos.
  - **"New"** on materials added since your last visit.
- **Assignment pages:** an **Add to calendar** button (an `.ics` file with a 2-hour alert). When PowerSchool has the item, its **Missing / Late / Collected** status and **score** are shown too.
- **Add to menu** on assignments and materials pins the page to your profile menu, and clicking again removes it.
- **Grades:**
  - **Attendance** per course and in the summary.
  - A **history sparkline** per course, from every sync.
  - **Goals:** pick one in an expanded course, and it shows as a tick on the grade bar. The summary then says "3 of 7 on goal".
  - **"New since you looked"**, listing newly graded work, with a dot on those courses.
  - All **teacher comments** in one list.
  - A **print / PDF** button with a clean print layout.
- **Calendar:**
  - **Course filter** chips (remembered between visits).
  - **Workload heat** along the bottom of busy days, where tests count double.
  - A **hover card** on events with the course, due time, To-Do status and Add to calendar.
  - An **Agenda** view listing the next 14 days.
- **Messages:**
  - **/messages** has a filter box.
  - **The menu's Messages view** has a search box.
  - **The menu's Notifications view** has All / Grades / Materials / Discussions chips.
- **Focus mode** (`Alt+Shift+F`, the palette, or Minimal's View menu) hides the side columns, course cards, pop-outs and Today button.
- **j / k** move through the page's main list in every mode, and **x** checks off the focused To-Do item.
- **Command palette:** Open next class, Week planner, Focus mode, Print grades, Share school schedule.
- **Share a school schedule:** under School schedule → Share, save your bells, rotation and days off as a file, or load a friend's.
- **Toolbar button:**
  - **A badge** with work due today and overdue.
  - **A Today card** in its menu: the current or next class and what's due, without Schoology open.
  - **An optional daily desktop reminder** at a time you pick. It asks for the notifications permission only when turned on.
- **PowerSchool sync** now keeps each teacher's email and room and each course's absences and tardies.

### Fixed
- **Mouse clicks** no longer leave Schoology's blue focus box on links and buttons. Keyboard focus still shows the ring.
- **Grades:** the Current / Past switch no longer overlaps the summary, and Download Student Report lines up with the title.
- **Calendar:** Month / Week / Day is one track without seams.
- **My Courses:** every card's title is the same size, Honors / AP sit on their own line, and the period rows line up.
- **Course pages:** the stray "⋅" in "Upcoming" is gone, and "Complete" is a small pill.
- **Messages:** the sender line lines up with the subject, and the select-all box lines up with New Message.
- **Groups:** a managed group's options are a "⋯" in the corner instead of a blank gap.
- **Resources:** no empty band at the top.
- **Assignment pages:** the Fullscreen button has its icon again, and Prev / Next have themed arrows.
- **Settings:** "Instead of Home" fits its button, and the All settings preview matches the real menu.
- **Minimal:** What's due no longer has a double edge.
- **Nav menus:** the title had no defined text size.

### Notes
- Two ideas weren't built. Restoring drafts would mean writing into Schoology's forms, which the extension never does. A weighted GPA calculator isn't built because weighting differs by district.
- "What do I need?" and the category breakdown already existed in Grade Insights.

# Instant everywhere & modern pages

Instant pages reach most of Schoology, and Grades and Calendar get the new look.

## 2026-12-11 — 1.0.118 · Modern Calendar

### Changed
- **Calendar matches Home and Grades.** Styles only, so the look is in place before the calendar draws.
  - **No outer box:** the toolbar sits on the page, and the grid is its own rounded card.
  - **Toolbar:** ‹ › and Today are small pills, and Month / Week / Day is a segmented switch with the current view raised.
  - **Days:** weekends are a shade quieter, and today has an accent outline.
  - **Month events** are one line each: the course's subject icon in its color, then the title. The time is hidden there, because nearly every event says 6:59 pm. Hovering still shows the details, and Week and Day keep their times.

## 2026-12-11 — 1.0.117 · Instant pages everywhere, modern Grades

### Changed
- **Instant pages now cover most of Schoology**, not just course pages: Home, courses, assignments and materials, My Courses, Grades, Calendar, Messages, Groups and Resources. Search, settings and tests are never saved.
  - **Limits:** up to 24 pages and 5 MB in total, with the oldest dropped first. That stays well inside the extension's 10 MB of browser storage.
  - **Hidden parts stay hidden:** each saved copy remembers what the page was hiding (for example Home's original To-Do panel) and hides it again while the copy is on screen.
  - **Renamed** to "Instant pages" in All settings, the profile menu's settings and Minimal's View menu. The "How instant pages work" explainer lists the pages it covers and notes that clocks and countdowns show their saved time until the real page arrives.
- **The Grade Report now matches the new Home:**
  - **No outer box:** each course is its own card.
  - **A summary card** replaces the "Avg · GPA" pill in the toolbar. It has five tiles:
    - **Average**, colored by band.
    - **GPA**, an unweighted 4.0 estimate.
    - **Missing**, across all courses.
    - **Biggest change** since the last term, for example "↓ 16% · US History since Q1".
    - **Synced**, when PowerSchool last updated.
  - **Course rows** show, after the missing badge:
    - a **trend chip** (↑/↓ against the previous term)
    - a **grade meter** colored by band (90+ green, 80s blue, 70s amber, below that red)
    - the **letter** in the same color
    - the percent and the term
  - **Hide grades** also blurs the summary numbers, letters, meters and trends.
  - Opening a course, Insights, What-if, the filter, the term switch and PowerSchool sync are unchanged.

### Notes
- Not yet verified in the browser after these changes; that needs a reload of the extension.

# Help in settings

Plain-language explanations of how features work, right next to their settings.

## 2026-12-11 — 1.0.116 · All settings, regrouped

### Changed
- **All settings now has 8 sections instead of 13:**
  - **Appearance** includes Reading, under a Text sub-heading.
  - **Layout**, **Features** and **Profile menu** are unchanged.
  - **School** now includes Grades (PowerSchool sync).
  - **Accessibility & speed** now includes Performance.
  - **Shortcuts** is unchanged.
  - **About & data** brings together What's new, Backup & reset and Privacy & fonts.
- Every setting is still there. Links that used the old section names (What's new, Backup, Grades, Reading, Performance) jump to where those settings live now, and sub-headings hide while you search.

## 2026-12-11 — 1.0.115 · How instant course pages work

### Added
- **"How instant course pages work"** in All settings → Layout, a collapsible explainer under the Instant course pages switch. It covers:
  - **Saving:** a copy is saved after the page loads, only if you haven't touched it. Scripts, videos and frames are left out, so copies are usually 25–45 KB.
  - **Showing:** a picture only, which can't be clicked and which screen readers skip.
  - **Swapping:** the real page replaces the copy in the same frame.
  - **When it's skipped:** a different window width, theme, design, font or text size.
  - **Limits:** 12 pages, kept for 3 days.
  - **Privacy:** this browser only, not in backups, never sent anywhere.
  - **Its pop-outs**, and that turning it off deletes every copy.
- Searching settings for words like "cache", "privacy" or "saved copy" finds it.

# Group icons & a better tour

Every group gets a fitting icon you can change, and the welcome tour covers the newest features and opens what it talks about.

## 2026-12-10 — 1.0.114 · Group icons and an upgraded tour

### Added
- **Automatic group icons.** Each group gets an icon picked from its name, for example DECA → briefcase, Library → book, Class of 2028 → graduation cap, Volleyball → ball, Drama → mask, Band → music, Yearbook → camera, Robotics → robot, Key Club → heart, NHS → star and Student Council → megaphone.
- **An icon library to pick from.** 32 icons, including 14 new ones for clubs and teams: ball, trophy, microphone, drama, camera, film, robot, globe, heart, star, megaphone, leaf, gaming and flag.
  - **Where:** Settings → School & courses → **Group icons**.
  - Click a group to choose an icon. It's marked **Custom**, and "Use automatic" switches back.
- **Group icons appear** in the top bar's Groups menu (instead of Schoology's logos), Minimal's Groups menu, and the group chips on Home's Updates feed.

### Changed
- **The welcome tour is upgraded** (12 steps; steps for things not on the page are skipped).
  - **New steps:** the due chip ("What's due next"), Updates (compact cards, new-post highlights, course filters), and Your group icons (with **Change group icons**).
  - **Rewritten steps:**
    - "Your next few days" covers the calendar pop-up and Google/iCloud sync, with **See my next few days**.
    - "Your school day" covers the new bar, and "What's due" covers the filters.
    - "Make it yours" lets you pick Auto, Light or Dark right there, and has **Open All settings**.
- **The tour opens what it talks about:** the What's due list, the next-few-days calendar, the profile menu and its search. Each is spotlighted with the tour card beside it, and closes when you move on, go back or finish.

### Fixed
- **Stray "null" text on every tour step:** empty slots were being shown as text.
- **The tour's Day badge step was outdated.** It described old behavior.

### For developers
- New `content/group-icons.js` (`SGYR.groupIcons`: `get`, `auto`, `set`, `open`, `LIBRARY`; kv `sgyrGroupIcons`) and `styles/group-icons.css`.
- New icons were added in `dev/build-subject-icons.py` (45 icons in total).
- Tour steps can now `open` something and `spot` it, and a new `left-start` placement puts the card beside the target.

### Notes
- Tested live before these changes: the run-through found the "null" text and the outdated step. The upgraded tour hasn't been re-run yet; it needs a reload of the extension.

# Home, modernized

Home rebuilt: one school-day card, What's due filters, a compact Updates feed, and profile menu tiles whose labels fit.

## 2026-12-10 — 1.0.113 · Tidier Updates header

### Changed
- **The Updates filters stay on one row.** Too many courses or groups to fit now scroll sideways, with a soft fade at the edge, instead of wrapping onto a second line.
- **"Most Recent" sits at the right end of that row** instead of floating on its own. It goes back where it was if the redesign stops on the page.
- The tab switch, filter row and post cards now share one left edge.

### Notes
- Not yet verified in the browser. It needs a reload of the extension.

## 2026-12-10 — 1.0.112 · Course icons in the school-day bar

### Changed
- **The school-day bar's segments now show which class they are.** The segments are taller, and each one shows its course's icon in the course's color (flask, code brackets, sigma, shield and so on).
  - Past periods dim, the current one is outlined and fills up as it goes, and the next one is a little stronger.
  - Hover for the full name and times; click to open the course.
  - Previewed on the live Home page.

## 2026-12-10 — 1.0.111 · The school day as one slim bar

### Changed
- **The school-day card on Home is now one slim bar across the page.**
  - **Left:** the class on now, with its icon, name and minutes left (the name opens the course).
  - **Middle:** the whole day as one segment per period, stretching across the page.
    - Segments are sized by each period's real length and drawn in the course's color, with the first and last bell times at the ends.
    - Past periods are solid, the current one fills up as it goes, the next is a little stronger, and later ones are faint.
    - Hover a segment for its course and time; click it to open the course.
  - **Right:** Up next (class and start time), the Day, and a School schedule button.
- **Before school and between classes,** the left side counts down to the next class and the right shows the one after.
- **After school and on days off,** it says "School's out" or "No school today", and the bar shows the next school day with its first class.
- On narrow windows the segments get their own full-width line.

### Notes
- Not yet verified in the browser. It needs a reload of the extension.

## 2026-12-10 — 1.0.109 · Home polish pass

### Fixed
Found while going through Home in Brave; the styling fixes were previewed on the live page:
- **Feed posts are now real cards.** The site-wide feed styling had been overriding the new card style, so the card rules are now more specific.
- **School-wide posts get a chip too.** The "posted to" link is found after any arrow style (course, school or other), not just the course one, so filter buttons list every school, course and group that posted. All of Schoology's arrows are hidden.
- **No box around the whole feed.** Each post stands on the page as its own card, like the What's due card.
- **The first post was narrower** because the "Most Recent" dropdown floated beside it. Posts now start below it at full width.
- **The Recent Activity / Course Dashboard / Assignments switch** wraps tightly around its tabs instead of stretching across the column.

## 2026-12-10 — 1.0.107 · Cleaner school-day blocks

### Changed
- **Period blocks show icons, not cut-off names.** Each block in the school-day card shows the period and start time on one line ("P5 · 11:13"), with the course's icon large and centered below.
  - The full name, period and time appear when you hover, and screen readers still hear the course name.

### Fixed
- The What's due filter buttons now line up with the card's heading and list, instead of sticking out past its left edge.

## 2026-12-10 — 1.0.106 · Home fixes

### Fixed
Found on the live Home page:
- **The school-day card floated over the page**, covering the greeting, the What's due heading and the Upcoming Events column. It shared a class name with the top bar's Day badge and picked up the badge's floating position. It now has its own class name (`sgyr-sday`) and sits under the greeting.
- **The Updates filters showed "null"** where the empty "New" button would be. Empty buttons are now skipped.
- **A "Show More" filter appeared, and posts had no course chips.** The "posted to" link was misread as each post's Show More link. It's now read from right after the arrow, so the buttons list real courses and groups and every post gets its chip.
- **The Recent Activity / Course Dashboard / Assignments tabs** kept their old underline style, because the site-wide tab rules overrode the new one. The pill switch now applies.

### Notes
- Not yet re-checked after these fixes; that needs a reload of the extension.

## 2026-12-10 — 1.0.105 · A modern Home

### Changed
- **What's due: the counts are now filters.** The five count tiles and the "Up next" card are gone. Inside the What's due card, a row of buttons (All · Overdue · Due today · Due tomorrow · This week · Coming up, each with its count) narrows the list.
  - Overdue buttons are red and today's are amber. Empty buttons fade, and a filter falls back to All when its group empties.
- **One school-day card** replaces the Now/Next cards and the unlabeled period strip.
  - **Top line:** what's happening ("Now · Pre-Calculus · 36 min left · next Cybersecurity at 11:59"), the Day, and a School schedule link.
  - **Below:** a block per period with its time, course icon and name.
    - Finished periods fade, the next one is outlined, and the current one fills up as the period goes on.
    - Each block opens its course.
  - After school and on days off, it shows the next school day's periods.
- **Recent Activity is now compact Updates cards:**
  - A rounded card per post, with a small round photo and a course chip (with subject icon) instead of the green "posted to" arrow.
  - Long posts show a few lines with a fade; click the text to open them. Images are capped to a small size.
  - **New since your last visit:** marked with an accent stripe.
  - **Filter buttons:** All · New · each course or group that posted, with counts. They also apply to posts loaded with "More".
  - The "Post: Event" bar is hidden, and the Recent Activity / Course Dashboard / Assignments tabs are a pill-style switch.

### Notes
- Not yet verified in the browser. It needs a reload of the extension.
- The last-seen time is kept on this device (`sgyrFeedSeen`).

## 2026-12-10 — 1.0.104 · Tile labels fit

### Fixed
- **"Notifications" no longer gets cut to "Notifica…" in the profile menu.** A tile's unread count now sits on the corner of its icon, like an app badge, instead of on the label's line. The label keeps its normal size and uses the tile's full width.

# Calendar: Google & iCloud

The Day badge opens your next few days, with Google and iCloud calendars alongside school events and due work.

## 2026-12-09 — 1.0.103 · iCloud Calendar too

### Added
- **iCloud calendars** in the Day badge's calendar. In Calendar (Mac, iPhone or icloud.com), share a calendar as a **Public Calendar** and paste its `webcal://p…-caldav.icloud.com/published/…` link into **Connect a calendar**.
  - You can mix iCloud and Google calendars; each one gets its own color.
  - Clicking an iCloud event opens iCloud Calendar.
- The setup panel explains both services ("Connect a calendar"), and error messages cover either one.

### Privacy
- New permission: read `*.icloud.com`. Only Apple's published-calendar links are fetched, and only from Apple's `p…-caldav.icloud.com` servers.
- Anyone who has an iCloud public calendar link can view that calendar. The extension keeps the link on your device, leaves it out of backups, and only sends it to Apple.

### Notes
- Not yet tested with a real iCloud link.

## 2026-12-09 — 1.0.102 · Your next few days, with Google Calendar

### Added
- **The Day badge opens a calendar of the next few days:** 5 days side by side (3 on narrow windows).
  - ‹ › move a few days at a time, and "Today" jumps back.
  - Each day shows its weekday and date and its school Day ("Day 3", "No school", "Weekend"). Today is outlined.
  - Each day lists, all-day items first and then in time order:
    - your **Google Calendar** events, in each calendar's color
    - **Schoology events** from your Upcoming list
    - **due work** in amber ("Due 6:59 PM · Lab")
  - Clicking an item opens it, and Google events open that day in Google Calendar.
  - The footer has School schedule (the old click action), Google Calendar, and Open Schoology calendar.
- **Google Calendar connection** (read-only).
  - To connect: paste a calendar's **Secret address in iCal format** (Google Calendar → Settings → your calendar → Integrate calendar). The pop-up shows these steps, and you can add several calendars and remove any of them.
  - Events refresh when the pop-up opens and the saved copy is over 15 minutes old.
  - Repeating events (daily, weekly by weekday, monthly, yearly), skipped dates, moved single instances, cancelled events and all-day events are handled.

### Privacy
- The secret address stays in this browser. It isn't included in backups, and it's only sent to calendar.google.com, without cookies.
- The background worker only fetches `https://calendar.google.com/calendar/ical/…/basic.ics` addresses, and checks that the answer is a calendar that stayed on Google.
- New permission: read `calendar.google.com`.

### Notes
- Not yet verified in the browser. It needs a reload of the extension. The iCal reader was tested on sample calendars.
- Limits:
  - Schoology events come from the Upcoming list, which shows the next 10.
  - Google events set in a different time zone show in that zone's clock time.

### For developers
- New `content/google-calendar.js` (`SGYR.gcal`: feeds, add/remove, refresh, cached; kv `sgyrGcalFeeds`, `sgyrGcalCache`).
- New `content/day-calendar.js` (`SGYR.dayCalendar.open(anchor) / close`) and `styles/day-calendar.css`.
- New service worker message `sgyr:ics-fetch`.

# Top bar & profile menu

A slim top bar with your next deadline and current class at a glance, and no repeats between it and the profile menu.

## 2026-12-09 — 1.0.101 · No repeats between the top bar and profile menu

### Changed
- **The top bar is for information at a glance; the profile menu is for doing things.** Nothing appears in both anymore:
  - **Removed from the top bar:** the Calendar, Grades and Quick Notes buttons. They're already tiles and rows in your profile menu.
  - **Removed from the profile menu:** the Due row and the "Done for today / next class" row, plus "Day 1" next to your name (the date stays). The top bar's due chip and Day badge show these all the time.
- The top bar is now **[ Due chip ] [ Day · class ] [ avatar ]**.
- **On narrow windows** the menu brings back what the bar hides: the Day/class row below 1024 px, and the Due row below 768 px.
- The profile menu editor doesn't offer "Due" while the bar shows the due chip.

### Fixed
- **Pop-outs covered the top bar.** "Updated to…", "Loaded instantly" and the other pop-outs used to slide in left of the avatar, right over the due chip and Day badge. While the top bar's group is shown, they now drop down below the avatar.
  - Checked on the live course page.

## 2026-12-09 — 1.0.100 · Your day at a glance, in the top bar

### Added
- **Due chip** in the top bar: the next thing to hand in and when ("Due 6:59 PM", "Due tomorrow", "Due Fri"), with "+2" when more is waiting.
  - It turns amber when something is due today, red when something is overdue, and shows "All caught up" when nothing is due.
  - Clicking it opens the What's due list.
  - It works on every page (it uses the To-Do list saved from Home), and items you checked off are left out.
- **The Day badge names the class:** "Day 1 · Computer Science A · 12 min left", or "Day 1 · Next: English 11 10:02" before school and between classes. Clicking it still opens School schedule.
- **Quick actions:** Calendar, Grades, Quick Notes, and Today (shown only when Today is on).
  - Grades opens the Grades view in your profile menu.
  - Grades shows a dot for a day after a new grade arrives, and hovering it names the grade.
- Everything refreshes every minute and when you come back to the tab.
- On narrower windows the due chip keeps only the time and count; on phones the chip and actions are hidden.

### Notes
- Not yet verified in the browser. It needs a reload of the extension.

### For developers
- `content/topbar.js` builds the due chip (`SGYR.homePage.dueSoon` / `cachedDue`) and the actions. It also adds `SGYR.topbar.refresh()`.
- The Day badge text comes from `SGYR.schedule.status()` with the class's simplified name.

## 2026-12-09 — 1.0.99 · A really slim top bar

### Changed
- **Removed the Search box from the top bar.** It repeated the search in your profile menu, which ⌘K already opens.
- **The top bar is now about 45 px tall** (it was 61). The logo, Courses/Groups buttons and the Day badge are a little smaller to fit. On the right are just the Day badge (with the current class) and your avatar, lined up with the page content.

### Fixed
- **The bar never actually got shorter.** Schoology fixes its header, nav, list, items and the Courses/Groups buttons at 60 px, so the 52 px setting in 1.0.97 changed nothing.
  - The redesign now sets the height on all of them. The outer header rule uses a more specific selector, because Schoology's equally specific rule loads later.
  - Checked on the live Home page: the bar is 45 px, everything is centered in it, and the Courses dropdown opens just below it.
  - Phone widths keep the 60 px bar that Schoology's narrow layout needs.

## 2026-12-09 — 1.0.98 · One search box

### Changed
- **Removed the "Jump to… ⌘K" box from Home.** Search now lives in one place: the top bar (or Minimal's menu bar). The shortcut works the same everywhere. Home's Calendar and Grades buttons stay.

## 2026-12-09 — 1.0.97 · A slimmer, smarter top bar

### Changed
- **The top bar is redesigned** (Full and Balanced; Minimal keeps its menu bar). It used to put everything at the far left, with the avatar against the window edge and empty space in between.
- **Slimmer:** 52 px tall instead of 65 px. The logo mark, wordmark and Courses/Groups buttons are a little smaller to match.
- **Lined up with the page:** the bar uses the same edges as the page column (Schoology's 1240 px), so the logo sits over the page title and the avatar over the right column. Full-width course pages still use the whole window.
- **One group on the right:** Day badge · Search · avatar.
  - **The Day badge tells you what's happening now:** "Day 1 · Period 3 · 12 min left" during class, "Day 1 · Next: Period 4 at 10:02" before school or between classes, and just the Day otherwise (or "No school"). It updates every minute, and clicking it still opens School schedule.
  - **Search** is a new box that opens the command palette and shows your shortcut (⌘K). On windows narrower than 1100 px it shrinks to a magnifier icon.
  - The avatar menu and its dropdown work as before, now anchored in the group.

### Notes
- Previewed on the live Home page by applying the new styles there. The full module still needs a reload of the extension to be checked.

### For developers
- New `content/topbar.js` (`SGYR.topbar.start / stop / place`). It moves `#sgyr-day` and `#sgyr-am` into `#sgyr-tb`, which is positioned on the nav's right content edge.
- `--sgyr-header-h` is now 52px. The header nav width is set by `--sgyr-header-max` (default `min(layout max, 1240px)`; `none` on full-width course pages).

# Minimal, reimagined

Minimal mode becomes a small Mac-style workspace with a menu bar that controls all of Schoology.

## 2026-12-09 — 1.0.96 · Minimal menu bar polish

### Fixed
Checked live in Brave: every menu and panel, light and dark, accent switching, keyboard control, a course page, and switching between Minimal and Full.
- **Menu items that are links** (Home, My Courses, course pages…) showed in bold, because Schoology's link styling leaked into the menus. Every item is now regular 13 px.
- **Course names were cut short** ("Organic C…") by long period notes like "Period 1 · Period 2 on Day 2". The Courses menu now shows just the period ("Period 1"), and menus can be a little wider.
- **The selected appearance and accent color** were marked with a tiny "•". They now use a ✓, like macOS.
- **No focus box when a panel opens with a click** (it showed on "See all" and "Open Calendar"). Opening a panel from the keyboard still focuses its first control.
- **Today panel:** "School's out" no longer wraps in a narrow column, and event dates read "Jan 11" instead of splitting as "January / 11".
- **Settings → More:** the five tab labels no longer wrap (the new Features tab showed as "Feature / s").

## 2026-12-09 — 1.0.95 · Minimal, reimagined: a Mac-style menu bar

### Changed
- **Minimal mode is completely redone.** It is now a small, Mac-style workspace. Schoology's top bar is replaced by a thin, frosted menu bar that controls all of Schoology.
- **Menus on the left:**
  - **Schoology:** About, Settings…, Profile Menu…, Switch to Full Mode, Turn Off Redesign, Account & Sign Out…
  - **Go:** Home, My Courses, Groups, Grade Report, Calendar, Messages, Notifications, Resources, a More submenu, Back/Forward, and Search.
  - **Courses:** every course in period order, with its subject icon and period. Each has a submenu (Materials, Updates, Grades, Mastery). Also All Courses and Customize Courses….
  - **Groups:** your groups and All Groups.
  - **View:** Appearance (Auto/Light/Dark, High Contrast), Accent Color, Bigger/Smaller/Actual Size text, compact spacing, full-width course pages and instant course pages.
  - **Tools:** Search, Quick Notes, School Schedule, Customize Courses, Settings.
  - **Help:** Keyboard Shortcuts, What's New, Schoology Help Center.
- **Status items on the right:** today's Day, Search, Notifications and Messages (with unread counts), the date and time, and your avatar. Each opens a small frosted panel:
  - The notifications and messages feeds, with Dismiss and Mark read.
  - "Today": now and next class, and upcoming events.
  - Account and sign out.
- **Works like a Mac menu bar:**
  - Click a title to open it. While one is open, moving across the titles switches menus. Hovering an item opens its submenu.
  - The arrow keys, Enter, Escape and the first letter all work.
  - Real shortcuts are shown next to each item (your configured ones, or the `G` chords).
  - ⌘/Ctrl-click opens a new tab.
- **Simple look:**
  - The macOS light and dark palettes, with hairline borders and soft shadows.
  - The system font and a smaller 13 px base size.
  - One of eight macOS system accent colors (new setting **Accent color**: Blue, Purple, Pink, Red, Orange, Yellow, Green or Graphite; default Blue).
  - Design themes and backgrounds pause in Minimal and come back when you leave it.
- **Not a low-power mode anymore:** Minimal keeps full effects, including the frosted glass on the bar and menus. Balanced remains the mode for slower devices.
- The old avatar menu, Courses/Groups menus, Day badge and Quick Notes button are hidden in Minimal; the menu bar covers them all.
  - Anything that opened the profile menu (shortcuts, palette commands, "Edit profile menu") now opens the matching menu bar panel or All settings.

### Settings
- **Accent color** appears in Settings → Look and in All settings → Appearance while Minimal is on. Design theme and Background are hidden there with a note.
- The Performance descriptions now describe the new Minimal.

### Notes
- Not yet verified in the browser. It needs a reload of the extension.

### For developers
- New `content/menubar.js` (`SGYR.menubar.start / stop / refresh / openPanel`, `ACCENTS`) and `styles/menubar.css`. `styles/minimal.css` is rewritten, with the macOS tokens keyed by `data-sgyr-mac-accent`.
- New setting `macAccent`. `isLite()` no longer includes Minimal, and `styles/performance.css` now targets only `data-sgyr-perf="lite"`.
- New `SGYR.accountMenu.unreadCount(kind)` and `.originalButton(kind)`. `accountMenu.open()` hands off to the menu bar in Minimal.
- `.sgyr-only-minimal` and `.sgyr-not-minimal` classes show or hide settings by mode.

# All settings & menu editor

Every setting in one searchable pop-up with a live preview, a visual profile menu editor, and settings tabs that make sense.

## 2026-12-09 — 1.0.94 · Settings that make sense, changelog by topic

### Changed
- **Settings in the profile menu are reorganized** so every option is where you'd look for it. There are now five tabs instead of four:
  - **Look:** Theme (Auto/Light/Dark/Contrast, design theme, background) and Text (size, font, line spacing, text width).
  - **Layout:** Pages (density, full-width course pages, instant course pages) and Top bar (hide Grades, hide Resources).
  - **Features** (new tab): Today, Helpers (Quick Notes button, pop-outs) and PowerSchool.
  - **Menu:** the profile menu editor.
  - **More:** Performance (Mode), Accessibility, Backup and About.
- **What moved:**
  - Mode went from Layout to More → Performance.
  - Today, Quick Notes and pop-outs went from Layout to Features.
  - PowerSchool went from More to Features.
  - Instant course pages is now in the menu, not only in All settings.
- **All settings matches:**
  - The new **Features** section (Today, Quick Notes, pop-outs) replaces the Today section, and Layout keeps only layout settings.
  - The sections run in the same order as the menu's tabs.
- **The changelog is grouped by topic.** Releases sit under seven headings (for example "Grades: PowerSchool, insights & What-if"), each with a one-line summary.
  - In All settings → What's new, a **By topic / All releases** switch shows either the grouped view or every release in one list, newest first. Your choice is remembered.
  - In By topic, each group shows its version range and release count, and the newest group starts open.

## 2026-12-09 — 1.0.93 · New profile menu editor, popup fix

### Fixed
- **Toolbar popup was blank.** It showed only a dark box, so the redesign couldn't be turned back on from it.
  - Cause: the 1.0.89 rule that hides a page until the redesign has built it also matched the popup, which uses the same stylesheet but never marks itself as built.
  - The rule now applies only to Schoology pages (`html.sgyr[data-sgyr-page]`), and the popup marks itself as shown.
- **All settings search box:** removed the extra rectangle around the text field when it's focused. The search pill's own glow shows focus instead.
- Clicking a section in the All settings sidebar no longer leaves a focus box. Keyboard focus still shows one.

### Changed
- **New profile menu editor**, the same in Settings → Menu and All settings → Profile menu. It looks like the menu it edits:
  - **Tiles** are drawn like the real tiles (2 × 2, with their icons). Hover shows "Change"; clicking opens a picker below.
  - **The picker** has a search box and items grouped into Menu, Pages, Quick actions and Your courses, each with its icon. Enter picks the first match and Escape closes it.
  - In the picker, the tile's current choice is ticked. Picking an item that's already another tile swaps the two, and those items are marked "Swap".
  - **List rows** are drawn like the real menu rows. Drag to reorder, with a line showing where a row will land. Up, down and remove buttons appear on hover or keyboard focus, and always show on touch screens.
  - Settings shows "Always here" instead of a remove button, so the menu can't lose its way back to settings.
  - **Add an item** (a dashed button) opens the picker with two tabs. "Pages & actions" lists only items not already in the list. "Custom link" has a label, an address and a grid of icons.
  - **Reset to default** is at the bottom.
  - In All settings the live preview updates as you edit, and changes made in another tab redraw the editor.

### For developers
- New `content/menu-editor.js` (`SGYR.menuEditor.create({ compact })`) and `styles/menu-editor.css`. The old editor in `quick-settings.js` is kept only as a fallback.

## 2026-12-09 — 1.0.92 · All settings, in one pop-up

### Added
- **All settings is now a pop-up on Schoology.** The separate options page is gone, and every setting lives in one window over the page you're on. Open it from Settings → All settings, the command palette ("All settings"), the toolbar button, or What's new.
- **Sidebar:** a search box (press `/` to jump to it), the sections with icons, and a master on/off switch for the redesign. The section you're scrolled to is highlighted.
- **Search** goes across every setting, and also matches related words (e.g. "dark", "dyslexia", "chromebook", "hotkeys").
  - Matching words are highlighted in the labels, and each section link shows how many results it has. Sections with none fade out.
  - Enter jumps to the first result. Escape clears the search, and a second Escape closes the pop-up.
- **Live preview** on the right, with two views:
  - **Profile menu:** your real avatar, name, four tiles and list.
  - **Course page:** one of your courses, with folders, a paragraph of text, buttons and a grade.
  - Both are drawn with the redesign's own styles, so theme, design, background, density, text size, font and spacing changes show as you make them. Editing your tiles and list updates the mock menu immediately.
- **Sections:** Appearance, Reading, Layout, Profile menu, Today, Grades (PowerSchool), School & courses, Accessibility, Performance, Shortcuts, Backup & reset, What's new, and Privacy & fonts.
  - New here: the design themes are shown as small mock thumbnails in each theme's own colors.
  - Moved in from the old options page: the letter spacing, responsive navigation and instant pages settings, the school picker, the keyboard shortcut recorder, reset with an inline confirmation, Developer logging, the release notes, and the privacy and fonts notes.
- **Instant course pages pop-outs:** "Page saved on this device" (or "Saved copy updated") when a page is saved, and "Loaded instantly · From your saved copy · 5 min ago" when a page opens from its copy.
  - At most one per visit. They follow your Pop-outs setting.

### Changed
- The toolbar popup's **All settings** opens the pop-up in the current Schoology tab. On any other tab, it opens Schoology with the pop-up showing (`/home#sgyr-open=settings`).
- The "Updated to…" pop-out, What's new and the palette's settings command now open the pop-up instead of the options page.
- The manifest no longer has `options_ui`, so the extension has no "Options" page or menu item.

### Fixed
- Instant course pages: every Schoology tab kept a copy of each saved page in memory whenever one was saved (the shared storage watcher cached all keys). Saved pages are now skipped there.

### Responsive and performance
- Three columns on wide windows. The preview hides below 1080 px, and below 720 px the pop-up becomes a single column with the sections scrolling sideways.
- Balanced and Minimal modes drop the backdrop blur and animations. Reduce motion turns off the entrance animation and smooth scrolling. Older release notes are drawn only when opened.

### Notes
- Not yet verified in the browser. The code passes syntax, manifest and CSS checks, but the pop-up hasn't been opened live yet. That needs a reload of the extension.

### For developers
- New `content/all-settings.js` (`SGYR.allSettings.open(section?) / close / stop / isOpen`) and `styles/all-settings.css`.
- `SGYR.quickSettings.menuEditor()` (the profile menu editor, embedded in the pop-up). `SGYR.accountMenu.entry(key)` and `.profile()` for the preview.
- The service worker serves `CHANGELOG.md` (`sgyr:changelog`), and turns `sgyr:open-options` into opening Schoology with the pop-up.
- Content scripts accept `sgyr:open-settings` from the toolbar popup.
- `options/` was removed. `dev/build-page-preview.py` now builds only the popup preview.

# Instant pages & no-flash loading

Pages appear fully built with no flash of plain Schoology, course pages open from a saved copy, and notifications can be dismissed.

## 2026-12-09 — 1.0.91 · Instant course pages

### Added
- **Instant course pages.** While a course page loads, the extension shows how that page looked last time, fully themed and built, instead of a blank screen. When the real page is ready, it takes over in the same frame.
  - Schoology's server takes most of a second, and often more, to send a course page. The page used to stay blank for all of that wait.
- New setting in Redesign settings: **Instant course pages** (on by default). Turning it off deletes every saved page.

### How it works
- **Saving:** 1.5 s after a course page has been built, once the browser is idle, the finished page (`#body`) is copied to `chrome.storage.local` (`sgyrSnap:<path>`, listed in `sgyrSnapIndex`).
  - This only happens if you haven't clicked, typed, scrolled or touched the page, it is at the top, and no dialog or Today panel is open.
  - Scripts, frames, media, canvases, dialogs and large hidden blocks are left out, and event attributes are stripped. A Computer Science A page comes to about 25–45 KB.
  - At most 12 pages of up to 300 KB each are kept, for 3 days. An unchanged page isn't written again (a hash of the markup is checked).
- **Showing:** at document_start the saved copy is read alongside settings. As soon as `<body>` exists, the copy is placed after it.
  - Because it comes after the real `<body>`, the real elements always come first when anything looks up an element by id.
  - It is an inert, `aria-hidden` layer that copies `<body>`'s classes and text settings.
  - Measured on the live page: all 573 elements of the copy matched the real page in position and size, and computed colors matched too.
- **Removing:** at `DOMContentLoaded`, before any of Schoology's handlers or the redesign's modules run. In any case it is gone by the time the page is revealed or the redesign stands down. A CSS rule also hides it once `data-sgyr-shown` is set.
- **Only when the look matches:** a copy is shown only if the window width is within 24 px and every appearance setting is identical to when it was saved (theme, design, accent, surface, density, font, spacing, text size). Otherwise the page loads as before.
- The "hold back until relabeled" rules for course titles, grading periods and the course photo are paused while the copy shows, because the copy is already relabeled.

### Notes
- The copy shows the page as you last saw it. New items appear when the real page takes over, a fraction of a second later.
- Not yet verified end-to-end in the browser. The layout match was measured on the live page, but the full load → copy → swap sequence needs a reload of the extension.

### For developers
- New `content/instant-pages.js` (`SGYR.instant.early / remove / clearAll`), loaded before bootstrap, plus a page module `instant-pages` that does the saving.
- New `SGYR.appearance.signature()`. `html[data-sgyr-snap]` is set while a copy is showing.
- `performance` marks `sgyr:instant-shown` and `sgyr:instant-removed` record when the copy appears and leaves.

## 2026-12-09 — 1.0.90 · Dismiss notifications, mark messages read

### Added
- **Hover actions on notifications and messages.** Hover a row (or move keyboard focus onto it) and a small button appears on its right. This works in the profile menu's Notifications and Messages views, and in the Today panel's Notifications and Messages widgets.
- **Messages: "Mark read"** (unread threads only). It marks the thread read in Schoology itself, using the inbox's own Mark Read action: the form on `/messages`, with Schoology's form tokens. The row loses its unread dot, and the view's count drops.
- **Notifications: "Dismiss".** Schoology has no way to clear a single notification. Instead the item slides out of the list and stays hidden on later reads, everywhere the extension lists notifications. It also stops counting toward the unread chip on your avatar and the Notifications tile.
  - Dismissed items are remembered in extension storage (`sgyrDismissed`, the last 300).
- If an action fails, a short popup message says so and the button can be used again.

### Details
- Unread counts still come from Schoology's header. From that count the extension subtracts dismissed unread notifications, and messages marked read here.
  - The message adjustment lasts only until Schoology's own count changes, so nothing is subtracted twice.
- The saved copies (`sgyrFeedCache`) and the short-lived request cache are updated after Mark read, so reopening a view shows the new state immediately.
- The unread dot steps aside while the button shows. The button has an accessible name ("Dismiss: …" / "Mark read: …"). Animations are skipped with Reduce motion.
- Dismissals load at idle after start-up, never during it.

### For developers
- New in `SGYR.accountViews`:
  - `rowAction(kind, item, onDone, { name, headerCount })` returns the hover button (or `null`).
  - `unreadAdjust(kind, raw)` gives how much to take off Schoology's count.
  - `onCounts(fn)` runs when that changes.
- `SGYR.accountMenu.rawUnread(kind)` gives Schoology's raw header count.
- Notifications now carry a stable `key`, and messages carry their thread `id`.

## 2026-12-09 — 1.0.89 · Pages appear fully built

### Fixed
- Opening a course still showed a half-built page for a second or more: an empty header, the course photo and raw section title ("AP Computer Science A: 4(A-E)") instead of the icon tile and clean name, the Apps list spilled open, Schoology's "Student Progress" bar, and no filter bar or Upcoming column. It looked like plain Schoology, then everything jumped into place.
- Cause: Schoology's scripts hold DOMContentLoaded back. Measured on a course page in Brave, the first paint was at about 0.9 s, but the page modules could only start at about 1.75 s, and later on slower loads. Until then only the stylesheet applied.
- Now only the themed background shows while the page loads. The page appears in one go on the frame after the redesign has built it, after any deferred placement has run.
  - A 4 s timer always reveals the page, even if something goes wrong.
  - Turning the redesign off, or standing down on a page it doesn't handle, removes `html.sgyr`, so nothing is ever left hidden.

### For developers
- New `data-sgyr-shown` flag on `<html>`. `html.sgyr:not([data-sgyr-shown]) body` is `visibility: hidden` (see `styles/tokens.css`). Bootstrap sets the flag with `requestAnimationFrame` at the end of `startSession()`, or after `REVEAL_TIMEOUT` (4 s).

## 2026-12-09 — 1.0.88 · No more flash of plain Schoology

### Fixed
- Opening a course (or any page) could show plain Schoology for a second or two before the redesign appeared. The theme waited for settings from extension storage, and that read was tied to 11 other saved-data reads. When it ran past 400 ms, a safety timer revealed the unstyled page.
- The last applied look (theme, design, accent, density, font, text size and the other appearance options) is now kept in the site's own localStorage, which reads instantly. It is restored before the first paint, so every page is themed from its very first frame. Real settings load right after and correct anything that changed.
  - Only appearance values are stored, never courses or personal data. Every value is checked against a strict pattern before use, and unknown attributes are ignored.
  - The light/dark scheme is recomputed from the system setting when the theme is "System".
- Applying the theme no longer waits on the other saved-data reads; they still run alongside it.
- On the very first visit, before any look has been saved, the page stays hidden for up to 1.2 s (was 400 ms) while settings load.
- Turning the redesign off removes the saved look, so later page loads stay plain.

### For developers
- `SGYR.appearance.remember()`, `recall()` and `forget()` in `content/settings.js`. Bootstrap calls `recall()` at document_start and `remember()` after every `apply()`.

# Speed & security audit

A full performance audit (faster restyles, no start-up layouts, instant menus) and a security pass that also split the largest files.

## 2026-12-08 — 1.0.87 · Performance audit: snappier everywhere

### How this was measured
- Every page module, menu, view and dialog was timed on the live, signed-in site in Brave on a Mac. The test build was loaded into real Schoology pages (Home, a course's materials, Grades, Calendar, Messages, an assignment and My Courses).
- Each step was timed from the click or keypress until layout was done, under the Full, Lite and Minimal profiles, in all 7 design themes, light and dark.
- Home is a heavy page: about 9,500 elements, mostly Schoology's activity feed. Times below are from Home unless another page is named.
- Wherever a change could alter how things look, the computed styles of every element were compared before and after.

### At a glance (before → after)
- Full-page restyle: Home 205 → 90 ms, Grades 331 → 118 ms, Calendar 372 → 180 ms, course page 310 → 94 ms, Messages 317 → 78 ms. Plain Schoology without the redesign takes about 80 ms on Home.
- Start-up of the page module: course page 160–260 → 3 ms, Calendar 130 → 4 ms, Grades 125 → 5 ms. On Home, one forced layout of about 300 ms is gone.
- Account menu, first open after a page loads: ~70 → ~20 ms. Every later open: ~8–15 ms.
- Search palette: open 112 → 19 ms, close 124 → 2 ms. In Minimal, the first open went from 90 to 49 ms.
- Customize courses and School schedule: about 95 ms → about 5 ms to close, and 10–55 ms to open.
- First click into a search, filter or notes box: 30–55 → about 6 ms.
- Profile & account: up to 2.4 s of "loading" → shown in the first frame.
- Notifications, Messages, Due and Grades in the menu, and Today's widgets: drawn from the saved copy in the first frame, with no placeholder.
- Scrolling stays at 60 fps (90th-percentile frame about 17 ms) in every design theme.

### Styles: every restyle costs half as much
- **The problem:** 216 selectors ended in an `:is(…)` list, for example `… [data-sgyr-design="glass"] :is(.sgyr-due, .sgyr-card, #header, …)`. Chrome files each rule under its last class, id or tag so it only checks the elements that could match. A rule that ends in an `:is()` list can't be filed that way, so Chrome checked all of them against every element on every style change. That held even for design themes that weren't switched on.
- **Why it matters all the time:** Schoology adds or removes a class on `<body>` (`neon-mouse-navigation`) every time you switch between the mouse and the Tab key. That restyles the whole page, so the cost wasn't limited to page load.
- **The fix:** `prefix :is(A, B, C)` is now written as `prefix A, prefix B, prefix C`. Specificity is unchanged: an `:is()` takes the specificity of its most specific item, so less specific items are padded with selectors that never match (`:not(#sgyr-s)`, `:not(.sgyr-s)`, `:not(sgyr-s)`).
- **Files rewritten (19):**
  - `design-themes.css` (41 rules, the biggest cost on its own: about 70 ms per restyle), `base.css`, `layout.css`, `schoology-components.css`, `accessibility.css`
  - `account-menu.css`, `account-menu-views.css`, `header-menus.css`, `minimal.css`, `performance.css`, `schedule-ui.css`, `themes.css`, `today.css`
  - `pages/home.css`, `pages/courses.css`, `pages/grades.css`, `pages/assignments.css`, `pages/calendar.css`, `pages/messages.css`
- **How it was checked:** computed styles, pseudo-elements included, were identical on 9,000–16,000 elements per page. That held on Home, a course page, Grades, Calendar, Messages, My Courses and an assignment page; in all 7 design themes, light and dark; and in Lite and Minimal.
- **New tool:** `dev/expand-is-selectors.py` makes this rewrite and keeps specificity. Run it on any stylesheet that gains new `:is(…)` lists at the end of a selector.

### Start-up: no more forced layouts
- **Account menu** (`account-menu.js`): it read the header's position while starting up, which forced the whole newly styled page to lay out early (~300 ms on Home) and then lay out again. It now measures in the next frame, before that frame paints. CSS gives it a starting position (`top: calc(var(--sgyr-header-h) / 2)`, `right: 20px`) until then.
- **Day badge** (`schedule-ui.js`): same fix. Its position is read in the next frame instead of during start-up.
- **Grades** (`pages/grades.js`): working out whether each course is expanded read `offsetParent`, which forced a full layout (~110 ms). Those checks are now batched and run once, after the first paint, when layout is already up to date. They are cancelled if you leave the page.
- **Course page** (`pages/courses.js`):
  - The split reader's `<iframe>` was created empty. An empty frame fires `load` the moment it's inserted, and the handler then read the page's styles, forcing a full style pass (~150 ms). It also un-hid the empty frame. That handler now ignores a frame with no address.
  - The frame itself is now created the first time you open something in split view. Inserting an iframe costs about 15 ms, which most visits to a course never need.
  - The "Top" button's first check read `scrollY` / `innerHeight`, which forces a layout. It now happens in the next frame.
- **Calendar** (`pages/calendar.js`): finding the visible view read `offsetParent` (a full layout, ~100 ms). It now uses the inline `display: none` FullCalendar puts on hidden views, falling back to `offsetParent` only when that doesn't settle it. The Day labels are no longer cleared and redrawn when FullCalendar re-renders the same month and every label is still in place. Changing the schedule, or moving to another month, still relabels.

### Opening things: menus, palette, dialogs
- **Open on press:** the account menu, the Courses / Groups / Grades menus and the Today button open when the mouse button goes down, not when it comes back up (about 100 ms sooner). The click that follows is swallowed instead of closing them again. Keyboard and touch work as before. Closing the account menu that way returns focus to its button.
- **Account menu search box:** focusing a text box for the first time costs the browser 30–50 ms. The menu now paints first and focuses the search box right after that frame. If fresh data has redrawn the menu in the meantime, it finds the new search box.
- **Account menu tiles:** hovering the menu button also loads what the tiles show (next event, what's due) and redraws the hidden menu then. The click shows a finished menu instead of drawing it twice.
- **Dialogs without `showModal()`:** the search palette, Customize courses and School schedule used `showModal()`. That makes every other element on the page inert, which restyles the whole page on open and again on close (~95 ms each way on Home). They now use a non-modal dialog with:
  - a backdrop element of their own (clicking it closes the dialog);
  - `aria-modal="true"`;
  - Tab and Shift+Tab kept inside the dialog;
  - Escape to close;
  - focus returned to where it was.
  - The shared helper is `SGYR.dom.lightModal()` in `core.js`.
- **Search palette:**
  - Results built within the last minute are reused when it reopens, and if the same list is already drawn it isn't redrawn.
  - In Minimal, where the palette is the main search, it is built and its empty list drawn while the page is idle.
  - Each result's lower-case text and word starts are prepared once, not on every keystroke. Scoring is unchanged: 90 test queries gave identical scores.
- **Text boxes inside a form:** the first focus of a text box that isn't in a `<form>` makes Chromium's autofill scan every such box on the page (~50 ms on Home, paid again for each new box). Inside a form it reads just that form (~8 ms).
  - Wrapped in a form: the account menu search, the search view, the palette, the Courses / Groups filter, the course materials filter, the Grades filter, the Quick Notes text area, pinned banner and notes search, and the Customize courses list.
  - The form uses `display: contents` (it takes no part in layout) and never submits. The helper is `SGYR.dom.fieldForm()`.

### Saved data shows right away
- **Profile & account:** it used to open Schoology's profile dropdown out of sight on every page to read its links, which took up to 2.4 s each time. The links are now saved (`sgyrProfileLinks`) and drawn at once. The dropdown is read again only when there is no saved copy or it is a day old. The sign-out link carries a per-session token, so it is never saved; it is read when you press Sign out, and focus stays on Cancel.
- **Today:** the Notifications, Messages and Calendar widgets draw the account menu's saved copies at once, then update in place only if the fresh read differs. Before, each open showed placeholders until the network answered.
- **Home → What's due:** the list saved on your last visit is drawn at once, and Schoology's live To-Do list replaces it when it loads.
  - Schoology's To-Do panel starts as an empty placeholder (`#todo.hidden`). Until it fills, the saved list stays rather than flashing "You're all caught up". A 3-second fallback still shows "all caught up" if the panel really is empty.
  - Schoology fills the panel in two or three bursts within about 200 ms. Those now produce one redraw (150 ms debounce).
  - The saved list now also stores each item's kind (assignment, discussion, quiz) and section, so it looks the same as the live one.
- **Read into memory while idle:** after the page has loaded and gone quiet, these saved copies are read into memory in one storage call:
  - notifications, messages and next event
  - grades, grade trends, recent grades and PowerSchool trends
  - PowerSchool assignment lists
  - groups, recent pages and course materials
  - Today's layout, your first name, Quick Notes, pop-out memory and profile links
  - The first open of anything then draws from memory, not storage.

### Data loads before you click
- **Account menu button:** pointing at it or focusing it builds the menu and starts reading notifications, messages and the next event. This runs at most once every 20 seconds.
- **Rows inside the menu:** pointing at Notifications, Messages, Grades or your name starts that view's data.
- **Courses, Groups and Grades in the top bar:** pointing at one builds its menu ahead of the click and reads its list. Groups now draws from its saved list even while built ahead of time.
- **Today button:** pointing at it reads Today's layout and starts every widget's data. In Lite, the heavy Grade Report still waits for the click.
- **Grade Report courses:** resting the pointer on a course for 120 ms starts loading its PowerSchool assignments into the hidden panel, so the click opens a finished list. Sweeping the pointer down the list doesn't load every course.

### Network and storage
- **Skip unchanged writes:** saving data now skips the write when the value is the same as the last one this tab wrote. Every storage write is copied to every open Schoology tab, so repeated writes of large caches (grades, PowerSchool lists, feeds) cost every tab.
  - The tab's own write coming back is recognised, so it doesn't count as a change.
  - A change from another tab is noticed, and the next write goes through.
  - Notifications, messages and events are re-saved only when their content changes, not on every read.
- **No duplicate reads:**
  - Two first reads of the same stored item at once share one storage call.
  - The idle read-ahead never overwrites a newer value already in memory.
  - Account-menu requests are shared: a hover warm-up and opening the view never fetch the same thing twice.
  - The Calendar tile, its pop-out and Today's Calendar widget share one request for upcoming events.
- **PowerSchool lists:** an assignment list is no longer rebuilt when the fresh read matches the saved copy (they're usually identical). This also stops your filter, sort and what-if edits from resetting a moment after the list appears.

### Less background work
- **Waiting for Schoology elements:** while Schoology builds a page, the redesign used to search the whole document after every batch of changes. It now searches at most every 32 ms. That's a timer, so pages opened in background tabs work too.
- **Grades page:** it no longer re-syncs every course when the redesign's own panels (PowerSchool list, Insights, what-if) change their classes or styles.
- **Idle-only warm-ups:** warm-ups run only when the page is idle, at most once per interval, and stop when you leave the page. The background course-material crawl was checked: no long tasks while it ran.

### Brave
- **Auto chose Lite by mistake:** Brave reports made-up hardware details to resist fingerprinting. On an 8-core, 8 GB Mac it reports 4 cores and 4 GB, so Auto treated every Brave user as a low-end device and switched on Lite.
- **What Lite turned off:** the Grade Report read-ahead and the background material crawl, among other things.
- **The fix:** in Brave, Auto now goes only by ChromeOS and Data Saver, which Brave reports truthfully. The options page says "Brave hides its hardware details" instead of showing the made-up numbers.

### Fixed
- Quick Notes showed the word "null" under Checklist when the list was empty. The browser's own `replaceChildren` turns `null` into text.
- Home → What's due could flash "You're all caught up" for a moment before Schoology's To-Do list loaded.
- The split reader made its empty frame visible as soon as a course page loaded.
- Profile & account waited up to 2.4 s on every page before showing its links.
- Every Brave user was switched to Lite (see above).
- The "What's new" changelog in settings now shows nested bullet points instead of running them into the line above.

### For developers
- **New in `core.js`:**
  - `SGYR.idle(fn, timeout)`: run a function when the page is idle; returns a function that cancels it.
  - `SGYR.throttleWarm(fn, gap)`: run a function at most once per gap, for hover and focus warm-ups.
  - `SGYR.dom.lightModal(dialog, onClose)`: a non-modal dialog that behaves like a modal one.
  - `SGYR.dom.fieldForm(field)`: wrap a text field in its own form for autofill.
- **New elsewhere:**
  - `SGYR.settingsStore.kv.has(key)`.
  - `SGYR.accountViews.prefetch(kind)` and `upcoming()`.
  - `SGYR.palette.warm()`.
  - `dev/expand-is-selectors.py`.
- **Rule for new code:** don't read layout (`getBoundingClientRect`, `offset*`, `scroll*`, `innerHeight`, `getComputedStyle(...).x`) during a module's `start()`. Read it in a `requestAnimationFrame`, or after the first paint.
- **Live testing:** the live tests ran the content scripts in the page's own JavaScript, not in the extension's separate isolated environment.
  - Schoology replaces the page's `MutationObserver` with a wrapper (it looks like part of a monitoring script), and in some states that wrapper stops delivering changes.
  - A test setup like that must restore the browser's own observer (`window.WebKitMutationObserver`). The installed extension isn't affected, because content scripts always get the browser's own observer.

### Known limits
- The rest of the page-load cost is Schoology's own style and layout work (about 80–150 ms on a big page) plus the browser's one-time setup the first time a text field is focused. The redesign can't remove either.
- PowerSchool sync wasn't exercised live, because it goes through the extension's background worker, which the test setup doesn't run.

## 2026-12-08 — 1.0.86 · Security hardening & file split

### Security
- The PowerSchool header rule (`Origin`/`Referer` on `/ws/xte/`) now applies only to the extension's own requests (`initiatorDomains`); before, any website calling that endpoint got the forged PowerSchool origin.
- The background PowerSchool fetch only accepts `https://ps.wcasd.net/guardian/scores.html` (it took any `/guardian/` page), and a redirect off PowerSchool counts as signed out.
- New `SGYR.safeUrl()` (`content/core.js`): every `href`/`src` built with `h()` and every palette/shortcut navigation drops `javascript:`, `data:` and similar URLs from scraped teacher content, stored data or a restored backup.
- Restored notes no longer keep protocol-relative (`//host`) links; the PowerSchool link on the Grades page is checked against PowerSchool's origin.

### Code organization (no behaviour change)
- `background/service-worker.js` → `background/powerschool-fetch.js` (PowerSchool fetching, shared signed-in check).
- `shared/powerschool.js` → `shared/powerschool-parse.js` (parsing + course matching) and the cache/sync client.
- `content/pages/grades.js` → `grade-math.js` (pure maths), `grade-assignments.js` (assignment list, what-if, insights) and the page.
- `content/notes.js` → `content/notes-model.js` (helpers, page scopes, Markdown export) and the drawer.
- Stylesheets split in the same cascade order: `command-palette.css`, `schoology-components.css`, `account-menu-views.css`, `island.css`, `dev-tools.css`, `schedule-ui.css`, `quick-settings-panel.css`, `grades-powerschool.css`, `grades-insights.css`.

### Performance
- The Grades page observer ignores changes inside the extension's own panels, so opening filters, what-if or insights no longer re-syncs every course.

# Quick Notes & design themes

Quick Notes in the profile menu and on courses and assignments, plus eight design themes with their own personality.

## 2026-12-08 — 1.0.85 · Quick Notes Profile Menu Flyout

### Profile Menu Flyout
- Added a slide-in **Quick Notes** flyout view directly inside the Profile menu (`content/notes.js`, `content/account-menu.js`, `styles/notes.css`), matching the native `Due`, `Grades`, `Notifications`, and `Settings` flyouts with a chevron indicator, scope tabs (`This assignment` / `Course` / `General` / `All notes`), full checklist & scratchpad editing, and a one-click pop-out button to open in the full side drawer.

## 2026-12-08 — 1.0.84 · Customizable Profile Menu Quick Notes

### Profile Menu
- Removed automatic banner pinning of **Quick Notes** above the Profile menu list when the floating Notes button is turned off (`content/account-menu.js`, `content/bootstrap.js`), so **Quick Notes** is purely a customizable list/tile item under **Menu** (add, remove, or reorder via **Edit**).

## 2026-12-08 — 1.0.83 · Auto-Show Quick Notes in Profile Menu

### Profile Menu & Quick Notes
- Moved **Quick Notes** into the top **Menu** group in the Profile menu picker and added it to `DEFAULT_LIST` (`content/account-menu.js`).
- Turning off **Floating Quick Notes button** now automatically adds **Quick Notes** directly inside the Profile menu list without requiring manual pinning, updating live via `SGYR.accountMenu.invalidate()` (`content/bootstrap.js`).

## 2026-12-08 — 1.0.82 · Quick Notes Button Toggle & Profile Menu Option

### Quick Notes Access & Settings
- Added a **Floating Quick Notes button** toggle (`notesButton` setting in `shared/settings.js`, Options → Layout, and Quick Settings → Workspace) to show or hide the bottom-right **Notes** button live across open Schoology tabs.
- Added **Quick Notes** (`notes`) to the Profile menu quick actions catalog (`content/account-menu.js`), making it selectable in both the Profile menu quick-links list and the 4 customizable tiles.

## 2026-12-08 — 1.0.81 · Course & Assignment Quick Notes

### Quick Notes Scratchpad Drawer
- Added a context-aware slide-over **Quick Notes** drawer (`content/notes.js`, `styles/notes.css`) accessible via a floating bottom-right **Notes** button, Command Palette (`Cmd/Ctrl+K` → *Open Quick Notes*), `Alt+Shift+N`, and the **Split view** material reader toolbar.
- Automatically scopes tabs to the active **Assignment** / **Material**, its parent **Course**, a **General** scratchpad, and **All notes** with instant search, 5-second undo on delete, and cross-tab live sync (`sgyrNotes` in `chrome.storage.local`).
- Supports interactive **Checklists** (progress counter, Enter-to-add, clear done), debounced autosaving scratchpads with **+ Timestamp**, **+ Page link**, **Copy .md**, and single-note or full-notebook **Markdown (`.md`)** export.
- Added **Pinned page banners** so reminders saved on a course, assignment, or material appear cleanly at the top of that page (with course-level pins inherited on child items unless overridden).
- Included `sgyrNotes` in Settings backup export/import (`shared/settings.js`), styled all drawer/banner/FAB components across every Design Theme (`styles/design-themes.css`), and kept High Contrast mode untouched.

## 2026-12-08 — 1.0.80 · Distinct Design Theme UI Styles

### Design Themes — UI Chrome & Layout Variations
- Loaded `styles/design-themes.css` after component and page stylesheets (and before accessibility/performance overrides) in `manifest.json` and `options/options.html` so each theme's borders, radii, shadows, typography, and chrome cleanly take effect across cards, headers, buttons, pills, and menus.
- Upgraded all 7 non-default Design Themes (`glass`, `editorial`, `terminal`, `brutalist`, `blossom`, `cyber`, `nordic`) under `html.sgyr[data-sgyr-contrast="standard"]` with distinct visual structures:
  - **Frosted Glass (`glass`)**: ambient radial gradient canvas, `18px` backdrop blur (disabled automatically in `lite`/`minimal` performance modes), specular top inner highlights, `20px` rounded surfaces, and full pill controls.
  - **Warm Editorial (`editorial`)**: newspaper double-rule header, Georgia/serif headings, uppercase tracked section labels, flat top-bordered paper cards with terracotta active accents, and crisp `3px` rectangular buttons.
  - **Developer Mono (`terminal`)**: dot-matrix canvas background, strict `3px`/`4px` sharp corners across cards and pills, monospace navigation/buttons/metrics, and `3px` left accent indicator bars.
  - **Neo-Brutalist (`brutalist`)**: thick `2px` ink outlines, hard `4px`/`2px` offset shadows, boxy `4px` geometry, bold controls, and physical hover/press displacement (respecting reduced-motion).
  - **Soft Blossom (`blossom`)**: rose gradient header and top wash, `22px` pillowy containers, tinted section headers, pill buttons, and gentle hover lift (respecting reduced-motion).
  - **Midnight Neon (`cyber`)**: glowing accent header rail, crisp `8px` tech frames, uppercase HUD labels, faint dark grid texture, and neon focus/active glows.
  - **Nordic Calm (`nordic`)**: shadow-free tonal layering with borderless cards separated cleanly from the matte background.

## 2026-12-08 — 1.0.79 · Design Themes

### Changed
- **Design themes replace Accent colour:** replaced the accent-only swatches
  in Quick Settings and Options with 8 curated **Design themes**
  (`styles/design-themes.css`), each combining a light+dark colour palette
  with subtle UI geometry, surface, elevation, and typography personalities:
  - **Classic** (`default`) — balanced indigo
  - **Frosted Glass** (`glass`) — translucent blurred surfaces (`Full` mode) & plush corners
  - **Warm Editorial** (`editorial`) — warm paper tones & serif headings
  - **Developer Mono** (`terminal`) — sharp corners & monospace pills/grades
  - **Neo-Brutalist** (`brutalist`) — bold borders & offset hard shadows
  - **Soft Blossom** (`blossom`) — extra-rounded pastel rose surfaces
  - **Midnight Neon** (`cyber`) — deep violet dark theme & subtle glow accents
  - **Nordic Calm** (`nordic`) — cool mist surfaces & ultra-flat cards

# Grades: PowerSchool, insights & What-if

Optional PowerSchool sync for official grades and assignments, Grade Insights, the What-if simulator, sortable assignments and grade-drop warnings.

## 2026-12-08 — 1.0.78 · Grade Insights & Split-Screen Material Reader

### Added
- **Grade Insights (`Insights` button per course):**
  - **Grade Trend chart:** inline SVG sparkline backed by automatic
    PowerSchool sync snapshots (`sgyrPowerSchoolHistory`) and assignment
    points trajectory.
  - **Category breakdown bars:** visual percentage and points progress bars
    per assignment category (lowest first).
  - **What Do I Need? goal solver:** target grade presets (`93% A`–`80% B-`)
    and custom point values showing the exact score needed on the next
    assignment.
- **Split-Screen Material Reader (`Split view` on Course Materials):**
  keeps folders and materials pinned on the left while opening assignments,
  pages, and files in a clean reader pane on the right (remembered across
  visits, hidden automatically below `960 px`, and skips tests/quizzes).

## 2026-12-08 — 1.0.77 · Sortable assignments, GPA & missing badges, and PS trends

### Added
- **Sortable PowerSchool assignments:** click **Due**, **Score**, or **%**
  headers to sort ascending or descending while keeping custom What-if rows
  pinned on top.
- **Per-row What-if remove (`×`):** drop individual hypothetical assignments
  added in What-if mode without resetting everything.
- **Missing-work & GPA pills:** collapsed Grade Report rows show a compact
  red missing count once cached/loaded, and the toolbar shows your term
  average + unweighted 4.0 GPA estimate (respecting **Hide grades**).
- **PowerSchool grade trends (`▲` / `▼`):** tracks PowerSchool term grade
  changes in the Profile menu *Grades* view.

### Changed
- **Copy sync:** aligned PowerSchool descriptions in Quick Settings and
  `README.md` with the opt-in PowerSchool-primary workflow.

## 2026-12-08 — 1.0.76 · Assignment filters, What-if simulator & release packer

### Added
- **PowerSchool assignment filter chips:** quick `All`, `Missing`, `Late`,
  and category filter pills above each course's assignment table.
- **Inline What-if grade simulator:** toggle **What-if** on any course's
  PowerSchool assignment table to edit scores or add hypothetical
  assignments and preview the simulated points total and delta live.
- **PowerSchool signed-out pop-out:** shows a once-per-day island alert
  when your `ps.wcasd.net` session expires so you can sign back in with
  one click.
- **Clean release packager (`dev/pack-release.py`):** builds a clean
  `dev/out/schoology-redesign-<version>.zip` excluding `.git/`, `dev/`,
  and `docs/`.

### Changed
- **Options copy:** updated the PowerSchool section in Options to reflect
  optional opt-in sync with PowerSchool as the primary grade & assignment
  view.

## 2026-12-07 — 1.0.75 · PowerSchool assignment grades

### Fixed
- **Assignment grades showing dashes:** the PowerSchool assignment parser
  now reads PowerSchool's lowercase field names (`scorepoints`,
  `totalpointvalue`, `scorepercent`, `scorelettergrade`, `duedate`, `islate`
  and friends), so scores, percentages, letter grades, flags and categories
  fill in.
- **Due dates one day early:** `YYYY-MM-DD` due dates are read in local time.
- **Stale cached assignment lists** saved before this fix are discarded and
  fetched again automatically.

## 2026-12-07 — 1.0.74 · PowerSchool assignment loading for every course

### Fixed
- **`xte-http-400` on most courses:** background assignment requests now send
  PowerSchool's own `Origin` and `Referer` (via
  `declarativeNetRequestWithHostAccess`, no new permission prompt), so every
  course's assignment list loads, not just ones opened in PowerSchool.

## 2026-12-07 — 1.0.73 · PowerSchool date parsing fix

### Fixed
- **PowerSchool `scores.html` date extraction:** validated `begdate` and
  `enddate` values from `scores.html` (URL parameters and `data-ng-init`
  `beginningDate`/`endingDate`) so Angular attribute bindings like
  `"beginningDate"` are never sent to `/ws/xte/assignment/lookup`, and
  prioritized PowerSchool's `YYYY-M-D` date format.

## 2026-12-07 — 1.0.72 · Grade drop warning pop-outs

### Added
- **Grade drop warning pop-outs:** shows a red pop-out whenever a course
  grade drops by 4 or more points (tracking both Schoology grades and synced
  PowerSchool grades).

### Fixed
- **Tomcat 400 error details:** stripped `<style>`, `<script>`, and `<title>`
  blocks before extracting PowerSchool XTE HTTP 400 error messages.

## 2026-12-07 — 1.0.71 · Command palette & menu search fix

### Fixed
- **Search & shortcuts (`⌘K` / Profile menu):** restored the missing
  `minimal` flag in `content/command-palette.js` (`actionItems` and
  `showHelp`) that caused `Cmd+K`, Profile menu search, and the keyboard
  shortcuts help view to fail.
- **PowerSchool XTE IDs & dates:** prioritized `data-sectionid` /
  `data-studentid` attributes, ignored placeholder `0`/`1` defaults, and
  added `YYYY-M-D` date fallback.

## 2026-12-07 — 1.0.69 · PowerSchool XTE lookup & diagnostics

### Fixed
- **WCASD XTE assignment lookup:** matched `ps.wcasd.net`'s exact
  `/ws/xte/assignment/lookup` POST payload (`section_ids`, `student_ids`,
  `start_date`, `end_date`), read `begdate`/`enddate` from `scores.html`
  query parameters, added hidden `<input>` ID extraction, and surfaced
  specific failure reason codes in the Grade Report assignment panel.

## 2026-12-07 — 1.0.68 · Opt-in PowerSchool setup & assignment loading

### Changed
- **Optional first-launch PowerSchool setup:** made `powerschoolSync` opt-in
  by default (`false`) and added a **Sync grades from PowerSchool** toggle
  in the welcome tour's school picker (hidden for non-WCASD schools).

### Fixed
- **PowerSchool assignment loading:** fixed Angular `scores.html` template
  detection so background XTE assignment lookups run instead of skipping,
  prevented caching unrendered empty tables, added `score_entry_points`
  fallback, and added **Retry** + **Open in PowerSchool** actions on load
  errors.

## 2026-12-07 — 1.0.67 · Grades menu footer fix

### Fixed
- **Profile menu *Grades* footer:** stacked the footer into two clean rows
  with non-wrapping buttons so *Show Schoology*, *Sync PS*, and
  *Grade Report* stay aligned without clipping.

## 2026-12-07 — 1.0.66 · PowerSchool-primary grades & assignments

### Added
- **Per-course PowerSchool assignment tables** on the Grade Report and
  Course Grades pages with due dates, categories, scores, percentages,
  letter grades, status flags, term switcher pills, and automatic 15-minute
  background grade refresh (`ensureFresh`).

### Changed
- **PowerSchool primary by default:** when PowerSchool sync is enabled,
  official PowerSchool grades are shown first across the Grade Report,
  Course Grades page, Profile menu *Grades* view, and Today *Grades* widget,
  with Schoology's unofficial gradebook tucked behind explicit
  **Show Schoology gradebook (unofficial)** / **Show Schoology** toggles.

## 2026-12-07 — 1.0.65 · Grades menu & PowerSchool matching fixes

### Fixed
- **Profile menu *Grades* view:** fixed a syntax error in
  `content/account-views.js` that prevented the *Grades* subview from opening.
- **PowerSchool parser & matcher:** hardened `#quickLookup` HTML parsing
  (multi-row headers, `colspan`/`rowspan`, `<br>` line breaks, `ccid_` rows)
  and course matching (period matching, abbreviation expansion, and looser
  token overlap).

## 2026-12-07 — 1.0.64 · PowerSchool grade sync

### Added
- **Local PowerSchool (`ps.wcasd.net`) sync:** read-only content script on
  `ps.wcasd.net` plus on-demand background sync (`Sync PowerSchool`) from
  active signed-in sessions, stored strictly in local extension storage.
- **Dual Schoology + PowerSchool grades** shown together across the Grade
  Report, Course Grades page (with multi-term chips and percent difference
  pill), Profile menu *Grades* view, and Today *Grades* widget — all
  respecting privacy blur.
- **PowerSchool controls** in Redesign settings (**More**) and the Options
  page with live sync status, manual sync, quick link to `ps.wcasd.net`, and
  a clear-cache action.

# Minimal mode & profile menu

A compact, keyboard-first Minimal mode, a faster and cleaner profile menu, and speed and quality-of-life fixes.

## 2026-12-07 — 1.0.63 · Disable Today mode

### Added
- **Show Today → Off** (`todayMode: 'off'`) completely disables Today
  instead of only hiding its button — stopping background timers, DOM
  observers, top-bar buttons, shortcuts, and menu/palette entries live.

## 2026-12-07 — 1.0.62 · Profile menu overhaul

### Changed
- **Profile menu layout:** wider `360px` panel, readable 2×2 bento Quick
  access tiles with a header **Edit** button, compact list rows with trailing
  indicators, structured Today status card, and keyboard navigation
  (`ArrowUp`/`ArrowDown`/`Home`/`End` and `ContextMenu`/`Shift+F10`).
- **Slide-in subviews & motion:** unread count pills in Notifications and
  Messages headers, framed Profile hero card, Grades `Show`/`Hide` pill
  toggle, and consolidated CSS with snappier blur-free transitions.

## 2026-12-07 — 1.0.61 · Speed & responsiveness

### Changed
- **Universal rendering & startup speedups:** added `content-visibility: auto`
  on feed/grade cards, tag-qualified CSS selectors across stylesheets,
  batched `kv.prefetch` cache at startup, idle-deferred page scans, and
  `window.navigation` URL tracking in place of 1 s polling.
- **Interaction responsiveness:** rAF-throttled header/panel sizing, command
  palette option pooling for zero-layout typing, 30 s nav-menu caching, CSS
  `contain: layout style` on extension panels, and hidden-tab timer pauses.

## 2026-12-07 — 1.0.60 · Speed, keyboard & QOL

### Added
- **Faster navigation & startup:** hover/focus `<link rel="prefetch">` hints
  on Schoology links, lazy-built and cached account menu panel, instant
  course tab-title simplification at `document_start`, and remembering the
  last open Redesign settings tab.
- **Keyboard & palette power features:** `>`, `@`, and `!` prefix filters
  in the command palette (Actions, Courses/Groups, Due soon); Minimal
  `g 1`–`g 8` period course switcher; `f` to focus page filter bars; and
  `[` / `]` for Previous / Next course materials.
- **Course & assignment tools:** live `"Due in X h Y min"` countdown on
  assignment pages, `"Next class"` schedule line under course titles,
  one-click **Copy link** button on course/assignment/material headers,
  **Expand all / Collapse all** folders and a live filter bar on Materials,
  open-folder highlights, and a floating **Top** button with the active
  folder name on long pages.
- **Grade Report & Home:** live course/assignment filter bar and a
  **Hide grades** privacy blur toggle on the Grade Report, plus local
  **Mark as done** checkoffs on Home's *What's due* list (stored on-device
  with a collapsible *Checked off locally* section).

## 2026-12-07 — 1.0.59 · Cleaner profile menu settings

### Changed
- **Redesign settings in the profile menu** is now organized into four
  focused tabs (**Look**, **Layout**, **Menu**, **More**) with grouped
  cards, a dynamic 1-line mode description, direct opening onto the
  **Menu** tab from *Edit profile menu…*, and a cleaner two-button footer.

## 2026-12-07 — 1.0.58 · Minimal, keyboard-first

### Changed
- **Minimal mode reworked** into a compact, keyboard-first pro workspace:
  46 px top bar, wider 1600 px layout, slimmer sidebars, crisp icons kept
  and scaled cleanly, and no blur or fancy animations.
- Added Minimal single-key and chord navigation (`/`, `?`, `j`/`k` list
  focus, `g` go-to chords with a bottom-right HUD), `Ctrl+N` / `Ctrl+P` in
  the centered command palette, live-page recent/materials indexing without
  background crawling, and clean live switching.

## 2026-12-07 — 1.0.57 · Minimal, redone

### Changed
- **Minimal is now a plain "document" Schoology**, not just Full with
  pieces hidden: system font, flat sections separated by thin rules, quiet
  small-caps headings, text rows instead of cards and tiles, square
  outlined buttons, links that underline on hover.
  - Home: one reading column; the greeting is one line; the summary tiles
    become a single line of counts ("Overdue 1  Due tomorrow 1"); Up next
    and What's due are plain text rows; Your courses is a list of links;
    the activity feed is words only.
  - Menus: two columns of text buttons with full names; dense text rows
    in Courses / Groups / search; no icons.
  - Course pages, Grade Report and Messages: no icon tiles or profile
    pictures (and no gap where they were in Messages).

### Fixed
- Minimal no longer squeezes course and other pages into a narrow column
  (the one-column layout is Home only); profile-menu tiles are readable
  two-column text buttons instead of tiny clipped boxes; the settings
  footer wraps cleanly.

# Today, performance & the calendar

The Today widget dashboard, performance profiles for school Chromebooks, compact top-bar menus, and the district calendar with Day rotation.

## 2026-12-05 — 1.0.55

### Added
- **Changelog in the app:** All settings → *What's new · Changelog* now
  shows every release (newest open, earlier ones collapsed). Open it from
  *What's new* in Redesign settings, by searching "what's new" or
  "changelog", or pin it to the profile menu.

## 2026-12-05 — 1.0.54

### Added
- **Minimal** performance mode: a plain, flat Schoology — system font,
  square bordered boxes, no icon tiles, shadows, blur or animation — with
  Today, pop-outs, the tour, the Now strip, calendar day labels and the
  materials search index turned off. Fewest background requests (4 vs 12
  on Home). Chosen by hand; Auto never picks it.
- Minimal reads as one centred column (side column folded underneath),
  with slightly larger plain text, denser rows, and a words-only activity
  feed (no images, avatars or reader buttons).
- Balanced and Minimal skip laying out and painting long lists (feed,
  materials, Grade Report, messages, My Courses) until they're near the
  screen.

### Changed
- **Lite is now called Balanced** (same behaviour). Its speed rules now
  also apply in Minimal (they didn't before). The modes are Auto,
  Full, Balanced and Minimal.

## 2026-12-05 — 1.0.53

### Changed
- **Much faster pages for everyone.** A full restyle of a busy Schoology
  page (which happens whenever Schoology changes its layout, opens a
  dialog, or the window resizes) dropped from ~370 ms to ~110 ms — the
  redesign's CSS now adds ~10–15 ms instead of ~270 ms. Two rules caused
  most of it: the text-selection colour (now set once at the root) and the
  31 subject-icon rules (now matched by class or tag instead of a bare
  attribute).
- The account menu no longer rebuilds a second time after loading when
  nothing changed; the Courses menu positions itself before it's added
  (no forced layout): it opens in ~60 ms instead of ~120 ms.
- **Lite is snappier still:** the account menu, Courses and Groups menus
  are kept for a minute and reopen instantly (account menu ~15 ms); menus
  and Today close without animation; Lite's animation switch targets the
  redesign's own pieces instead of every element (that blanket rule had
  made restyles slower).

## 2026-12-05 — 1.0.52

### Added
- **Performance profile** (Redesign settings → Accessibility, and All
  settings → Performance): **Auto** (default), **Full** or **Lite**. Auto
  picks Lite on low-powered devices — ChromeOS, 4 or fewer CPU cores, 4 GB
  or less memory, or Data Saver. Lite keeps the same layout but drops
  frosted-glass blur, large soft shadows, glows and animation (transitions
  stay short), skips the background crawl of course materials (a course is
  read when you open it), skips the Grade Report prefetch on menu open, and
  runs pop-out / Today / Now refreshes once a minute instead of every 30 s.

## 2026-12-05 — 1.0.51

### Added
- **Current class** widget (now a default, added at the top of existing
  layouts once): the class you're in — or the next one, or the next school
  day's first — with its assignments and materials (newest first, read on
  demand if the course isn't indexed yet), and a link into the course.

### Changed
- **Today is much faster**: no backdrop blur, no endless loading shimmer,
  lighter cards, data kept for two minutes between opens, and grades
  painted from the saved Grade Report (refreshed in idle time when over
  five minutes old). All widgets now paint in about 0.15 s.
- **The top bar stays usable**: Today opens under it (Courses, Groups,
  search and the avatar menu all work on top of it).
- **Instead of Home** now means it: Today is part of the Home page, in place
  of Schoology's Home content — no ✕, no covering. Classic Home swaps back
  for the session; the Today button brings it back.
- Course names in the Now widget and its class lists are links.

## 2026-12-05 — 1.0.50

### Fixed
- Today's Now widget: the "Monday · Day 4" title no longer gets clipped,
  and a long class list scrolls inside the card (with a fade) instead of
  running past its edge; the "First class" line isn't repeated above the
  full list.

## 2026-12-05 — 1.0.49

### Added
- **Today** — a full-screen dashboard of Apple-style widgets, opened from
  the new Today button next to the Day badge, the account menu, search
  ("today") or **Alt+Shift+T**. 15 widgets in up to four sizes: Now (with a
  progress ring and today's or the next school day's classes), Due tonight,
  Up next, Week ahead, Missing, Grades, Recent grades, Calendar,
  Notifications, Messages, Today's classes, School calendar, Countdown,
  Quick links and Recent pages. Grades stay blurred until Show.
- **Edit** Today: widgets wiggle; remove, resize, move (drag or arrow
  buttons), add from a gallery, reset. The layout is saved and included in
  backups.
- Settings → **Today**: show it on its own or **instead of Home** (with a
  Classic Home button), the top-bar button, and "open when Schoology opens"
  (once per session).
- The Grade Report is now read item by item: **Missing** work and
  **recently graded** assignments (compared with the last visit) come from
  it.

## 2026-12-04 — 1.0.48

### Fixed
- Courses and Groups no longer get a white outline / glow when opened:
  Schoology's focus fill, inset ring and border on header buttons, and the
  drop-shadow filter on its header bar, are removed. Keyboard focus keeps
  the redesign's own outline.

## 2026-12-04 — 1.0.47

### Added
- **Compact Courses, Groups and Grades menus** in the top bar, in the same
  style as the account menu, opening right under their buttons instead of
  Schoology's full-width panels:
  - **Courses** lists today's classes first in period order (Now · 9 min
    left, Next · 1:31 PM; finished ones fade), then other days; with a
    filter, Customize courses and All courses.
  - **Groups** lists your groups with their logos (admin ones marked) and
    All groups. Groups now show up in search too.
  - **Grades** offers Grade Report, Mastery and the quick Grades view.
  - Keyboard: Enter opens into the filter, ↑ ↓ Home End move, typing
    filters, Escape clears then closes. "Schoology's menu" still opens the
    original.

### Changed
- **Modern top bar**: frosted bar, the redesign's own font, pill-shaped
  items, a drawn chevron that turns when open, and the section you're in
  highlighted (Courses on course pages, Grades on grade pages, …).

## 2026-12-04 — 1.0.46

### Added
- **Rotation and days off on the Calendar.** Every school day shows its
  Day ("Day 3") next to the date in Month view and under the column heading
  in Week and Day views; half days add a "Half day" tag; days off are shaded
  with the reason ("Winter break", "Closed", "No school" for ones you add).
  Today's Day is highlighted. It follows your School schedule changes as you
  make them, and stays blank beyond the school year the calendar covers.
- **Whole school year** list in School schedule (under Days off): every day
  off and half day of 2026–27, past ones faded.

### Fixed
- Week and Day views: today's column tint now shows behind the time rows.

## 2026-12-04 — 1.0.45

### Added
- **District calendar built in** for Bayard Rustin High School, 2026–27:
  every closure, inservice day and break pauses the Day rotation by itself,
  and half days (Sep 4, Dec 23, Jan 15, Feb 12, Mar 24, Jun 9–11) switch to
  Half-Day bell times. Summer counts as no school. Counting from the known
  Day 2 on Dec 3, the first day of school (Aug 31) comes out as Day 1.
- School schedule lists what's coming up on the school calendar ("Thu,
  Dec 24 – Fri, Jan 1 · Winter break").
- Make-up days: turn off "No school today" on a built-in day off, or set
  today's Day number, and that day counts as school. A built-in half day can
  be switched back to Regular.

### Changed
- Calendar export skips the calendar's days off and uses half-day times.

# Foundations

The first releases: the home dashboard, search palette, account menu, simpler course names and subject icons, and your school's schedule.

## 2026-12-04 — 1.0.44 (full test pass)

### Fixed
- **Security:** custom links are checked when the menu draws them, so a
  `javascript:` or `data:` address from an edited or restored backup can
  never become a clickable link; `//host` addresses are treated as other
  sites.
- **Reset settings** no longer wipes hidden courses, period labels or your
  school schedule.
- **Bell times:** an end time before the start (or a half-cleared period) no
  longer silently deletes that period; the field is marked and nothing is
  saved until it's fixed.
- The account menu **scrolls on short windows** instead of cutting off the
  bottom rows; the tile picker fits inside it and follows the scroll.
- **Pages no longer scroll sideways** (course and assignment pages at full
  width, every page on narrow windows): Schoology's hidden profile button
  stuck out past the edge.
- On narrow windows the menu keeps your **name**, and the **Apps** tile no
  longer opens Notifications (Schoology hides Apps there; a pop-out says so).
- **Grade Report:** Space on a course expands it instead of scrolling the
  page.
- **Search** lists each page once (To-Do, recent pages and materials no
  longer repeat the same assignment), and moving through results no longer
  nudges the menu panel.
- Long tile names end in "…" and show in full on hover.
- "Edit profile menu…" from the tile picker no longer pushes the panel's
  header out of view.
- Developer view: "Forget …" and "Show on next load" no longer throw an error.
- Customize courses: each checkbox is named after its course for screen
  readers.

## 2026-12-04 — 1.0.35 to 1.0.43

### Added
- **Pick your school** in the welcome tour: choose from the built-in schools
  (Bayard Rustin High School for now) or "My school isn't listed", and
  confirm today's Day number. Also under *All settings → School, courses and
  menu*.
- **Backups** — save your settings, shortcuts, course names and periods,
  school schedule, profile menu and custom links to a small file, and restore
  it later. In *Redesign settings* and *All settings*.
- **Update pop-out** — "Updated to 1.0.N" the first time you use a new
  version; it opens *What's new* in All settings.
- **Profile menu editor** in Redesign settings: choose the four tiles and the
  list below them, add courses, pages, quick actions or **custom links** with
  an **icon library**.
- **Today strip**, **Due** and **Grades** views in the account menu (grades
  blurred until you choose Show), a class-progress ring on the avatar, and
  smoother open / close animations.
- Click your **name** in the menu to open Profile & account.
- Options to **hide Grades and Resources** from the header (they move into
  the account menu).
- **Health** in the Developer view: whether each Schoology page or feed the
  redesign reads still looked as expected, with a "Check reads now" button.

### Changed
- Grades, Notifications and Messages open **instantly** from the last copy
  and refresh in place; the Grade Report starts loading when you open the
  menu.
- When Schoology changes a page the redesign reads, its view now says so
  ("Schoology changed its Grade Report page…") instead of showing an empty
  list.
- *All settings* now has Pop-outs, School, Backup and What's new, plus
  buttons that open School schedule, Customize courses and the Profile menu
  editor on Schoology. Its privacy notes list everything that's read.
- The README's version badge follows the version automatically.

### Fixed
- Message subjects no longer overflow the menu; the Inbox link opens the
  right page; course tiles show their subject icon.
- No square focus outline around the menu's search field.

## 2026-12-03 — 1.0.15 to 1.0.34

### Added
- **Account menu** — your avatar opens one themed menu replacing Schoology's
  header icons: search field, pinned tiles, Profile & account, Settings,
  Customize courses and School schedule.
- **In-menu views** that slide in place: Search, Notifications, Messages,
  Profile & account, Redesign settings and a hidden Developer view.
- **Pinned tiles** — right-click or long-press to show Grades, Groups,
  Resources, Courses or any course; the Calendar tile shows your next event.
- **Unread chips** on the avatar for notifications and messages.
- **Pop-outs** beside the avatar: class ending, day greeting / delay days,
  due tonight, new assignments, grades posted, setting changes, copied links;
  All / Important / Off setting.
- **Day rotation** (Day 1–5) with a header badge, days off, 2-Hour Delay and
  Half-Day schedules, and Rustin High School bell times by default.
- **Now / Next** cards and a day timeline on home.
- **Course materials search** and recently opened pages in search.
- **Colour themes** — 14 accents and 6 backgrounds, contrast-checked.
- **Calendar export** of your classes (`.ics`).
- **Welcome tour** on first run.
- Light / dark toggle in the menu; version numbers tied to commits.

### Changed
- Display settings became **Redesign settings**, inside the account menu
  (the floating button is gone).
- Off-day courses are dimmed with a grey icon tile instead of a "Today" tag.

### Fixed
- Overdue counting for work whose real due date is still ahead.
- Icon flash on load; the menu anchors to the window's right edge.
- Many layout, contrast and focus fixes from two full smoke tests.

## 2026-12-02

### Added
- Simpler course names with real period labels and "Advanced Placement" under
  the name; hide courses and edit period labels (**Customize courses**).
- A unique subject icon and colour per course, and a large icon tile on course
  pages.
- Full-width course pages; themed Notifications, Messages, Apps, profile and
  Grades dropdowns.

### Fixed
- Broken menus, layout glitches and dark-mode contrast; materials alignment.

## 2026-12-01 — first release

- Chrome extension (Manifest V3): home dashboard, search palette, header
  Courses / Groups menus with subject icons, light / dark / high-contrast
  themes, reading settings, keyboard shortcuts and quick display settings.
