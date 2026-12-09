import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

type G = typeof globalThis & { __unoPool?: Pool; __unoDb?: NodePgDatabase<typeof schema> };
const g = globalThis as G;

export function getDb(): NodePgDatabase<typeof schema> {
  if (!g.__unoDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not configured');
    g.__unoPool = new Pool({ connectionString: url, max: 4, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
    g.__unoDb = drizzle(g.__unoPool, { schema });
  }
  return g.__unoDb;
}
export { schema };
