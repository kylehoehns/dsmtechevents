// Everything a year's page (/2026/, src/pages/[year].astro) says, worked out
// from the archive plus whatever is still on the calendar that year, all in
// Des Moines time. A joint meetup counts once. Groups and venues are never
// ranked, and there are no RSVP counts. Every line is worded from the counts,
// and a slide whose joke isn't true that year is null, so next year's page
// can't print something false.
import { addDays, dayKey, day, fmt, month, monthName, weekday } from './format.mjs';
import { archivedEvents, hostsLabel } from './joint.mjs';

// Too few to be worth a page.
const ENOUGH = 20;
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const FRIDAY = 4;
const AI = /\bAI\b|\bGenAI\b|\bagentic\b|\bagents?\b|\bcopilot\b|\bLLMs?\b/i;
const MARKS = [[':', 'colon'], ['&', 'ampersand'], ['?', 'question mark'], ['!', 'exclamation point']];
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const word = (n) => NUMBERS[n] ?? String(n);
const capital = (s) => s[0].toUpperCase() + s.slice(1);
const hour = (iso) => Number(fmt({ hour: '2-digit', hourCycle: 'h23' }).format(new Date(iso)));
const weekdayIndex = (iso) => WEEKDAYS.findIndex((w) => w.startsWith(weekday(iso)));
const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

// The year's events, oldest first. An event that has ended but isn't archived
// yet (the refresh does that a few hours later) comes from the calendar, so
// the count never dips. `ids` covers every host's copy of a joint meetup.
function eventsIn(year, { archive, events }) {
  const inYear = (e) => dayKey(e.start).startsWith(`${year}-`);
  const done = archivedEvents(archive.filter(inYear));
  const seen = new Set(done.flatMap((e) => e.ids));
  const rest = events.filter((e) => inYear(e) && !e.ids.some((id) => seen.has(id)));
  return [...done, ...rest].sort((a, b) => a.start.localeCompare(b.start));
}

// The years that have a page, newest first: from December 1, once most of the
// year is in, and then for good.
export function reviewYears(data, now = Date.now()) {
  const years = new Set([...data.archive, ...data.events].map((e) => dayKey(e.start).slice(0, 4)));
  return [...years].filter((y) => dayKey(now) >= `${y}-12-01` && eventsIn(y, data).length >= ENOUGH).sort().reverse();
}

export function yearInReview(year, data) {
  const list = eventsIn(year, data);
  const { friday, fake } = data.years?.[year] ?? {};
  return {
    year: Number(year),
    events: list.length,
    groups: new Set(list.flatMap((e) => e.groupIds)).size,
    days: weekdays(list, friday),
    week: fullestWeek(list, data.byId),
    fake: spotTheFake(list, fake),
    ai: aiTitles(list),
    marks: missingMark(list),
    lineup: lineup(list, data.byId),
  };
}

// Which day had the most? Fridays get the headline in a year that barely had any.
function weekdays(list, friday) {
  const counts = WEEKDAYS.map((name, i) => ({ name, n: list.filter((e) => weekdayIndex(e.start) === i).length }));
  const most = Math.max(...counts.map((d) => d.n));
  const top = counts.filter((d) => d.n === most).map((d) => d.name).join(' and ');
  const nights = list.filter((e) => weekdayIndex(e.start) === FRIDAY && !e.allDay && hour(e.start) >= 17);
  return {
    list: counts.map((d) => ({ ...d, top: d.n === most, share: d.n / most })),
    headline: counts[FRIDAY].n / list.length < 0.1 ? 'Des Moines barely does Fridays' : `${top} had the most`,
    answer: `${top}, with ${most}.`,
    friday: friday && nights.length === 1 && nights[0].ids.includes(friday.id) ? { text: friday.text, event: nights[0] } : null,
  };
}

// The Monday-to-Sunday week with the most events, if it was a busy one.
function fullestWeek(list, byId) {
  const weeks = new Map();
  for (const e of list) {
    const monday = addDays(dayKey(e.start), -weekdayIndex(e.start));
    weeks.set(monday, [...(weeks.get(monday) ?? []), e]);
  }
  const [best, next] = [...weeks.values()].sort((a, b) => b.length - a.length);
  const days = Map.groupBy(best, (e) => dayKey(e.start));
  if (best.length < 5 || days.size < 2) return null;
  const [from, to] = [best[0].start, best.at(-1).start];
  const long = (iso) => `${monthName(dayKey(iso))} ${day(iso)}`;
  const span = `${long(from)} to ${month(from) === month(to) ? day(to) : long(to)}`;
  const hosts = new Set(best.flatMap((e) => e.groupIds)).size;
  return {
    headline: `${capital(word(best.length))} shows in ${word(days.size)} days`,
    text: `${span}, ${next?.length === best.length ? 'as full as any week' : 'the fullest week'} on our list.${hosts > 1 ? ` ${capital(word(hosts))} different groups.` : ''}`,
    days: [...days.values()].map((events) => ({
      weekday: weekday(events[0].start),
      day: day(events[0].start),
      events: events.map((e) => ({ event: e, hosts: e.groupIds.length || e.hostedBy ? hostsLabel(e, byId) : '' })),
    })),
  };
}

// Hand-written (data/years.yaml). An id that's gone drops the slide, not the build.
function spotTheFake(list, fake) {
  if (!fake) return null;
  const items = fake.items.map((f) => ({ ...f, event: f.id ? list.find((e) => e.ids.includes(f.id)) : null }));
  if (items.some((f) => f.id && !f.event) || items.filter((f) => !f.id).length !== 1) return null;
  return { reveal: fake.reveal, real: capital(word(items.length - 1)), others: word(items.length - 2), items: items.map((f) => ({ ...f, date: f.event && `${month(f.event.start)} ${day(f.event.start)}` })) };
}

// One bar per event, in date order; worth a slide only when it's a lot of them.
function aiTitles(list) {
  const bars = list.map((e) => AI.test(e.title));
  const count = bars.filter(Boolean).length;
  return count / list.length < 0.15 ? null : { bars, count };
}

// Which of four marks is in no title at all? Only a question when it's exactly one.
function missingMark(list) {
  const marks = MARKS.map(([mark, name]) => ({ mark, name, n: list.filter((e) => e.title.includes(mark)).length }));
  const none = marks.filter((m) => !m.n);
  if (none.length !== 1) return null;
  const most = marks.reduce((a, b) => (b.n > a.n ? b : a));
  return {
    list: marks,
    headline: none[0].mark === '!' ? 'Nobody shouted' : `No ${none[0].name}s`,
    answer: `Not one ${none[0].name} in ${list.length} titles. The ${most.name} got into ${most.n} of them.`,
  };
}

// Everyone who ran something, A to Z: the groups, then the events with no
// group under whoever hosted them, each name once. A group with no card on
// /groups/ (quiet for a year) links to its own page instead, and one no longer
// in groups.yaml has no name to print.
function lineup(list, byId) {
  const groups = [...new Set(list.flatMap((e) => e.groupIds))].map((id) => byId[id]).filter(Boolean)
    .map((g) => ({ name: g.short, id: g.id, ...(g.quiet ? { url: g.website ?? g.meetupUrl ?? null, out: true } : { url: `/groups/#${g.id}`, out: false }) }));
  const others = list.filter((e) => !e.groupIds.length).map((e) => ({ name: e.hostedBy ?? e.title, url: e.url ?? null, out: true }));
  return [...new Map([...others.reverse(), ...groups].map((l) => [l.name, l])).values()].sort(byName);
}
