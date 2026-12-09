import { handle, json, tokenFrom } from '@/lib/http';
import { getState } from '@/lib/service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await ctx.params;
    const url = new URL(req.url);
    const revParam = url.searchParams.get('rev');
    const rev = revParam !== null && /^\d+$/.test(revParam) ? Number(revParam) : null;
    const timings: string[] = [];
    const result = await getState(code, tokenFrom(req), rev, url.searchParams.get('force') === '1', timings);
    return json(result, 200, { 'Server-Timing': timings.join(', ') });
  });
}
