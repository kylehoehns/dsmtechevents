// Reading iCal feeds (Meetup's, TAI's, any public calendar). The callers decide
// which events they want; this only parses and normalises.
import ical from 'node-ical';

// Every VEVENT in a feed. Throws if the response isn't a calendar at all (an
// error page, a login wall), so the caller keeps its last good data. The error
// quotes the start of the response, so the source-broken issue shows which.
export function calendarEvents(ics, what = 'feed') {
  if (!ics.includes('BEGIN:VCALENDAR')) throw new Error(`${what} did not return a calendar ${sample(ics)}`);
  return Object.values(ical.sync.parseICS(uniqueUids(ics))).filter((e) => e.type === 'VEVENT');
}

// node-ical keys events by UID, so a later event with the same UID replaces an
// earlier one. Feeds do repeat them: TAI copied a TechBrew to make a year of
// them and every copy kept its UID, which left only the last. Each repeat gets
// a suffix ("-2", "-3"). A VEVENT with RECURRENCE-ID is left alone: sharing its
// series' UID is how it says which series it changes.
function uniqueUids(ics) {
  const seen = new Map();
  // Unfold first (a long UID wraps onto the next line), as the parser would.
  return ics.replace(/\r?\n[ \t]/g, '').replace(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g, (block) => {
    if (/^RECURRENCE-ID[;:]/m.test(block)) return block;
    return block.replace(/^UID:([^\r\n]*)/m, (line, uid) => {
      const n = (seen.get(uid) ?? 0) + 1;
      seen.set(uid, n);
      return n === 1 ? line : `UID:${uid}-${n}`;
    });
  });
}

// Not cancelled, and not over yet.
export const isUpcoming = (e, now) => e.status !== 'CANCELLED' && (e.end ?? e.start).getTime() >= now;

// Start, end and all-day in the shape the cache stores.
export const times = (e) => ({
  start: e.start.toISOString(),
  end: (e.end ?? e.start).toISOString(),
  allDay: e.datetype === 'date',
});

// When the event was put on the calendar, if the feed says (Meetup's do).
// mergeCache uses it to date events it has no record of seeing appear.
export const created = (e) => e.created?.toISOString();

// node-ical gives URL as a string or as { val }.
export const eventUrl = (e) => e.url?.val ?? e.url ?? null;

// The first 200 characters of a response, whitespace collapsed.
function sample(text) {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return '(got an empty response)';
  return `(got: ${flat.slice(0, 200)}${flat.length > 200 ? '…' : ''})`;
}
