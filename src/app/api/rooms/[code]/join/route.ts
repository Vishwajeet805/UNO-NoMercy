import { z } from 'zod';
import { bodyOf, handle, json } from '@/lib/http';
import { joinRoom } from '@/lib/service';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const { code } = await ctx.params;
    const { nickname } = z.object({ nickname: z.string() }).parse(await bodyOf(req));
    return json(await joinRoom(code, nickname), 201);
  });
}
