import { handle, json } from '@/lib/http';
import { getRoomInfo } from '@/lib/service';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await ctx.params;
    const info = await getRoomInfo(code);
    return info ? json(info) : json({ error: 'Room not found.' }, 404);
  });
}
