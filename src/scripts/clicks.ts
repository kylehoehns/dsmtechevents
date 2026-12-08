// Counts outbound clicks (docs/ANALYTICS.md): which kind of link, which
// group(s), which event, and which part of the site. Nothing about the
// visitor. sendBeacon survives the page being left, and a failure never gets
// in the way of the link.
export const beacon = (body: Record<string, unknown>) => {
  if (!import.meta.env.PROD) return;
  try { navigator.sendBeacon('/api/click', JSON.stringify(body)); } catch {}
};

// Where on the site: a filtered list first (search or one group), then the
// section the link sits in.
const whereFrom = (a: Element) => {
  const params = new URLSearchParams(location.search);
  if (a.closest('#day-panel, #calendar-view')) return 'calendar';
  if (params.get('q')) return 'search';
  if (params.get('group')) return 'group-filter';
  if (a.closest('#headliners')) return 'headliners';
  if (a.closest('#recent')) return 'recent';
  if (location.pathname.startsWith('/groups')) return 'groups-page';
  if (a.closest('.tour')) return 'tour';
  const heading = a.closest('[data-sec]')?.querySelector('h2')?.textContent?.trim();
  if (heading) return { 'This week': 'this-week', 'Next week': 'next-week', 'Further out': 'further' }[heading] ?? 'later';
  return 'other';
};

document.addEventListener('click', (ev) => {
  const a = (ev.target as Element).closest<HTMLElement>('[data-click]');
  if (!a) return;
  const host = a.closest<HTMLElement>('[data-groups]');
  beacon({ kind: a.dataset.click, groups: host?.dataset.groups?.split(' ').filter(Boolean) ?? [], event: a.closest<HTMLElement>('[data-id]')?.dataset.id ?? '', from: whereFrom(a) });
});
