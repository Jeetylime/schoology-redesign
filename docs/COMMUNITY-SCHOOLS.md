# Community schools

Students at any school can share their school's schedule so classmates can
pick it in the welcome tour and in **All settings → School**, listed under
**Community schools**. Approved schools ship inside each extension update:
nothing is downloaded at runtime, and no permission is needed.

## How a school gets submitted

1. A student sets up their school: **Edit schedule** → Day rotation, bell
   times and days off.
2. **Submit my school** (schedule dialog, All settings → School, the tour, or
   search) asks for the school's name, city and state, district, website and
   first and last day, and shows exactly what will be sent.
3. **Open on GitHub** opens a new issue titled `School: Name (City, ST)`,
   pre-filled with the school as JSON. The student checks it and presses
   Submit. Only the schedule is included: no names, courses or grades.

Very long schedules go on the clipboard instead, and the issue asks the
student to paste them.

## Reviewing a submission

1. Check the times against the school's own bell schedule (the issue usually
   links it), and remove any day off that looks like one student's own day.
2. Make sure the school isn't already listed under another id.
3. Save the JSON as `schools/<id>.json`. The file name must equal `id`.
4. Run `python3 dev/build-community-schools.py`. It checks every file and
   regenerates `shared/community-schools.js`. Fix anything it reports.
5. Commit both files and close the issue. The school appears for everyone in
   the next release.

The pre-commit hook runs the same script with `--check`, so the generated file
can't drift from `schools/`.

## Format

```json
{
  "id": "lincoln-high-school-portland-or",
  "name": "Lincoln High School",
  "district": "Portland Public Schools",
  "place": "Portland, OR",
  "website": "https://example.org/bell-schedule",
  "cycle": 2,
  "anchor": { "date": "2026-12-14", "day": 1 },
  "bells": {
    "regular": [{ "id": "1", "start": "08:10", "end": "09:40" }],
    "delay": [],
    "half": []
  },
  "calendars": [{
    "year": "2026–27",
    "first": "2026-08-31",
    "last": "2027-06-11",
    "off": { "2026-11-26": "Thanksgiving break" },
    "half": ["2026-12-23"]
  }],
  "added": "2026-12-15"
}
```

| Field | Rules |
| --- | --- |
| `id` | lowercase-with-dashes, matches the file name, not `rustin` or `other` |
| `name`, `place` | required; `district`, `website` (https) optional |
| `cycle` | 1 = no rotation, up to 10. A rotating school needs `anchor`: a school day and its Day number |
| `bells.regular` | required. Period ids are numbers or `LL`; times are `HH:MM`, 24-hour. `delay` and `half` are optional and used on those days |
| `calendars` | optional, up to 3 school years. `off` maps weekdays with no school to a short reason; `half` lists half days |

Weekends never need listing. Before `first` (from July) and after `last`
(through August) count as summer.

If a school is removed in a later update, students who picked it keep their
times, now as "My school isn't listed".
