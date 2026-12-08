import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageSize } from '../scripts/image-size.mjs';
import { tourImage } from '../src/lib/tour-image.mjs';
import { reviewYears, yearInReview } from '../src/lib/year-in-review.mjs';

const byId = {
  pyowa: { id: 'pyowa', short: 'Pyowa' },
  cijug: { id: 'cijug', short: 'CIJUG' },
  old: { id: 'old', short: 'Old Group', quiet: true, meetupUrl: 'https://www.meetup.com/old/' },
};
let n = 0;
// An archive record. 23:00 UTC is an evening in Des Moines, same date.
const rec = (date, over = {}) => ({ id: `e${++n}`, group: 'pyowa', title: `Talk ${n}`, start: `${date}T23:00:00.000Z`, end: `${date}T23:59:00.000Z`, venue: 'Hub', url: `https://example.com/${n}`, ...over });
// The same event as the calendar (loadData().events) has it.
const onCalendar = ({ group, ...e }) => ({ ...e, groupIds: group ? [group] : [], ids: [e.id] });
// 24 Tuesdays, two weeks apart.
const tuesdays = () => Array.from({ length: 24 }, (_, i) => rec(new Date(Date.UTC(2026, 0, 6 + i * 14)).toISOString().slice(0, 10)));
const data = (archive, over = {}) => ({ archive, events: [], byId, years: {}, ...over });
const review = (archive, over) => yearInReview('2026', data(archive, over));

test("a year's page appears on December 1, Des Moines time, and stays", () => {
  const d = data(tuesdays());
  assert.deepEqual(reviewYears(d, Date.parse('2026-12-01T05:59:00Z')), []);
  assert.deepEqual(reviewYears(d, Date.parse('2026-12-01T06:01:00Z')), ['2026']);
  assert.deepEqual(reviewYears(d, Date.parse('2029-03-01T12:00:00Z')), ['2026']);
  assert.deepEqual(reviewYears(data(tuesdays().slice(0, 19)), Date.parse('2026-12-05T12:00:00Z')), [], 'too few events');
});

test('an event counts once whether it is archived, ended but not archived yet, or still to come', () => {
  const [last, next] = [rec('2026-12-10'), rec('2026-12-15')];
  const archive = tuesdays();
  const events = [onCalendar(archive.at(-1)), onCalendar(last), onCalendar(next), onCalendar(rec('2027-01-05'))];
  assert.equal(review(archive, { events }).events, 26);
  assert.equal(review([...archive, last], { events }).events, 26, 'the refresh archiving one changes nothing');
  // 9pm on New Year's Eve in Des Moines is already January in UTC.
  assert.equal(review([...archive, rec('2027-01-01', { start: '2027-01-01T03:00:00.000Z' })]).events, 25);
});

test('a joint meetup counts once and puts both hosts in the lineup', () => {
  const joint = { title: 'JVM vs CLR' };
  const y = review([...tuesdays(), rec('2026-03-04', joint), rec('2026-03-04', { ...joint, group: 'cijug' })]);
  assert.equal(y.events, 25);
  assert.equal(y.groups, 2);
  assert.deepEqual(y.lineup.map((l) => l.name), ['CIJUG', 'Pyowa']);
});

test('the weekday answer comes from the counts, and the Friday line only when it is true', () => {
  const friday = rec('2026-06-19');
  const years = { 2026: { friday: { id: friday.id, text: 'a party' } } };
  const { days } = review([...tuesdays(), friday], { years });
  assert.equal(days.headline, 'Des Moines barely does Fridays');
  assert.equal(days.answer, 'Tuesday, with 24.');
  assert.equal(days.friday.event.id, friday.id);
  assert.equal(review([...tuesdays(), friday, rec('2026-06-26')], { years }).days.friday, null, 'there was a second one');
  const many = Array.from({ length: 4 }, (_, i) => rec(`2026-05-0${i + 1}`, { start: `2026-05-${String(1 + i * 7).padStart(2, '0')}T23:00:00.000Z` }));
  assert.equal(review([...tuesdays(), ...many]).days.headline, 'Tuesday had the most');
});

test('the fullest week is left out when no week was busy', () => {
  assert.equal(review(tuesdays()).week, null);
  const busy = ['2026-06-29', '2026-06-30', '2026-07-01', '2026-07-01', '2026-07-02'].map((d, i) => rec(d, i === 4 ? { group: 'cijug' } : {}));
  const { week } = review([...tuesdays(), ...busy]);
  assert.equal(week.headline, 'Five shows in four days');
  assert.equal(week.text, 'June 29 to July 2, the fullest week on our list. Two different groups.');
  assert.deepEqual(week.days.map((d) => d.events.length), [1, 1, 2, 1]);
  const again = ['2026-08-10', '2026-08-11', '2026-08-12', '2026-08-13', '2026-08-13'].map((d) => rec(d));
  assert.match(review([...tuesdays(), ...busy, ...again]).week.text, /as full as any week/);
});

test('the fake slide needs every real event and exactly one made-up one; a missing id drops it', () => {
  const archive = tuesdays();
  const fake = { reveal: 'We made it up', items: [{ title: 'Real', id: archive[0].id, say: 'Yes.', by: 'Pyowa' }, { title: 'Also real', id: archive[1].id, say: 'Yes.', by: 'Pyowa' }, { title: 'Made up' }] };
  const y = review(archive, { years: { 2026: { fake } } });
  assert.deepEqual([y.fake.real, y.fake.others], ['Two', 'one']);
  assert.equal(y.fake.items[0].date, 'Jan 6');
  assert.equal(review(archive.slice(1), { years: { 2026: { fake } } }).fake, null);
  assert.equal(review(archive, { years: { 2026: { fake: { ...fake, items: fake.items.slice(0, 2) } } } }).fake, null);
  assert.equal(review(archive).fake, null);
});

test('AI needs a fair share of the titles, and whole words', () => {
  const titled = (titles) => tuesdays().map((e, i) => ({ ...e, title: titles[i] ?? e.title }));
  assert.equal(review(titled(['Maintaining email', 'Agentic AI'])).ai, null);
  assert.equal(review(titled(['AI night', 'Copilot tips', 'Two agents', 'An LLM at home'])).ai.count, 4);
});

test('the punctuation question runs only when exactly one mark is missing', () => {
  const titled = (titles) => tuesdays().map((e, i) => ({ ...e, title: titles[i] ?? e.title }));
  const { marks } = review(titled(['A: one', 'B: two', 'C & D', 'Why?']));
  assert.equal(marks.headline, 'Nobody shouted');
  assert.equal(marks.answer, 'Not one exclamation point in 24 titles. The colon got into 2 of them.');
  assert.equal(review(titled(['A: one', 'C & D', 'Wow!'])).marks.headline, 'No question marks');
  assert.equal(review(titled(['A: one', 'C & D'])).marks, null);
});

test('the lineup names each host once, A to Z, and copes with gone groups and missing links', () => {
  const noGroup = (date, over) => rec(date, { group: undefined, ...over });
  const { lineup, events } = review([
    ...tuesdays(), rec('2026-02-02', { group: 'old' }), rec('2026-02-03', { group: 'removed' }),
    noGroup('2026-03-02', { title: 'Happy Hour', hostedBy: 'IA Women in Tech', url: 'https://example.com/first' }),
    noGroup('2026-04-02', { title: 'Happy Hour 2', hostedBy: 'IA Women in Tech' }),
    noGroup('2026-05-04', { title: 'Code Camp', url: undefined }),
  ]);
  assert.equal(events, 29);
  assert.deepEqual(lineup.map((l) => [l.name, l.url]), [
    ['Code Camp', null],
    ['IA Women in Tech', 'https://example.com/first'],
    ['Old Group', 'https://www.meetup.com/old/'], // quiet: no card on /groups/ to link to
    ['Pyowa', '/groups/#pyowa'],
  ]);
});

test('the share image is a 2400×1260 PNG', async () => {
  const png = await tourImage({ year: 2026, events: 130, groups: 21 });
  assert.deepEqual(imageSize(png), { width: 2400, height: 1260 });
});
