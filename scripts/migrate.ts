import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const pool = new Pool({ connectionString: url });
  const sql = readFileSync(join(process.cwd(), 'drizzle', '0000_init.sql'), 'utf8');
  await pool.query(sql);
  const { rows } = await pool.query("select table_name from information_schema.tables where table_schema='public' order by 1");
  console.log('Migrated. Tables:', rows.map((r) => r.table_name).join(', '));
  await pool.end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
