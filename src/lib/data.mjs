// Build-time loader: merges the cached events (refreshed four times a day) with hand-added events.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { meetupSlug, meetupUrl, meetupPhoto } from './meetup.mjs';
import { lumaPhoto } from './luma.mjs';
import { dayKey, spansDays, weekday, fmt, addDays } from './format.mjs';
import { localToUtc } from './time.mjs';
import { foldJoint, hostsLabel, placeKey } from './joint.mjs';

// The site rebuilds at least once a day (refresh.yml), so a page can be up to
// a day old. Pages print what they'll need when events ending this soon end.
const CATCH_UP = 2 * 86_400_000;

// Past events stay in the cache this long (scripts/refresh.mjs); older ones
// live in the archive. Hand-added events follow the same rule.
export const KEEP_PAST_DAYS = 90;

// Tests pass their own data folder and clock. The browser tests build the
// whole site from a fixture folder by setting DSM_DATA_DIR (see
// playwright.config.mjs); unset, it's the real data/.
export function loadData({ dataDir = path.resolve(process.env.DSM_DATA_DIR || 'data'), now = Date.now() } = {}) {
  /** @type {(f: string) => any[]} */
  const readYaml = (f) => YAML.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')) ?? [];
  const groups = readYaml('groups.yaml').map((g) => readGroup(g, dataDir));
  const byId = Object.fromEntries(groups.map((g) => [g.id, g]));
  const luma = readLumaCache(dataDir);
  const keepFrom = now - KEEP_PAST_DAYS * 86_400_000;
  const manual = readYaml('events.yaml').map((e) => manualEvent(e, luma)).filter((e) => e && Date.parse(e.end) >= keepFrom);

  const events = foldJoint([...groups.flatMap((g) => g._events), ...manual])
    .map(tidy)
    .sort((a, b) => a.start.localeCompare(b.start));
  // "Upcoming" is as of the build. The browser re-checks, since the page can be up to a day old.
  const upcoming = events.filter((e) => Date.parse(e.end) >= now);
  const past = events.filter((e) => Date.parse(e.end) < now).reverse();

  for (const e of events) describe(e, byId);
  foldSeries(upcoming);
  const archive = readArchive(dataDir);
  // Each group's latest archived event, for when the cache's 90 days hold none.
  const archived = {};
  for (const r of archive) if (r.group && !(archived[r.group]?.start >= r.start)) archived[r.group] = r;
  for (const g of groups) {
    summarize(g, upcoming, past, archived[g.id], now);
    markQuiet(g, archived[g.id]?.start, now);
  }

  const fetched = groups.map((g) => g.fetchedAt).filter(Boolean).sort();
  return {
    // Quiet groups are hidden everywhere but /status/; they come back on their own.
    groups: groups.filter((g) => !g.quiet),
    allGroups: groups,
    byId, events, upcoming, past, archive,
    // For Recent events on the home page, which adds each one once it's over.
    endingSoon: upcoming.filter((e) => Date.parse(e.end) <= now + CATCH_UP),
    // The years with a /year-in-review/ page, and their hand-written parts.
    years: fs.existsSync(path.join(dataDir, 'years.yaml')) ? YAML.parse(fs.readFileSync(path.join(dataDir, 'years.yaml'), 'utf8')) : {},
    updatedAt: fetched.at(-1) ?? new Date(now).toISOString(),
    ...readStatus(dataDir, groups),
  };
}

// Every archived event record. The archive (data/archive/) has every ended
// event since the site launched; the cache only keeps 90 days.
function readArchive(dataDir) {
  const dir = path.join(dataDir, 'archive');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json'))
    .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}

const YEAR = 365 * 86_400_000;

// A group is quiet when nothing is coming up and it hasn't met in a year
// (or we know of no meeting at all). It's returning when its next event is
// its first in over a year: "Back!" shows on that event and the group's card
// until the event ends, when lastMet catches up with it.
function markQuiet(g, archived, now) {
  // lastMet comes from the Meetup events page, which reaches back past our own
  // records; the cache's recent past events and the archive cover the rest.
  g.lastMet = [g.lastMet, archived, g.lastEvent?.start].filter(Boolean).sort().at(-1) ?? null;
  g.quiet = !g.nextEvent && !(g.lastMet && now - Date.parse(g.lastMet) < YEAR);
  g.returning = !!(g.nextEvent && g.lastMet && Date.parse(g.nextEvent.start) - Date.parse(g.lastMet) > YEAR);
  if (g.returning) g.nextEvent.back = [...(g.nextEvent.back ?? []), g.id];
}

// Source health from data/cache/status.json, which the refresh writes: each
// group that failed on the latest run, how, and since which day. No file means
// no refresh has checked yet, so health is unknown rather than "fine".
// built-on.txt is the Des Moines date of the latest refresh.
function readStatus(dataDir, groups) {
  const read = (f) => { try { return fs.readFileSync(path.join(dataDir, 'cache', f), 'utf8'); } catch { return null; } };
  const status = read('status.json');
  const problems = status ? JSON.parse(status) : null;
  for (const g of groups) g.health = problems ? (problems[g.id] ?? { kind: 'ok' }) : null;
  return { checkedOn: read('built-on.txt')?.trim() || null };
}

// The keys each file documents in its header comment. Anything else is a typo
// (`venu:`, `headlinr:`) that would otherwise be dropped without a word.
const GROUP_KEYS = new Set(['id', 'name', 'short', 'meetup', 'ical', 'source', 'website', 'eventbrite', 'logo', 'discord']);
// Same pattern as `invite` in infra/discord/main.tf.
const DISCORD_INVITE = /^https:\/\/(discord\.gg|discord\.com\/invite)\/[\w-]+$/;
const EVENT_KEYS = new Set(['title', 'id', 'url', 'start', 'end', 'time', 'endTime', 'venue', 'address', 'description', 'tags', 'hosts', 'hostedBy', 'headliner', 'luma']);

function onlyKnown(file, entry, keys) {
  const unknown = Object.keys(entry).filter((k) => !keys.has(k));
  if (unknown.length) throw new Error(`${file}: "${entry.title ?? entry.id ?? entry.luma}" has unknown ${unknown.map((k) => `${k}:`).join(', ')} (known: ${[...keys].join(', ')})`);
}

// A group from groups.yaml plus what the refresh cached for it.
function readGroup(g, dataDir) {
  onlyKnown('groups.yaml', g, GROUP_KEYS);
  // infra/discord builds a full Discord section when this is exactly true, and
  // an announcements-only one when it's the invite to the group's own server.
  // OpenTofu reads YAML 1.1 (`yes` is true there, a string here), so anything
  // else is refused rather than meaning different things to each.
  if ('discord' in g && g.discord !== true && !DISCORD_INVITE.test(g.discord)) {
    throw new Error(`groups.yaml: "${g.id}" has discord: ${JSON.stringify(g.discord)}, not true or a Discord invite link`);
  }
  const cacheFile = path.join(dataDir, 'cache', `${g.id}.json`);
  const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : { events: [] };
  const slug = meetupSlug(g.meetup);
  return {
    ...g,
    meetupUrl: slug ? meetupUrl(slug) : null,
    logo: g.logo ?? cache.logo ?? null,
    fetchedAt: cache.fetchedAt ?? null,
    members: cache.members ?? null,
    pastCount: cache.pastCount ?? null,
    lastMet: cache.lastMet ?? null,
    _events: cache.events.map((e) => ({ ...e, groupIds: [g.id], source: 'feed' })),
  };
}

// What the fetch read from Luma for each `luma:` event in events.yaml, by
// slug (scripts/sources/luma.mjs).
export function readLumaCache(dataDir) {
  const file = path.join(dataDir, 'cache', 'luma.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

// "https://luma.com/04xz1l03" (or lu.ma) → "04xz1l03".
export function lumaSlug(link) {
  const slug = /^https:\/\/(?:www\.)?(?:luma\.com|lu\.ma)\/([\w-]+)\/?$/i.exec(String(link).trim())?.[1];
  if (!slug) throw new Error(`events.yaml: luma: ${link} is not a Luma event link`);
  return slug;
}

// A hand-added event from events.yaml, in the cache's shape, or null for a
// `luma:` event the fetch hasn't read yet. The fetch uses it too, to archive
// ended ones (scripts/archive.mjs).
export function manualEvent(e, luma = {}) {
  if ('featured' in e) throw new Error(`events.yaml: "${e.title}" uses featured:, which is now headliner:`);
  onlyKnown('events.yaml', e, EVENT_KEYS);
  if (e.luma) return lumaEvent(e, luma[lumaSlug(e.luma)]);
  const startDate = String(e.start);
  const endDate = String(e.end ?? e.start);
  const allDay = !e.time;
  if (!allDay && !e.endTime) throw new Error(`events.yaml: "${e.title}" has a time but no endTime`);
  const start = localToUtc(startDate, e.time ?? '00:00');
  const end = localToUtc(endDate, e.endTime ?? '23:59');
  // Otherwise it counts as over before it starts, and quietly drops off the list.
  if (end <= start) {
    const night = !allDay && !e.end ? `; for a night past midnight, add end: ${addDays(startDate, 1)}` : '';
    throw new Error(`events.yaml: "${e.title}" ends before it starts${night}`);
  }
  return {
    // `id:` pins an event's id (shared /tv/?event= links use it) when its title changes.
    id: e.id ?? `manual-${slugify(e.title)}-${startDate}`,
    title: e.title,
    start,
    end,
    allDay,
    multiDay: spansDays(start, end),
    url: e.url ?? null,
    venue: e.venue ?? null,
    address: e.address ?? null,
    description: e.description ?? '',
    tags: e.tags,
    groupIds: e.hosts ?? [],
    ...(e.hostedBy && { hostedBy: e.hostedBy }),
    headliner: !!e.headliner,
    source: 'manual',
  };
}

// A `luma:` event: date, time, place, photo and write-up come from Luma.
// Anything the entry sets itself (a shorter title, hosts, headliner) wins.
function lumaEvent(e, details) {
  if (e.start || e.time) throw new Error(`events.yaml: ${e.luma} gets its date and time from Luma; drop start and time`);
  if (!details) {
    console.warn(`events.yaml: nothing read from ${e.luma} yet; npm run fetch reads it`);
    return null;
  }
  const own = Object.fromEntries(['title', 'url', 'venue', 'address', 'description'].filter((k) => e[k] != null).map((k) => [k, e[k]]));
  return {
    ...details,
    ...own,
    id: e.id ?? `luma-${lumaSlug(e.luma)}`,
    multiDay: spansDays(details.start, details.end),
    tags: e.tags,
    groupIds: e.hosts ?? [],
    ...(e.hostedBy && { hostedBy: e.hostedBy }),
    headliner: !!e.headliner,
    source: 'manual',
  };
}

function tidy(e) {
  return {
    ...e,
    multiDay: e.multiDay ?? spansDays(e.start, e.end),
    tags: e.tags ?? [],
    fullAddress: e.address ?? null, // the short one is for people, this one is for search engines
    address: shortAddress(e.address),
  };
}

// Only show a photo when it says something: Meetup often fills an event's
// photo with the group's logo, which would repeat the group's name.
const photoId = (url) => /_(\d+)\.\w+$/.exec(url ?? '')?.[1] ?? url;

// { small, large, width?, height? } for a photo. Meetup's copies have a known
// size; others carry the `imageSize` the refresh read (scripts/image-size.mjs),
// scaled for Luma to the 600px copy shown. No size known, none given.
export function photoOf(url, imageSize) {
  const meetup = meetupPhoto(url);
  if (meetup) return meetup;
  const luma = lumaPhoto(url);
  if (luma) return imageSize ? { ...luma, width: 600, height: Math.round((600 * imageSize.height) / imageSize.width) } : luma;
  return { small: url, large: url, ...imageSize };
}

// The photo, host label and venue every card needs.
function describe(e, byId) {
  const logos = e.groupIds.map((id) => photoId(byId[id]?.logo)).filter(Boolean);
  // { small, large } or null. Meetup and Luma photos get small webp copies
  // (Luma's through our own /img/luma/, see luma.mjs); any other image is
  // used as-is for both.
  const url = e.image && !logos.includes(photoId(e.image)) ? e.image : null;
  e.photo = url && photoOf(url, e.imageSize);
  e.hostsLabel = hostsLabel(e, byId);
  // Same street address = same venue, even when it's spelled two ways
  // ("Community Choice Convention Center" vs "...Credit Union Convention Center").
  e.venueKey = placeKey(e) || null;
}

// Repeating placeholders (same hosts + same title, e.g. a monthly meeting
// posted a year ahead) collapse into their next date plus a series summary.
function foldSeries(upcoming) {
  const series = new Map();
  for (const e of upcoming) {
    const key = seriesKey(e);
    if (!series.has(key)) series.set(key, []);
    series.get(key).push(e);
  }
  for (const list of series.values()) {
    if (list.length < 2) continue;
    const nth = (x) => Math.ceil(Number(dayKey(x.start).slice(8)) / 7);
    const same = list.every((x) => nth(x) === nth(list[0]) && weekday(x.start) === weekday(list[0].start));
    const ord = ['', '1st', '2nd', '3rd', '4th', '5th'][nth(list[0])];
    list[0].series = {
      count: list.length,
      rule: same ? `Every ${ord} ${longWeekday(list[0].start)}` : 'Repeats',
      until: fmt({ month: 'short', year: 'numeric' }).format(new Date(list.at(-1).start)),
    };
    for (const x of list.slice(1)) x.repeat = true;
  }
}

// Exported for the screen picker on /organizers/, which lists each series once.
// Month names and years are left out, so a year of "TechBrew – January 2027",
// "TechBrew – February 2027"… is one series like an identically titled one.
const MONTH_OR_YEAR = /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?|20\d\d)\b/g;
export const seriesKey = (e) => `${e.groupIds.join('+')}|${e.title.toLowerCase().replace(MONTH_OR_YEAR, '').replace(/\s+/g, ' ').trim()}`;
const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

// What the Groups page needs: next and last event, how many are coming up,
// and which name and logo to show. `archived` is the group's latest archive record.
function summarize(g, upcoming, past, archived, now) {
  const mine = upcoming.filter((e) => e.groupIds.includes(g.id));
  g.nextEvent = mine[0] ?? null;
  // Matches the filter chip: a repeating series counts once, like its row.
  g.upcomingCount = mine.filter((e) => !e.repeat).length;
  // A group quiet for 90 days has none in the cache; the archive has it, RSVPs
  // and all, and the Events button's filtered page lists it from there too.
  g.lastEvent = past.find((e) => e.groupIds.includes(g.id)) ?? archived ?? null;
  // The Groups and Status pages print the group as it reads now, then as it
  // will once each event ending in the next two days is over. `attrs` go on
  // each state's elements: src/scripts/catch-up.js shows a state from its
  // data-after until its data-end, so "Next: today" goes when today's ends.
  g.states = [];
  for (let i = 0, last = g.lastEvent, after; ; i++) {
    const next = mine[i] ?? null;
    const end = next && Date.parse(next.end) <= now + CATCH_UP ? next.end : undefined;
    g.states.push({ next, last, count: new Set(mine.slice(i).map(seriesKey)).size, attrs: { 'data-after': after, 'data-end': end, hidden: !!after } });
    if (!end) break;
    [last, after] = [next, end];
  }
  // Show the full name only when it adds something. "Web Geeks" / "DSM Web
  // Geeks" and "Data & Analytics" / "Des Moines Data & Analytics" say the
  // same thing twice; "IADNUG" / "Iowa .NET User Group" doesn't.
  const [short, full] = [squash(g.short), squash(g.name)];
  g.showFullName = !(full.includes(short) && short.length >= full.length * 0.55);
  // The groups page shows logos at 60px; the 180px webp is plenty.
  g.logoThumb = meetupPhoto(g.logo)?.small ?? g.logo;
  delete g._events;
}

function longWeekday(iso) {
  return fmt({ weekday: 'long' }).format(new Date(iso));
}

// Every event is around Des Moines, so ", Des Moines, IA 50309" says nothing
// and makes the row wrap. Keep suburbs ("West Des Moines", "Johnston").
export function shortAddress(a) {
  if (!a) return a ?? null;
  return a
    .replace(/,+/g, ',')
    .replace(/(?:,|\s)\s*(IA|Iowa)(\s*\d{5}(-\d{4})?)?\s*$/i, '') // the ZIP is optional (TAI omits it)
    .replace(/,\s*Des Moines\s*$/i, '')
    .trim();
}

function slugify(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
