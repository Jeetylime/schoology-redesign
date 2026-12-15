/* A made-up community school for the tests (stands in for shared/community-schools.js). */
(() => {
  'use strict';
  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  SGYR.communitySchools = [{
    id: 'test-valley-hs',
    name: 'Test Valley High School',
    district: 'Example USD',
    place: 'Springfield, ZZ',
    cycle: 2,
    anchor: { date: '2026-12-14', day: 1 },
    bells: {
      regular: [{ id: '1', start: '08:10', end: '09:40' }, { id: '2', start: '09:50', end: '11:20' }, { id: '3', start: '12:00', end: '13:30' }, { id: '4', start: '13:40', end: '15:10' }],
      half: [{ id: '1', start: '08:10', end: '09:00' }, { id: '2', start: '09:10', end: '10:00' }]
    },
    calendars: [{ year: '2026–27', first: '2026-08-20', last: '2027-06-04', off: { '2026-12-21': 'Winter break' }, half: ['2026-12-18'] }]
  }];
})();
