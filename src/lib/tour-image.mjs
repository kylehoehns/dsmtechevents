// A year page's share image (/share/2026.png, src/pages/share/[year].png.ts),
// drawn by the build so its counts match the page. Like the site's own
// (scripts/og-image.mjs), it's 2400×1260, and the poster fills the middle
// 630×630 square, which is all that small link cards show.
import fs from 'node:fs';
import path from 'node:path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { INKS, rings } from './tour-art.mjs';

const W = 1200;
const H = 630;
// The light theme's inks (global.css): bright paper stands out in a chat.
const C = { paper: '#f3ede1', ink: '#1d1b2b', pink: '#ff4fa3', blue: '#0a6cc0', tape: 'rgba(236, 222, 186, 0.92)' };
const FONT = path.resolve('node_modules/@fontsource/big-shoulders-display/files/big-shoulders-display-latin-900-normal.woff');

const h = (style, ...children) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children: children.flat() } });
const type = (size, text, style = {}) => h({ fontSize: size, lineHeight: 0.87, textTransform: 'uppercase', whiteSpace: 'nowrap', ...style }, text);
// Pink printed a little off behind the ink.
const big = (text) => h({ position: 'relative' },
  type(212, text, { position: 'absolute', left: 9, top: 7, color: C.pink }),
  type(212, text, { position: 'relative' }));
// A paper label with a hard shadow, outside the middle square.
const label = (n, text, style) => h({ position: 'absolute', flexDirection: 'column', alignItems: 'center', background: C.paper, boxShadow: `9px 9px 0 ${C.ink}`, padding: '16px 20px 14px', ...style }, type(150, String(n)), type(60, text));

export async function tourImage({ year, events, groups }) {
  const card = h({ position: 'relative', width: W, height: H, color: C.ink, fontFamily: 'Display' },
    h({ position: 'absolute', left: 322, top: 44, width: 556, height: 492, flexDirection: 'column', alignItems: 'center', background: C.paper, boxShadow: `14px 14px 0 ${C.ink}`, transform: 'rotate(-2deg)', paddingTop: 36 },
      h({ position: 'absolute', top: -20, left: 193, width: 170, height: 42, background: C.tape, transform: 'rotate(-3deg)' }),
      h({ flexDirection: 'column', alignItems: 'center', transform: 'skewX(-8deg)' }, big(String(year)), big('Tour')),
      h({ position: 'absolute', left: 0, right: 0, bottom: 0, justifyContent: 'center', background: C.ink, color: C.paper, padding: '22px 0 14px' }, type(66, 'Des Moines tech'))),
    label(events, 'events', { left: 50, top: 190, transform: 'rotate(-5deg)' }),
    label(groups, 'groups', { right: 56, top: 270, transform: 'rotate(4deg)' }));
  const svg = await satori(card, { width: W, height: H, fonts: [{ name: 'Display', data: fs.readFileSync(FONT), weight: 900 }] });
  const art = rings({ seed: 41, cx: 520, cy: 330, r: 1000, count: 22 }).map((d, i) => `<path d="${d}" fill="${C[INKS[i % INKS.length]]}"/>`).join('');
  // The rings go in first, under everything satori drew.
  const full = svg.replace(/^<svg[^>]*>/, (open) => `${open}<rect width="${W}" height="${H}" fill="${C.pink}"/>${art}`);
  return new Resvg(full, { fitTo: { mode: 'width', value: W * 2 } }).render().asPng();
}
