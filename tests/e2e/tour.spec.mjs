// A year page (/year-in-review/2025/ in the fixtures; its hand-written bits are in
// fixtures/data/years.yaml): moving through the slides, the guesses, sharing,
// and what gets counted.
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures.mjs';

test.use({ reducedMotion: 'reduce' });

const slide = (page, name) => page.getByRole('region', { name, exact: true });
const bar = (page, name) => page.getByRole('navigation', { name: 'Slides' }).getByRole('button', { name, exact: true });
const beacons = async (page) => {
  const sent = [];
  await page.route('**/api/click', (route) => { sent.push(JSON.parse(route.request().postData())); route.fulfill({ status: 204 }); });
  return sent;
};

test('buttons, arrow keys and the progress bars move between slides and put focus there', async ({ page }) => {
  await page.goto('/year-in-review/2025/');
  await expect(slide(page, 'Cover')).toContainText('24 events on our list');
  await expect(page.getByRole('button', { name: 'Back' })).toBeHidden();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(slide(page, 'Guess the day').getByRole('heading')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Monday' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(slide(page, 'The fullest week').getByRole('heading')).toBeFocused();
  // Only the slide on screen can be reached.
  await expect(page.locator('.slide:not([inert])')).toHaveCount(1);
  await bar(page, 'The lineup').click();
  await expect(page.getByRole('heading', { name: 'The 2025 lineup' })).toBeFocused();
  await expect(bar(page, 'The lineup')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('button', { name: 'Next' })).toBeHidden();
  // The browser's own Back shortcuts still work.
  expect(await page.evaluate(() => ['altKey', 'metaKey'].map((k) => dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', [k]: true, cancelable: true }))))).toEqual([true, true]);
});

test('the first guess locks in and shows the answer', async ({ page }) => {
  await page.goto('/year-in-review/2025/');
  await bar(page, 'Guess the day').click();
  const game = slide(page, 'Guess the day');
  await game.getByRole('button', { name: 'Sunday' }).click();
  await expect(game.getByRole('heading')).toHaveText('Des Moines barely does Fridays');
  await expect(game.getByText('It’s Tuesday, with')).toBeVisible();
  await expect(game.getByText('You got it')).toBeHidden();
  await expect(game.getByRole('link', { name: 'a social on a roof' }).filter({ visible: true })).toHaveAttribute('href', /meetup\.com\/webgeeks/);
  await game.getByRole('button', { name: 'Monday' }).click({ force: true });
  await expect(game.locator('.mine')).toHaveText(/Sunday/);
});

test('tapping the fake, or a real one, says so', async ({ page }) => {
  await page.goto('/year-in-review/2025/');
  const game = slide(page, 'Tap the fake');
  await bar(page, 'Tap the fake').click();
  await expect(game.getByText('Made up', { exact: true })).toBeHidden();
  await game.getByRole('button', { name: 'A goat that writes Go' }).click();
  await expect(game.getByRole('heading')).toHaveText('We made up the goat');
  await expect(game.getByText('Nothing gets past you.')).toBeVisible();
  await expect(game.getByText('Made up', { exact: true })).toBeVisible();
  await page.reload();
  await bar(page, 'Tap the fake').click();
  await game.getByRole('button', { name: 'A party on a roof' }).click();
  await expect(game.getByText('Yours was real. So were the other two.')).toBeVisible();
});

test('views aside, it counts reaching the end once, links out, and shares that went through', async ({ page }) => {
  const sent = await beacons(page);
  await page.addInitScript(() => {
    window.addEventListener('click', (ev) => { if (ev.target.closest('a')) ev.preventDefault(); }, true);
    navigator.share = async ({ url }) => {
      window.shared = url;
      if (window.closeMenu) throw new DOMException('closed', 'AbortError');
    };
  });
  await page.goto('/year-in-review/2025/');
  await bar(page, 'The fullest week').click();
  await slide(page, 'The fullest week').getByRole('link', { name: 'Lambda: cold starts' }).click();
  await expect.poll(() => sent).toEqual([{ kind: 'tour', groups: ['webgeeks'], event: expect.stringMatching(/^webgeeks-y\d+$/), from: 'tour' }]);

  await bar(page, 'The lineup').click();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  const share = page.getByRole('button', { name: 'Share the tour' });
  await page.evaluate(() => { window.closeMenu = true; });
  await share.click();
  await page.evaluate(() => { window.closeMenu = false; });
  await share.click();
  expect(await page.evaluate(() => window.shared)).toBe('https://dsmtechevents.com/year-in-review/2025/');
  await expect.poll(() => sent.slice(1)).toEqual([{ kind: 'tour-end', event: '2025' }, { kind: 'share', event: '2025' }]);
});

test('with no share menu the link is copied, and with no clipboard it is shown', async ({ page }) => {
  const sent = await beacons(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { if (window.blocked) throw new Error('blocked'); window.copied = t; } } });
  });
  await page.goto('/year-in-review/2025/');
  await bar(page, 'The lineup').click();
  await page.locator('#share').click();
  await expect(page.locator('#share')).toHaveText('Link copied');
  await expect(page.locator('#share-status')).toHaveText('Link copied');
  expect(await page.evaluate(() => window.copied)).toBe('https://dsmtechevents.com/year-in-review/2025/');
  await page.evaluate(() => { window.blocked = true; });
  await page.locator('#share').click();
  await expect(page.locator('#share')).toHaveText('dsmtechevents.com/year-in-review/2025');
  await page.clock.runFor(3000);
  await expect(page.locator('#share')).toHaveText('Share the tour');
  expect(sent.filter((b) => b.kind === 'share')).toHaveLength(1);
});

test('it has its own share image and a sitemap entry, and only listed years have a page', async ({ page, request }) => {
  await page.goto('/year-in-review/2025/');
  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(image).toMatch(/^https:\/\/dsmtechevents\.com\/share\/2025\.png\?v=24-3$/);
  const png = await request.get(new URL(image).pathname);
  expect(png.headers()['content-type']).toContain('image/png');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://dsmtechevents.com/year-in-review/2025/');
  expect(await (await request.get('/sitemap.xml')).text()).toContain('<loc>https://dsmtechevents.com/year-in-review/2025/</loc>');
  expect((await request.get('/year-in-review/2026/')).status()).toBe(404);
});

// The strip at the top of the site; the fixtures show it through Oct 20, 2026.
test('the strip at the top opens the page, and stays closed once dismissed', async ({ page }) => {
  await page.goto('/');
  const strip = page.getByRole('complementary', { name: 'Year in review' });
  await strip.getByRole('link', { name: /The 2025 Tour/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/2025\s*Tour/);
  await page.goto('/groups/');
  await strip.getByRole('button', { name: 'Dismiss' }).click();
  await expect(strip).toBeHidden();
  await page.goto('/');
  await expect(strip).toBeHidden();
});

test('the strip is there through its last day and gone after, even on a page built before', async ({ page }) => {
  const strip = page.locator('#tour-strip');
  await page.clock.setFixedTime(new Date('2026-10-21T04:59:00Z')); // 11:59pm Oct 20 in Des Moines
  await page.goto('/about/');
  await expect(strip).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-10-21T05:00:00Z'));
  await page.goto('/about/');
  await expect(strip).toBeHidden();
});

for (const colorScheme of ['light', 'dark']) {
  test.describe(`${colorScheme} mode`, () => {
    test.use({ colorScheme });
    test('every slide passes axe, before and after its guess', async ({ page }) => {
      await page.goto('/year-in-review/2025/');
      const check = async (when) => {
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
        expect(violations.map((v) => `${when}: ${v.id} (${v.nodes.map((x) => x.target.join(' ')).join(', ')})`)).toEqual([]);
      };
      for (const b of await page.getByRole('navigation', { name: 'Slides' }).getByRole('button').all()) {
        const name = await b.getAttribute('aria-label');
        await b.click();
        await expect(slide(page, name).locator('h1, h2')).toBeInViewport();
        await check(name);
        const picks = slide(page, name).locator('[data-pick]');
        if (await picks.count()) {
          await picks.last().click();
          await check(`${name}, guessed`);
        }
      }
    });
  });
}
