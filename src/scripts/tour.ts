// A year page's slides and games (src/pages/[year].astro). The page is
// complete without this: every slide is there and swipes sideways. This adds
// the buttons, the arrow keys, the guesses and the share button.
import { beacon } from './clicks';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const behavior = (): ScrollBehavior => (still.matches ? 'auto' : 'smooth');
const tour = document.querySelector<HTMLElement>('.tour')!;
const main = tour.querySelector('main')!;
const slides = [...main.querySelectorAll<HTMLElement>('.slide')];
const bars = [...tour.querySelectorAll<HTMLButtonElement>('.bars button')];
const prev = document.getElementById('prev') as HTMLButtonElement;
const next = document.getElementById('next') as HTMLButtonElement;
const heading = (slide: HTMLElement) => slide.querySelector<HTMLElement>('h1, h2')!;
const year = tour.dataset.year!;

let current = -1;
let aim = -1; // the slide a button or key is scrolling to; -1 for a swipe
let finished = false;

function show(i: number) {
  current = i;
  slides.forEach((s, j) => { s.inert = j !== i; });
  slides[i].classList.add('seen');
  bars.forEach((b, j) => {
    b.classList.toggle('on', j <= i);
    if (j === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
  // The bars and buttons sit on the slide, so they take its colors.
  tour.dataset.stock = slides[i].dataset.stock;
  tour.classList.toggle('on-art', slides[i].classList.contains('art'));
  tour.classList.toggle('last', i === slides.length - 1);
  prev.disabled = i === 0;
  next.disabled = i === slides.length - 1;
  // Buttons and keys move focus to the new slide; a swipe leaves it alone.
  if (i === aim) {
    aim = -1;
    heading(slides[i]).focus({ preventScroll: true });
  }
  if (i === slides.length - 1 && !finished) {
    finished = true;
    beacon({ kind: 'tour-end', event: year });
  }
}

function go(to: number) {
  const i = Math.max(0, Math.min(slides.length - 1, to));
  aim = i === current ? -1 : i;
  main.scrollTo({ left: i * main.clientWidth, behavior: behavior() });
}

main.addEventListener('scroll', () => {
  const i = Math.round(main.scrollLeft / main.clientWidth);
  if (i !== current) show(i);
}, { passive: true });
main.addEventListener('touchstart', () => { aim = -1; }, { passive: true });
bars.forEach((b, i) => b.addEventListener('click', () => go(i)));
prev.addEventListener('click', () => go(current - 1));
next.addEventListener('click', () => go(current + 1));
addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return; // Cmd+Left is the browser's Back
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  go(current + step);
});
addEventListener('resize', () => main.scrollTo({ left: current * main.clientWidth }));

// The games. Everything a guess reveals is already on the page, hidden; the
// first tap locks the guess and shows it.
for (const game of main.querySelectorAll<HTMLElement>('.game')) {
  game.addEventListener('click', (ev) => {
    const pick = (ev.target as Element).closest<HTMLElement>('[data-pick]');
    if (!pick || 'done' in game.dataset) return;
    game.dataset.done = '';
    pick.classList.add('mine');
    for (const b of game.querySelectorAll('[data-pick]')) b.setAttribute('aria-disabled', 'true');
    const h = heading(game);
    h.textContent = h.dataset.after!;
    for (const el of game.querySelectorAll<HTMLElement>('[data-ask]')) el.hidden = true;
    for (const el of game.querySelectorAll<HTMLElement>('[data-after-guess]')) {
      el.hidden = !['any', pick.dataset.pick].includes(el.dataset.afterGuess);
    }
    // On a short screen the answer is above the button that was tapped.
    game.scrollTo({ top: 0, behavior: behavior() });
  });
}

// The device's own share menu where there is one, otherwise copy the link,
// otherwise show it. Only a share that went through is counted.
const share = document.getElementById('share') as HTMLButtonElement;
const label = share.textContent;
const status = document.getElementById('share-status')!;
const link = share.dataset.url!;
let reset = 0;
share.addEventListener('click', async () => {
  const say = (text: string) => {
    share.textContent = text;
    status.textContent = text;
    clearTimeout(reset);
    reset = window.setTimeout(() => { share.textContent = label; status.textContent = ''; }, 2500);
  };
  if (navigator.share) {
    try {
      await navigator.share({ url: link });
      beacon({ kind: 'share', event: year });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return; // closed the menu
    }
  }
  try {
    await navigator.clipboard.writeText(link);
    beacon({ kind: 'share', event: year });
    say('Link copied');
  } catch {
    say(link.replace(/^https:\/\/|\/$/g, ''));
  }
});

// A reload can come back part way along.
for (const s of slides) heading(s).tabIndex = -1;
show(Math.round(main.scrollLeft / main.clientWidth));
tour.classList.add('ready');
