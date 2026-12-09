import { bodyOf, handle, json, tokenFrom } from '@/lib/http';
import { act } from '@/lib/service';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await ctx.params;
    const timings: string[] = [];
    const view = await act(code, tokenFrom(req), await bodyOf(req), timings);
    return json({ view }, 200, { 'Server-Timing': timings.join(', ') });
  });
}
