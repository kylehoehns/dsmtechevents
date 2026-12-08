// The share image for each year's page: /share/2026.png.
import type { APIRoute } from 'astro';
import { loadData } from '../../lib/data.mjs';
import { tourImage } from '../../lib/tour-image.mjs';
import { reviewYears, yearInReview } from '../../lib/year-in-review.mjs';

export const getStaticPaths = () => reviewYears(loadData()).map((year) => ({ params: { year } }));

export const GET: APIRoute = async ({ params }) =>
  new Response(new Uint8Array(await tourImage(yearInReview(params.year!, loadData()))), { headers: { 'Content-Type': 'image/png' } });
