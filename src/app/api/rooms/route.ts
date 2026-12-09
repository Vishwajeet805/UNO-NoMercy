import { z } from 'zod';
import { bodyOf, handle, json } from '@/lib/http';
import { createRoom } from '@/lib/service';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  return handle(async () => {
    const { nickname } = z.object({ nickname: z.string() }).parse(await bodyOf(req));
    return json(await createRoom(nickname), 201);
  });
}
