// The wobbly rings behind a year page's cover and last slide and on its share
// image: half record grooves, half contour map. Drawn from a seed, so they're
// the same on every build.
const POINTS = 40;

// One SVG path per ring, largest first, centered on cx,cy.
export function rings({ seed, cx, cy, r, count = 24, wobble = 0.34 }) {
  const phase = [1, 2, 3].map((k) => ((seed * (k * 7919)) % 628) / 100);
  return Array.from({ length: count }, (_, i) => {
    const at = (p) => {
      const t = (p / POINTS) * Math.PI * 2;
      const w = 1 + wobble * (Math.sin(2 * t + phase[0] + i * 0.16) * 0.5 + Math.sin(3 * t + phase[1] - i * 0.11) * 0.35 + Math.sin(5 * t + phase[2] + i * 0.07) * 0.15);
      const radius = r * (1 - i / count) * w;
      return [cx + Math.cos(t) * radius, cy + Math.sin(t) * radius];
    };
    // Curves through the midpoints, so a few points still make a smooth ring.
    const xy = (p) => p.map(Math.round).join(' ');
    const mid = (p) => xy([0, 1].map((k) => (at(p)[k] + at(p + 1)[k]) / 2));
    return `M${mid(POINTS - 1)}${Array.from({ length: POINTS }, (__, p) => `Q${xy(at(p))} ${mid(p)}`).join('')}Z`;
  });
}

// The inks the rings cycle through, by name; the page and the image each have
// their own colors for them.
export const INKS = ['pink', 'blue', 'pink', 'ink', 'blue', 'paper'];
