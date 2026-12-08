// The share image for /year-in-review/2026/: /share/2026.png.
import type { APIRoute } from 'astro';
import { loadData } from '../../lib/data.mjs';
import { tourImage } from '../../lib/tour-image.mjs';
import { yearInReview } from '../../lib/year-in-review.mjs';

export const getStaticPaths = () => Object.keys(loadData().years).map((year) => ({ params: { year } }));

export const GET: APIRoute = async ({ params }) =>
  new Response(new Uint8Array(await tourImage(yearInReview(params.year!, loadData()))), { headers: { 'Content-Type': 'image/png' } });
