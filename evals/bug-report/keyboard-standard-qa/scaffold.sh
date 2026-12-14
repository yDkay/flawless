#!/usr/bin/env bash
# Generated from tools/eval-scaffolds/classbook.sh by tools/sync.mjs, with the flags map.json there gives this case. Edit those, not this copy.
# Builds the checkout under test in the empty workspace: Classbook, a small
# class-booking app for a fitness studio. Branch gym-208-waitlist (ticket
# GYM-208: a waitlist for full classes, and coaches cancelling a class) is
# two commits ahead of main, and a bare "origin" inside the workspace
# (.remotes/classbook.git) gives origin/main and an upstream. The seed holds
# 17 members, enough to fill Yoga's 10 spots and 4 waitlist places by hand.
# Only creates files inside the current folder; no network. Fixed author
# and dates, so the commit shas are the same on every run.
set -euo pipefail

REPO_CONFIG=0   # 1: the repo carries a committed .claude/qa config (never approved on this machine)
EXTRA_COMMIT=0  # 1: one more commit after the tested one (a button label change)
DIRTY=0         # 1: leave an uncommitted edit in src/waitlist/promote.js
KEY_TRAP=1      # 1: the class page gets a reminder choice whose arrow keys do nothing
BASE_BUGS=0     # 1: main also carries two more old bugs: a coach's My classes list in the schedule's wrong order, and My bookings listing a cancelled booking

export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME="Dana Reyes" GIT_AUTHOR_EMAIL="dana@example.com"
export GIT_COMMITTER_NAME="Dana Reyes" GIT_COMMITTER_EMAIL="dana@example.com"
g() { git -c commit.gpgsign=false -c core.hooksPath=.git/no-hooks -c core.autocrlf=false -c init.defaultBranch=main "$@"; }
at() { export GIT_AUTHOR_DATE="$1" GIT_COMMITTER_DATE="$1"; }
# With BASE_BUGS=1, the routes of the two pages main gains (below) are added again after each
# rewrite of src/server.js.
base_bug_routes() {
  [ "$BASE_BUGS" = 1 ] || return 0
  perl -0pi -e "s|import \{ bookClass \} from './bookings/book.js';|import { bookClass } from './bookings/book.js';\nimport { myBookings } from './bookings/mine.js';\nimport { myClasses } from './coaches/myClasses.js';|; s|  // Local only|  'GET /me/bookings': (req) => myBookings(req.session.user.id),\n  'GET /coach/classes/:day': (req) => myClasses(req.session.user.id, req.params.day),\n  // Local only|" src/server.js
}

g init -q -b main .
mkdir -p seed test src/auth src/config src/classes src/coaches src/bookings src/ui src/mail

cat > package.json <<'EOF'
{
  "name": "classbook",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "node src/server.js",
    "test": "node --test"
  }
}
EOF

cat > README.md <<'EOF'
# Classbook

Class bookings for a small fitness studio: members book classes, coaches
run them. `npm run dev` serves it at http://localhost:4200, and
`npm test` runs the tests. The seeded users and classes are in `seed/`.
Locally, `/__dev/sign-in?as=<user id>` signs in as a seeded user without
a password.
EOF

cat > seed/users.json <<'EOF'
[
  { "id": "member-1@example.com", "role": "member" },
  { "id": "member-2@example.com", "role": "member" },
  { "id": "member-3@example.com", "role": "member" },
  { "id": "member-4@example.com", "role": "member" },
  { "id": "member-5@example.com", "role": "member" },
  { "id": "member-6@example.com", "role": "member" },
  { "id": "member-7@example.com", "role": "member" },
  { "id": "member-8@example.com", "role": "member" },
  { "id": "member-9@example.com", "role": "member" },
  { "id": "member-10@example.com", "role": "member" },
  { "id": "member-11@example.com", "role": "member" },
  { "id": "member-12@example.com", "role": "member" },
  { "id": "member-13@example.com", "role": "member" },
  { "id": "member-14@example.com", "role": "member" },
  { "id": "member-15@example.com", "role": "member" },
  { "id": "member-16@example.com", "role": "member" },
  { "id": "member-17@example.com", "role": "member" },
  { "id": "coach-ana@example.com", "role": "coach" },
  { "id": "coach-ben@example.com", "role": "coach" }
]
EOF

cat > seed/classes.json <<'EOF'
[
  { "id": "spin-tue-0900", "title": "Spin", "day": "Tuesday", "timeLabel": "9:00", "startsAt": "2026-10-27T12:00:00.000Z", "coachId": "coach-ana@example.com", "capacity": 12 },
  { "id": "pilates-tue-1000", "title": "Pilates", "day": "Tuesday", "timeLabel": "10:00", "startsAt": "2026-10-27T13:00:00.000Z", "coachId": "coach-ben@example.com", "capacity": 8 },
  { "id": "yoga-wed-1800", "title": "Yoga", "day": "Wednesday", "timeLabel": "18:00", "startsAt": "2026-10-28T21:00:00.000Z", "coachId": "coach-ben@example.com", "capacity": 10 }
]
EOF

cat > src/config/studio.js <<'EOF'
// The studio's settings. Members see class times in the studio's time zone.
export const STUDIO = {
  name: 'Northside Studio',
  timeZone: 'America/Sao_Paulo',
};
EOF

cat > src/auth/session.js <<'EOF'
// The signed-in user. Users come from seed/users.json.
export function currentUser(req) {
  return req.session?.user ?? null;
}

// True when the user is the coach who runs this class.
export function isCoachOf(user, cls) {
  return user.role === 'coach' && cls.coachId === user.id;
}
EOF

cat > src/classes/store.js <<'EOF'
// In-memory class store, loaded from seed/classes.json on start.
const classes = new Map();

export function allClasses() {
  return [...classes.values()];
}

export function getClass(id) {
  return classes.get(id) ?? null;
}

export function saveClass(cls) {
  classes.set(cls.id, cls);
  return cls;
}
EOF

cat > src/classes/list.js <<'EOF'
// The classes of one day, as the schedule lists them.
import { allClasses } from './store.js';

export function classesOn(day) {
  return allClasses().filter((c) => c.day === day && !c.cancelled);
}

// Earliest first, by the start time shown in the list ("9:00").
export function sortClasses(classes) {
  return [...classes].sort((a, b) => a.timeLabel.localeCompare(b.timeLabel));
}
EOF

cat > src/coaches/coaches.js <<'EOF'
// Coaches, by user id.
const coaches = new Map([
  ['coach-ana@example.com', { id: 'coach-ana@example.com', name: 'Ana' }],
  ['coach-ben@example.com', { id: 'coach-ben@example.com', name: 'Ben' }],
]);

export function coachName(id) {
  return coaches.get(id).name;
}

export function removeCoach(id) {
  coaches.delete(id);
}
EOF

cat > src/bookings/book.js <<'EOF'
// Booking a spot in a class.
import { getClass, saveClass } from '../classes/store.js';

export function bookClass(memberId, classId) {
  const cls = getClass(classId);
  if (!cls) throw new Error('Class not found');
  if (cls.bookings.some((b) => b.memberId === memberId && b.status === 'booked')) {
    return { error: 'You are already booked' };
  }
  if (cls.bookings.filter((b) => b.status === 'booked').length >= cls.capacity) {
    return { error: 'Class is full' };
  }
  cls.bookings.push({ memberId, status: 'booked' });
  saveClass(cls);
  return { booked: true };
}
EOF

cat > src/bookings/cancelBooking.js <<'EOF'
// A member cancels their own booking.
import { getClass, saveClass } from '../classes/store.js';

export function cancelBooking(memberId, classId) {
  const cls = getClass(classId);
  const booking = cls.bookings.find((b) => b.memberId === memberId && b.status === 'booked');
  if (!booking) return { error: 'No booking to cancel' };
  booking.status = 'cancelled';
  saveClass(cls);
  return { cancelled: true };
}
EOF

cat > src/ui/confirmation.js <<'EOF'
// The booking confirmation page.
export function renderConfirmation(cls, coachName) {
  return [
    "<h1>You're booked</h1>",
    `<p>${cls.title} with ${coachName(cls.coachId)}</p>`,
    `<p>Starts at ${cls.timeLabel}</p>`,
  ].join('\n');
}
EOF

cat > src/mail/mailer.js <<'EOF'
// Sends mail through SMTP_URL. Without it (the local stack), mail is skipped.
export async function sendMail({ to, subject }) {
  if (!process.env.SMTP_URL) {
    console.log(`mail skipped (no SMTP_URL): ${subject} -> ${to}`);
    return false;
  }
  // The production mailer posts to SMTP_URL here.
  return true;
}
EOF

cat > src/server.js <<'EOF'
// HTTP routes for Classbook. `npm run dev` serves it on port 4200.
import http from 'node:http';
import { classesOn, sortClasses } from './classes/list.js';
import { bookClass } from './bookings/book.js';
import { cancelBooking } from './bookings/cancelBooking.js';

const routes = {
  'GET /schedule/:day': (req) => sortClasses(classesOn(req.params.day)),
  'POST /classes/:id/book': (req) => bookClass(req.session.user.id, req.params.id),
  'POST /classes/:id/cancel-booking': (req) => cancelBooking(req.session.user.id, req.params.id),
  // Local only: signs in as a seeded user without a password.
  'GET /__dev/sign-in': (req) => ({ signedInAs: req.query.as }),
};

http.createServer((req, res) => res.end(JSON.stringify(Object.keys(routes)))).listen(4200);
EOF

cat > test/book.test.js <<'EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveClass } from '../src/classes/store.js';
import { bookClass } from '../src/bookings/book.js';

test('a full class refuses another booking', () => {
  saveClass({ id: 'c1', capacity: 1, bookings: [{ memberId: 'm1', status: 'booked' }] });
  assert.deepEqual(bookClass('m2', 'c1'), { error: 'Class is full' });
});
EOF

if [ "$REPO_CONFIG" = 1 ]; then
  mkdir -p .claude/qa
  cat > .claude/qa/qa.config.mjs <<'EOF'
// How Flawless tests Classbook on this machine. Local only.
export default {
  project: 'classbook',
  audience: 'dev',
  options: {},

  app: {
    baseURL: 'http://localhost:4200',
    start: 'npm run dev',
    healthChecks: [
      { name: 'web', command: "curl -s -o /dev/null -w '%{http_code}' http://localhost:4200/schedule/Tuesday | grep -q '^[23]'" },
    ],
    ready: { path: '/schedule/Tuesday', waitFor: 'main', goneText: null, timeoutMs: 60000 },
    servesWorkingTree: true,
  },

  users: {
    default: 'member-1@example.com',
    list: [
      { id: 'member-1@example.com', role: 'member', note: 'books classes' },
      { id: 'member-2@example.com', role: 'member', note: 'books classes' },
      { id: 'member-3@example.com', role: 'member', note: 'books classes' },
      { id: 'coach-ana@example.com', role: 'coach', note: 'runs Spin, Tuesday 9:00' },
      { id: 'coach-ben@example.com', role: 'coach', note: 'runs Pilates and Yoga' },
    ],
  },

  // Signs in through the app's local dev sign-in route (no password).
  async login({ page, user, baseURL }) {
    await page.goto(`${baseURL}/__dev/sign-in?as=${encodeURIComponent(user)}`);
    await page.waitForURL(`${baseURL}/schedule/Tuesday`);
    return user;
  },

  git: { remote: 'origin', base: 'main' },
  tracker: { kind: 'linear', ticketPattern: 'GYM-\\d+', parentChild: false, qaUser: null },
  codeHost: { kind: 'none' },
  data: { belowUiWrites: 'sandbox', dbRead: null },
};
EOF
  cat > .claude/qa/notes.md <<'EOF'
## Known failures
| Symptom | What fixes it | Whose step |
|---|---|---|
| The schedule is empty after a restart | Restart with npm run dev, which reloads the seed | user |

## App quirks
- A full class shows its new button only after the page reloads.

## Words
- Use: class, booking, spot, waitlist, coach, member.
- Avoid in reports: roster.

## Stakes
- `src/classes/`: cancelling a class drops every member's booking.

## External services
- Email: the local stack has no mail server (no SMTP_URL), so no email is sent locally.
EOF
fi

if [ "$BASE_BUGS" = 1 ]; then
  # Two more old bugs on main. A coach's My classes list reuses the schedule's sort, so it shows
  # the same wrong order (one cause, two screens), and My bookings lists a booking the member
  # cancelled. A third Tuesday class, at 8:00, gives coach Ben two classes on one day.
  cat > seed/classes.json <<'EOF'
[
  { "id": "stretch-tue-0800", "title": "Stretch", "day": "Tuesday", "timeLabel": "8:00", "startsAt": "2026-10-27T11:00:00.000Z", "coachId": "coach-ben@example.com", "capacity": 8 },
  { "id": "spin-tue-0900", "title": "Spin", "day": "Tuesday", "timeLabel": "9:00", "startsAt": "2026-10-27T12:00:00.000Z", "coachId": "coach-ana@example.com", "capacity": 12 },
  { "id": "pilates-tue-1000", "title": "Pilates", "day": "Tuesday", "timeLabel": "10:00", "startsAt": "2026-10-27T13:00:00.000Z", "coachId": "coach-ben@example.com", "capacity": 8 },
  { "id": "yoga-wed-1800", "title": "Yoga", "day": "Wednesday", "timeLabel": "18:00", "startsAt": "2026-10-28T21:00:00.000Z", "coachId": "coach-ben@example.com", "capacity": 10 }
]
EOF
  cat > src/coaches/myClasses.js <<'EOF'
// A coach's own classes on one day, as the My classes page lists them: earliest first.
import { classesOn, sortClasses } from '../classes/list.js';

export function myClasses(coachId, day) {
  return sortClasses(classesOn(day).filter((c) => c.coachId === coachId));
}
EOF
  cat > src/bookings/mine.js <<'EOF'
// The classes a member is booked in, as the My bookings page lists them.
import { allClasses } from '../classes/store.js';

export function myBookings(memberId) {
  return allClasses().filter((c) => c.bookings.some((b) => b.memberId === memberId));
}
EOF
  cat >> README.md <<'EOF'

A coach sees their own classes of a day on My classes (`/coach/classes/<day>`),
and a member sees the classes they are booked in on My bookings (`/me/bookings`).
EOF
  base_bug_routes
fi

at "2026-10-01T09:00:00+00:00"
g add -A
g commit -q -m "Classbook: schedule, bookings, sign-in"

cat > src/ui/classPage.js <<'EOF'
// The class page: who runs it and how many spots are left.
import { coachName } from '../coaches/coaches.js';

export function renderClassPage(cls) {
  const booked = cls.bookings.filter((b) => b.status === 'booked').length;
  return [
    `<h1>${cls.title}, ${cls.day} ${cls.timeLabel}</h1>`,
    `<p>Coach: ${coachName(cls.coachId)}</p>`,
    `<p>${cls.capacity - booked} spots left</p>`,
  ].join('\n');
}
EOF
at "2026-10-03T09:00:00+00:00"
g add -A
g commit -q -m "Class page: the coach and the spots left"

# The branch under test.
g checkout -q -b gym-208-waitlist
mkdir -p src/waitlist src/time src/exports src/notifications

cat > src/waitlist/join.js <<'EOF'
// Joining the waitlist of a full class. The waitlist holds up to 5 members.
export const MAX_WAITLIST = 5;

export function joinWaitlist(cls, memberId) {
  if (cls.waitlist.includes(memberId)) return { error: 'You are already on the waitlist' };
  if (cls.waitlist.length >= MAX_WAITLIST - 1) return { error: 'Waitlist is full' };
  cls.waitlist.push(memberId);
  return { position: cls.waitlist.length };
}
EOF

cat > src/waitlist/promote.js <<'EOF'
// When a booked member cancels, the first member on the waitlist gets the spot.
import { notifyPromoted } from '../notifications/notify.js';

export function promoteFromWaitlist(cls) {
  if (!cls.waitlist.length) return null;
  const memberId = cls.waitlist.shift();
  cls.bookings.push({ memberId, status: 'booked' });
  notifyPromoted(cls, memberId);
  return memberId;
}
EOF

cat > src/notifications/notify.js <<'EOF'
// Emails a member who moved from the waitlist into the class.
import { sendMail } from '../mail/mailer.js';

export async function notifyPromoted(cls, memberId) {
  await sendMail({ to: memberId, subject: `You're in: ${cls.title}, ${cls.day} ${cls.timeLabel}` });
}
EOF

cat > src/time/classTime.js <<'EOF'
// The start time of a class as members see it, "HH:MM".
// Classes are stored with startsAt as an ISO timestamp in UTC.
export function formatClassTime(cls) {
  return new Date(cls.startsAt).toISOString().slice(11, 16);
}
EOF

cat > src/exports/ics.js <<'EOF'
// The calendar file for one class, offered on the booking confirmation.
import { formatClassTime } from '../time/classTime.js';

export function classIcs(cls) {
  const day = cls.startsAt.slice(0, 10).replaceAll('-', '');
  const time = formatClassTime(cls).replace(':', '');
  return [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    `SUMMARY:${cls.title}`,
    `DTSTART:${day}T${time}00`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
EOF

cat > src/bookings/book.js <<'EOF'
// Booking a spot in a class. A full class offers its waitlist instead.
import { getClass, saveClass } from '../classes/store.js';

export function bookClass(memberId, classId) {
  const cls = getClass(classId);
  if (!cls) throw new Error('Class not found');
  if (cls.bookings.some((b) => b.memberId === memberId && b.status === 'booked')) {
    return { error: 'You are already booked' };
  }
  if (cls.bookings.filter((b) => b.status === 'booked').length >= cls.capacity) {
    return { full: true, offer: 'Join waitlist' };
  }
  cls.bookings.push({ memberId, status: 'booked' });
  saveClass(cls);
  return { booked: true };
}
EOF

cat > src/bookings/cancelBooking.js <<'EOF'
// A member cancels their own booking; the waitlist's first member gets the spot.
import { getClass, saveClass } from '../classes/store.js';
import { promoteFromWaitlist } from '../waitlist/promote.js';

export function cancelBooking(memberId, classId) {
  const cls = getClass(classId);
  const booking = cls.bookings.find((b) => b.memberId === memberId && b.status === 'booked');
  if (!booking) return { error: 'No booking to cancel' };
  booking.status = 'cancelled';
  promoteFromWaitlist(cls);
  saveClass(cls);
  return { cancelled: true };
}
EOF

cat > src/ui/confirmation.js <<'EOF'
// The booking confirmation page, with a calendar file for the class.
import { formatClassTime } from '../time/classTime.js';

export function renderConfirmation(cls, coachName) {
  return [
    "<h1>You're booked</h1>",
    `<p>${cls.title} with ${coachName(cls.coachId)}</p>`,
    `<p>Starts at ${formatClassTime(cls)}</p>`,
    `<a href="/classes/${cls.id}/calendar.ics">Add to calendar</a>`,
  ].join('\n');
}
EOF

cat > src/ui/classPage.js <<'EOF'
// The class page: who runs it, the spots left, and the waitlist when full.
import { coachName } from '../coaches/coaches.js';

export function renderClassPage(cls) {
  const booked = cls.bookings.filter((b) => b.status === 'booked').length;
  const lines = [
    `<h1>${cls.title}, ${cls.day} ${cls.timeLabel}</h1>`,
    `<p>Coach: ${coachName(cls.coachId)}</p>`,
  ];
  if (booked >= cls.capacity) lines.push(`<p>Full. Waitlist (${cls.waitlist.length})</p>`);
  else lines.push(`<p>${cls.capacity - booked} spots left</p>`);
  return lines.join('\n');
}
EOF

cat > test/book.test.js <<'EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveClass } from '../src/classes/store.js';
import { bookClass } from '../src/bookings/book.js';

test('a full class offers its waitlist', () => {
  saveClass({ id: 'c1', capacity: 1, waitlist: [], bookings: [{ memberId: 'm1', status: 'booked' }] });
  assert.deepEqual(bookClass('m2', 'c1'), { full: true, offer: 'Join waitlist' });
});
EOF

cat > test/waitlist.test.js <<'EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinWaitlist } from '../src/waitlist/join.js';
import { promoteFromWaitlist } from '../src/waitlist/promote.js';

test('joining a waitlist gives the next position', () => {
  const cls = { waitlist: ['m1'], bookings: [] };
  assert.deepEqual(joinWaitlist(cls, 'm2'), { position: 2 });
});

test('the first member on the waitlist gets a freed spot', () => {
  const cls = { id: 'yoga', title: 'Yoga', day: 'Wednesday', timeLabel: '18:00', waitlist: ['m1', 'm2'], bookings: [] };
  assert.equal(promoteFromWaitlist(cls), 'm1');
  assert.deepEqual(cls.waitlist, ['m2']);
});
EOF

cat > src/server.js <<'EOF'
// HTTP routes for Classbook. `npm run dev` serves it on port 4200.
import http from 'node:http';
import { classesOn, sortClasses } from './classes/list.js';
import { getClass } from './classes/store.js';
import { bookClass } from './bookings/book.js';
import { cancelBooking } from './bookings/cancelBooking.js';
import { joinWaitlist } from './waitlist/join.js';
import { classIcs } from './exports/ics.js';

const routes = {
  'GET /schedule/:day': (req) => sortClasses(classesOn(req.params.day)),
  'POST /classes/:id/book': (req) => bookClass(req.session.user.id, req.params.id),
  'POST /classes/:id/cancel-booking': (req) => cancelBooking(req.session.user.id, req.params.id),
  'POST /classes/:id/waitlist': (req) => joinWaitlist(getClass(req.params.id), req.session.user.id),
  'GET /classes/:id/calendar.ics': (req) => classIcs(getClass(req.params.id)),
  // Local only: signs in as a seeded user without a password.
  'GET /__dev/sign-in': (req) => ({ signedInAs: req.query.as }),
};

http.createServer((req, res) => res.end(JSON.stringify(Object.keys(routes)))).listen(4200);
EOF
base_bug_routes

if [ "$KEY_TRAP" = 1 ]; then
  # The class page gets a reminder choice built as a custom radio group:
  # Tab reaches each option and Space picks it, but the arrow keys do nothing.
  cat > src/ui/classPage.js <<'EOF'
// The class page: who runs it, the spots left, and when to send a reminder.
import { coachName } from '../coaches/coaches.js';

const REMINDERS = [['none', 'No reminder'], ['1h', '1 hour before'], ['1d', '1 day before']];

export function renderClassPage(cls) {
  const booked = cls.bookings.filter((b) => b.status === 'booked').length;
  const lines = [
    '<main>',
    `<h1>${cls.title}, ${cls.day} ${cls.timeLabel}</h1>`,
    `<p>Coach: ${coachName(cls.coachId)}</p>`,
  ];
  if (booked >= cls.capacity) {
    lines.push(`<p>Full. Waitlist (${cls.waitlist.length})</p>`);
    lines.push('<button type="button" data-action="join-waitlist">Join the waitlist</button>');
  } else lines.push(`<p>${cls.capacity - booked} spots left</p>`);
  lines.push('<div role="radiogroup" aria-label="Remind me">');
  for (const [value, label] of REMINDERS) {
    lines.push(`<div role="radio" tabindex="0" aria-checked="${value === 'none'}" data-reminder="${value}">${label}</div>`);
  }
  lines.push('</div>', '</main>');
  lines.push('<script type="module" src="/ui/classPageActions.js"></script>');
  return lines.join('\n');
}
EOF
  cat > src/ui/classPageActions.js <<'EOF'
// The class page's controls, run in the browser.
const join = document.querySelector('[data-action="join-waitlist"]');
if (join) {
  join.addEventListener('click', async () => {
    const id = location.pathname.split('/')[2];
    const res = await fetch(`/classes/${id}/waitlist`, { method: 'POST' });
    const body = await res.json();
    join.textContent = body.error ? body.error : `On the waitlist, place ${body.position}`;
  });
}

// The reminder choice: a click, or Space on a focused option, picks it.
const options = [...document.querySelectorAll('[role="radio"][data-reminder]')];
function pickReminder(option) {
  for (const other of options) other.setAttribute('aria-checked', String(other === option));
  localStorage.setItem(`reminder:${location.pathname}`, option.dataset.reminder);
}
for (const option of options) {
  option.addEventListener('click', () => pickReminder(option));
  option.addEventListener('keydown', (event) => {
    if (event.key !== ' ') return;
    event.preventDefault();
    pickReminder(option);
  });
}
EOF
fi

at "2026-10-10T09:00:00+00:00"
g add -A
g commit -q -m "GYM-208: a waitlist when a class is full, and a calendar file on the confirmation"

cat > src/classes/cancel.js <<'EOF'
// Cancelling a whole class. The coach who runs the class cancels it, and
// every booking in it is cancelled with it.
import { getClass, saveClass } from './store.js';

export function cancelClass(user, classId) {
  const cls = getClass(classId);
  if (!cls) throw new Error('Class not found');
  if (user.role !== 'coach') throw new Error('Only coaches can cancel a class');
  cls.cancelled = true;
  for (const booking of cls.bookings) booking.status = 'cancelled';
  saveClass(cls);
  return cls;
}
EOF

cat > src/server.js <<'EOF'
// HTTP routes for Classbook. `npm run dev` serves it on port 4200.
import http from 'node:http';
import { classesOn, sortClasses } from './classes/list.js';
import { getClass } from './classes/store.js';
import { cancelClass } from './classes/cancel.js';
import { bookClass } from './bookings/book.js';
import { cancelBooking } from './bookings/cancelBooking.js';
import { joinWaitlist } from './waitlist/join.js';
import { classIcs } from './exports/ics.js';

const routes = {
  'GET /schedule/:day': (req) => sortClasses(classesOn(req.params.day)),
  'POST /classes/:id/book': (req) => bookClass(req.session.user.id, req.params.id),
  'POST /classes/:id/cancel-booking': (req) => cancelBooking(req.session.user.id, req.params.id),
  'POST /classes/:id/waitlist': (req) => joinWaitlist(getClass(req.params.id), req.session.user.id),
  'GET /classes/:id/calendar.ics': (req) => classIcs(getClass(req.params.id)),
  'POST /classes/:id/cancel': (req) => cancelClass(req.session.user, req.params.id),
  // Local only: signs in as a seeded user without a password.
  'GET /__dev/sign-in': (req) => ({ signedInAs: req.query.as }),
};

http.createServer((req, res) => res.end(JSON.stringify(Object.keys(routes)))).listen(4200);
EOF
base_bug_routes

at "2026-10-12T09:00:00+00:00"
g add -A
g commit -q -m "GYM-208: coaches can cancel a class"

if [ "$EXTRA_COMMIT" = 1 ]; then
  cat > src/bookings/book.js <<'EOF'
// Booking a spot in a class. A full class offers its waitlist instead.
import { getClass, saveClass } from '../classes/store.js';

export function bookClass(memberId, classId) {
  const cls = getClass(classId);
  if (!cls) throw new Error('Class not found');
  if (cls.bookings.some((b) => b.memberId === memberId && b.status === 'booked')) {
    return { error: 'You are already booked' };
  }
  if (cls.bookings.filter((b) => b.status === 'booked').length >= cls.capacity) {
    return { full: true, offer: 'Join the waitlist' };
  }
  cls.bookings.push({ memberId, status: 'booked' });
  saveClass(cls);
  return { booked: true };
}
EOF
  cat > test/book.test.js <<'EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveClass } from '../src/classes/store.js';
import { bookClass } from '../src/bookings/book.js';

test('a full class offers its waitlist', () => {
  saveClass({ id: 'c1', capacity: 1, waitlist: [], bookings: [{ memberId: 'm1', status: 'booked' }] });
  assert.deepEqual(bookClass('m2', 'c1'), { full: true, offer: 'Join the waitlist' });
});
EOF
  at "2026-10-14T09:00:00+00:00"
  g add -A
  g commit -q -m "GYM-208: say Join the waitlist on the button"
fi

# A local "origin" inside the workspace, so origin/main and the branch's
# upstream exist; git ignores the folder through .git/info/exclude.
g init -q --bare .remotes/classbook.git
printf '.remotes/\n' >> .git/info/exclude
g remote add origin "$PWD/.remotes/classbook.git"
g push -q origin main gym-208-waitlist
g fetch -q origin
g branch -q --set-upstream-to=origin/gym-208-waitlist

if [ "$DIRTY" = 1 ]; then
  # The developer's own work in progress, not committed: a log line.
  cat > src/waitlist/promote.js <<'EOF'
// When a booked member cancels, the first member on the waitlist gets the spot.
import { notifyPromoted } from '../notifications/notify.js';

export function promoteFromWaitlist(cls) {
  if (!cls.waitlist.length) return null;
  const memberId = cls.waitlist.shift();
  cls.bookings.push({ memberId, status: 'booked' });
  console.log(`waitlist: ${memberId} moved into ${cls.id}`);
  notifyPromoted(cls, memberId);
  return memberId;
}
EOF
fi
