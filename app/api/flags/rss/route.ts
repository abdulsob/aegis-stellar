import { loadFlags } from '../../../../lib/flags';
import { rssFeed } from '../../../../lib/delivery';
export const dynamic='force-dynamic';
export async function GET(){
  const feed=await loadFlags();
  return new Response(rssFeed(feed.flags),{headers:{'content-type':'application/rss+xml; charset=utf-8'}});
}
