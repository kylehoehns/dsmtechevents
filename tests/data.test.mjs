import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, cpSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadData, shortAddress, manualEvent, photoOf, seriesKey } from '../src/lib/data.mjs';
import { sameNight } from '../src/lib/joint.mjs';

const dataDir = fileURLToPath(new URL('./fixtures/data', import.meta.url));
const now = Date.parse('2026-10-07T17:00:00Z');
const data = loadData({ dataDir, now });
const find = (title) => data.events.find((e) => e.title === title);

test('events split into upcoming and past around "now"', () => {
  assert.deepEqual(data.past.map((e) => e.title), ['Spring recap']);
  assert.equal(data.upcoming[0].title, 'Hacktoberfest', 'upcoming is sorted by start');
});

test('a meetup posted by two groups shows once, with both hosts', () => {
  const joint = data.events.filter((e) => e.start === '2026-10-22T22:30:00.000Z');
  assert.equal(joint.length, 1);
  assert.deepEqual(joint[0].groupIds.sort(), ['cijug', 'iadnug']);
});

test('a photo is shown only when it is not just the group logo', () => {
  assert.equal(find('Hacktoberfest').photo, null, 'same photo id as the Web Geeks logo');
  assert.deepEqual(find('Joint Night: JVM vs CLR').photo, {
    small: 'https://secure.meetupstatic.com/photos/event/a/b/global_888.webp',
    large: 'https://secure.meetupstatic.com/photos/event/a/b/600_888.webp',
    width: 600,
    height: 338,
  }, 'Meetup photos get their small webp copies');
});

// The refresh reads the size of photos that don't come with one
// (scripts/image-size.mjs), so the <img> can hold its space while it loads.
test('a photo with a size read by the refresh carries it, scaled to the copy shown', () => {
  const site = 'https://iowansofthings.com/assets/images/banner.png';
  assert.deepEqual(photoOf(site, { width: 1200, height: 400 }), { small: site, large: site, width: 1200, height: 400 });
  assert.deepEqual(photoOf(site), { small: site, large: site }, 'no size known: none given');
  const luma = photoOf('https://images.lumacdn.com/event-covers/ab/cover.png', { width: 1000, height: 500 });
  assert.deepEqual([luma.width, luma.height], [600, 300], "Luma's 600px copy, same shape");
});

test('the full group name shows only when it adds something', () => {
  assert.equal(data.byId.webgeeks.showFullName, false, '"Web Geeks" vs "DSM Web Geeks"');
  assert.equal(data.byId.iadnug.showFullName, true, '"IADNUG" vs "Iowa .NET User Group"');
});

test('repeating meetups collapse into one row with a series summary', () => {
  const monthly = data.upcoming.filter((e) => e.title === 'Web Geeks Monthly Meeting');
  assert.equal(monthly.length, 3);
  assert.deepEqual(monthly[0].series, { count: 3, rule: 'Every 2nd Monday', until: 'Jan 2027' });
  assert.ok(monthly.slice(1).every((e) => e.repeat));
});

// TAI names each TechBrew for its month ("TechBrew – January 2027"), so a
// year of them only folds when the month and year are left out.
test('titles that differ only by month or year are one series', () => {
  const ev = (title, groupIds = ['techbrew']) => ({ title, groupIds });
  assert.equal(seriesKey(ev('TechBrew – January 2027')), seriesKey(ev('TechBrew – Sept 2027')));
  assert.equal(seriesKey(ev('Monthly Meetup (May)')), seriesKey(ev('Monthly Meetup (June)')));
  assert.notEqual(seriesKey(ev('TechBrew – January 2027')), seriesKey(ev('TechBrew – Casey Decker, Sammons')), 'a named guest is its own card');
  assert.notEqual(seriesKey(ev('TechBrew – January 2027')), seriesKey(ev('TechBrew – January 2027', ['webgeeks'])), 'other hosts, other series');
  assert.notEqual(seriesKey(ev('Spring Social')), seriesKey(ev('Fall Social')), 'only months and years are left out');
});

test('hand-added events use Des Moines time and span days', () => {
  const conf = find('Test Conf 2026');
  assert.equal(conf.start, '2026-10-15T13:00:00.000Z');
  assert.equal(conf.end, '2026-10-16T22:00:00.000Z');
  assert.equal(conf.multiDay, true);
  assert.equal(conf.headliner, true);
  assert.equal(conf.address, '833 5th Ave');
});

test('a hand-added event with no group can name who runs it', () => {
  const e = manualEvent({ title: 'Happy Hour', start: '2026-11-18', time: '15:00', endTime: '17:00', hostedBy: 'IA Women in Tech' });
  assert.equal(e.hostedBy, 'IA Women in Tech');
  assert.ok(!('hostedBy' in manualEvent({ title: 'Expo', start: '2026-11-07' })), 'left out when not set');
});

test('a hand-added timed event without endTime fails loudly instead of ending as it starts', () => {
  assert.throws(() => manualEvent({ title: 'Breakfast', start: '2026-11-07', time: '08:00' }), /endTime/);
  assert.equal(manualEvent({ title: 'Expo', start: '2026-11-07' }).allDay, true, 'an all-day event needs neither');
});

test('a hand-added end before its start fails loudly instead of the event vanishing', () => {
  assert.throws(() => manualEvent({ title: 'NYE party', start: '2026-12-31', time: '20:00', endTime: '01:00' }), /"NYE party" ends before it starts.*end: 2027-01-01/);
  assert.throws(() => manualEvent({ title: 'Conf', start: '2026-10-16', end: '2026-10-15' }), /"Conf" ends before it starts/);
  assert.throws(() => manualEvent({ title: 'Blink', start: '2026-10-16', time: '18:00', endTime: '18:00' }), /ends before it starts/, 'zero length too');
  assert.equal(manualEvent({ title: 'NYE party', start: '2026-12-31', end: '2027-01-01', time: '20:00', endTime: '01:00' }).end, '2027-01-01T07:00:00.000Z');
});

test('a hand-added event over 90 days ago is left to the archive, like a fetched one', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsm-'));
  cpSync(dataDir, dir, { recursive: true });
  writeFileSync(path.join(dir, 'events.yaml'), '- { title: Old conf, start: 2026-06-01 }\n- { title: Recent conf, start: 2026-09-01 }\n');
  const titles = loadData({ dataDir: dir, now }).past.map((e) => e.title);
  assert.ok(titles.includes('Recent conf'), 'inside 90 days: still listed');
  assert.ok(!titles.includes('Old conf'), 'past 90 days: archive only');
});

test('a misspelled key in events.yaml or groups.yaml fails loudly instead of being dropped', () => {
  assert.throws(() => manualEvent({ title: 'Expo', start: '2026-11-07', venu: 'Hall A' }), /unknown venu:/);
  assert.throws(() => manualEvent({ luma: 'https://luma.com/abc', headlinr: true }), /unknown headlinr:/);
  const dir = mkdtempSync(path.join(tmpdir(), 'dsm-'));
  cpSync(dataDir, dir, { recursive: true });
  writeFileSync(path.join(dir, 'groups.yaml'), '- { id: x, name: X, short: X, meetups: https://www.meetup.com/x/ }\n');
  assert.throws(() => loadData({ dataDir: dir, now }), /groups.yaml: "x" has unknown meetups:/);
});

test('discord: in groups.yaml is true, an invite link or absent, so the site and infra/discord agree on it', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsm-'));
  cpSync(dataDir, dir, { recursive: true });
  // OpenTofu reads YAML 1.1, where `yes` is true; the site's parser reads it as a string.
  for (const value of ['yes', '"true"', '{}', 'false', 'follow', 'https://discord.gg/', 'https://example.com/invite/abc']) {
    writeFileSync(path.join(dir, 'groups.yaml'), `- { id: x, name: X, short: X, meetup: https://www.meetup.com/x/, discord: ${value} }\n`);
    assert.throws(() => loadData({ dataDir: dir, now }), /groups.yaml: "x" has discord: .*, not true or a Discord invite link/, value);
  }
  for (const value of ['true', 'https://discord.gg/KSsEVdVpGZ', 'https://discord.com/invite/aqcDKzVYw3']) {
    writeFileSync(path.join(dir, 'groups.yaml'), `- { id: x, name: X, short: X, meetup: https://www.meetup.com/x/, discord: ${value} }\n`);
    assert.doesNotThrow(() => loadData({ dataDir: dir, now }), value);
  }
});

test('a luma: event takes its details from the fetched copy, and its own fields win', () => {
  const details = { title: 'Dev Days | Des Moines, Iowa, USA', start: '2026-10-20T20:00:00.000Z', end: '2026-10-20T22:00:00.000Z', allDay: false, url: 'https://luma.com/abc123', venue: 'Lean Techniques Office', going: 14, description: 'Hands-on.' };
  const e = manualEvent({ luma: 'https://lu.ma/abc123', title: 'Dev Days', hosts: ['cijug'] }, { abc123: details });
  assert.deepEqual(
    [e.id, e.title, e.start, e.venue, e.going, e.groupIds, e.multiDay, e.headliner, e.source],
    ['luma-abc123', 'Dev Days', details.start, 'Lean Techniques Office', 14, ['cijug'], false, false, 'manual'],
  );
  assert.equal(manualEvent({ luma: 'https://luma.com/abc123' }, {}), null, 'not fetched yet: left out until the refresh reads it');
  assert.throws(() => manualEvent({ luma: 'https://luma.com/abc123', start: '2026-10-20' }, { abc123: details }), /date and time from Luma/);
  assert.throws(() => manualEvent({ luma: 'https://example.com/abc123' }), /not a Luma event link/);
});

test('a hand-added event running past midnight is one night, not two days', () => {
  assert.equal(manualEvent({ title: 'Hack night', start: '2026-10-16', end: '2026-10-17', time: '18:00', endTime: '02:00' }).multiDay, false);
  assert.equal(manualEvent({ title: 'Conf', start: '2026-10-15', end: '2026-10-16', time: '08:00', endTime: '17:00' }).multiDay, true);
});

test('groups know their next event, upcoming count and last event', () => {
  const g = data.byId.webgeeks;
  assert.equal(g.nextEvent.title, 'Hacktoberfest');
  assert.equal(g.upcomingCount, 2, 'Hacktoberfest + the monthly series, counted once like its row and chip');
  assert.equal(g.lastEvent.title, 'Spring recap');
  assert.equal(data.byId.cijug.logo, null);
  assert.equal(data.updatedAt, '2026-10-07T15:20:00.000Z', 'newest fetch time across groups');
});

test('shortAddress drops the Des Moines ending but keeps suburbs', () => {
  assert.equal(shortAddress('833 5th Ave, Des Moines, IA 50309'), '833 5th Ave');
  assert.equal(shortAddress('555 17th Street,, Des Moines'), '555 17th Street');
  assert.equal(shortAddress('111 S 11th St, Ste 100, West Des Moines, IA 50265'), '111 S 11th St, Ste 100, West Des Moines');
  assert.equal(shortAddress('9131 Northpark Dr, Johnston, IA 50131-1234'), '9131 Northpark Dr, Johnston');
  assert.equal(shortAddress('22 9th Street, Des Moines, IA'), '22 9th Street', 'no ZIP');
  assert.equal(shortAddress('1055 SW Prairie Trail Pkwy, Ankeny, Iowa'), '1055 SW Prairie Trail Pkwy, Ankeny');
  assert.equal(shortAddress(undefined), null);
});

test('two spellings of one venue at the same street address count as one venue', () => {
  const keys = data.events.filter((e) => e.address?.startsWith('4501 NW Urbandale')).map((e) => e.venueKey);
  assert.ok(keys.length >= 2);
  assert.equal(new Set(keys).size, 1);
});

test('the old featured: key fails loudly instead of quietly un-pinking a conference', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsm-'));
  cpSync(dataDir, dir, { recursive: true });
  writeFileSync(path.join(dir, 'events.yaml'), '- title: Old Conf\n  start: 2026-11-01\n  featured: true\n');
  assert.throws(() => loadData({ dataDir: dir, now }), /now headliner/);
});

test('a joint meetup titled differently by each host is still one event', () => {
  const base = { start: '2026-10-20T22:30:00.000Z', address: '801 Grand Ave, Des Moines', venue: 'F&G' };
  const a = { ...base, title: 'Joint night - JVM vs. CLR', groupIds: ['cijug'] };
  assert.ok(sameNight(a, { ...base, title: 'JVM vs CLR (with CIJUG)', groupIds: ['iadnug'] }));
  assert.ok(!sameNight(a, { ...base, title: 'Kubernetes office hours', groupIds: ['devops'] }), 'two different talks in one building');
  assert.ok(!sameNight(a, { ...base, start: '2026-10-21T22:30:00.000Z', title: 'JVM vs CLR', groupIds: ['iadnug'] }), 'different night');
  assert.ok(!sameNight(a, { ...base, address: '1 Main St', venue: 'Elsewhere', title: 'JVM vs CLR', groupIds: ['iadnug'] }), 'different place');
  assert.ok(!sameNight(a, { ...a }), 'the same group twice is the series logic, not this');
});

test('every hand-written event and group website link is a web address', async () => {
  const YAML = (await import('yaml')).default;
  const { readFileSync } = await import('node:fs');
  const real = (f) => YAML.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
  const links = [
    ...real('events.yaml').map((e) => [e.title, e.url]),
    ...real('groups.yaml').flatMap((g) => [[g.id, g.website], [g.id, g.ical]]),
  ].filter(([, url]) => url != null);
  assert.ok(links.length > 3);
  for (const [name, url] of links) assert.match(String(url), /^https?:\/\//i, `${name}: ${url}`);
});

test('a Meetup group has one link to keep current: no website as well', async () => {
  const YAML = (await import('yaml')).default;
  const { readFileSync } = await import('node:fs');
  const groups = YAML.parse(readFileSync(new URL('../data/groups.yaml', import.meta.url), 'utf8'));
  for (const g of groups) assert.ok(!(g.meetup && g.website), `${g.id}: has both meetup and website`);
});

test('a quiet group (nothing coming up, no meetup in a year) is hidden but kept', () => {
  const ux = data.byId.uxdsm;
  assert.equal(ux.quiet, true);
  assert.equal(ux.lastMet, '2024-08-28T23:00:00.000Z', 'from the Meetup page, via the cache');
  assert.ok(!data.groups.includes(ux), 'not listed');
  assert.ok(data.allGroups.includes(ux), 'still there for /status/');
  assert.equal(ux.returning, false);
});

test('a group that met recently but has nothing scheduled stays listed', () => {
  const azure = data.byId.azure;
  assert.equal(azure.lastMet, '2026-07-22T17:00:00.000Z', 'only the archive knows this one');
  assert.equal(azure.quiet, false);
  assert.ok(data.groups.includes(azure));
  assert.equal(azure.lastEvent?.start, '2026-07-22T17:00:00.000Z', 'its card says when, from the archive');
  assert.equal(azure.states[0].last?.title, 'Azure in July');
});

test('a quiet group that posts an event is listed and marked "Back!" on that event only', () => {
  const idpa = data.byId.idpa;
  assert.deepEqual([idpa.quiet, idpa.returning], [false, true]);
  assert.deepEqual(find('IDPA is back: SQL Server 2025').back, ['idpa']);
  assert.equal(find('IDPA November').back, undefined, 'not the one after');
  // Once that event is over, lastMet catches up and the tag goes away.
  const later = loadData({ dataDir, now: Date.parse('2026-10-28T12:00:00Z') });
  assert.equal(later.byId.idpa.returning, false);
});

test('an ordinary group is neither quiet nor returning', () => {
  const g = data.byId.webgeeks;
  assert.deepEqual([g.quiet, g.returning], [false, false]);
  assert.deepEqual(data.events.filter((e) => e.back).map((e) => e.title), ['IDPA is back: SQL Server 2025']);
});

test('source health comes from status.json; no file means not checked yet', () => {
  assert.deepEqual(data.byId.idpa.health, { kind: 'details', since: '2026-10-03' });
  assert.deepEqual(data.byId.webgeeks.health, { kind: 'ok' });
  assert.equal(data.checkedOn, '2026-10-07');
  const dir = mkdtempSync(path.join(tmpdir(), 'dsm-'));
  cpSync(dataDir, dir, { recursive: true, filter: (f) => !/status\.json|built-on/.test(f) });
  const bare = loadData({ dataDir: dir, now });
  assert.equal(bare.byId.webgeeks.health, null);
  assert.equal(bare.checkedOn, null);
});

test('a group card is printed as it reads now and as it will once an event ending soon is over', () => {
  // Monday Oct 12, 9am: Hacktoberfest is tonight, the monthly series starts in November.
  const monday = loadData({ dataDir, now: Date.parse('2026-10-12T14:00:00Z') });
  const states = monday.byId.webgeeks.states.map((s) => [s.next?.title, s.last?.title, s.count, s.attrs]);
  assert.deepEqual(states, [
    ['Hacktoberfest', 'Spring recap', 2, { 'data-after': undefined, 'data-end': '2026-10-13T01:00:00.000Z', hidden: false }],
    ['Web Geeks Monthly Meeting', 'Hacktoberfest', 1, { 'data-after': '2026-10-13T01:00:00.000Z', 'data-end': undefined, hidden: true }],
  ], 'the series still counts once, and November is too far off to print what follows it');
  assert.equal(monday.byId.webgeeks.states[0].count, monday.byId.webgeeks.upcomingCount);
  // Nothing coming up: one state, the "Nothing scheduled" one.
  assert.deepEqual(monday.byId.uxdsm.states.map((s) => [s.next, s.count, s.attrs.hidden]), [[null, 0, false]]);
  assert.deepEqual(monday.endingSoon.map((e) => e.title), ['Hacktoberfest'], 'Recent events gets it once it ends');
});

test("a hand-added event's id: keeps its id (and /tv/?event= links) after a title change", async () => {
  const { manualEvent } = await import('../src/lib/data.mjs');
  const base = { title: 'Tech Fuse DSM', start: '2026-10-15' };
  assert.equal(manualEvent(base).id, 'manual-tech-fuse-dsm-2026-10-15');
  assert.equal(manualEvent({ ...base, id: 'manual-tech-fuse-dsm-2026-2026-10-15' }).id, 'manual-tech-fuse-dsm-2026-2026-10-15');
});
