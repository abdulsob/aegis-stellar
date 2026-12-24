import { NextRequest, NextResponse } from 'next/server';
import { genericAssessment } from '../../../lib/generic';
import { classify, finalize } from '../../../lib/report';
export const dynamic = 'force-dynamic'; export const maxDuration = 60;
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const g = await genericAssessment(body);
    const report = await finalize({ product: 'Vigil preventive verification', ...g,
      classification: classify(g.before, `${g.sourceLabel} Best bid ${g.observed.bestBid?.price ?? 'none'}, ${g.observed.bidLevels} bid levels, latest trade ${g.observed.latestTradeTs ?? 'none'}.`) });
    return NextResponse.json(report);
  } catch (e: any) {
    return NextResponse.json({ error: 'Generic assessment failed', detail: e.message }, { status: 400 });
  }
}
