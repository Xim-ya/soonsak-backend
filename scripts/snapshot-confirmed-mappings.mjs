// node scripts/snapshot-confirmed-mappings.mjs <new-directory>
// Snapshot human-confirmed labels before changing the matcher. Tune on development;
// use evaluation for reporting. Retire evaluation cases used to design a fix.
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const destination = process.argv[2];
if (!destination) throw new Error('Supply a new snapshot directory');
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
const splits = { development: [], evaluation: [] };
let cursor;
for (;;) {
  let query = db.from('videos').select('id,title,content_id,content_type')
    .eq('status', 'confirmed').not('content_id', 'is', null)
    .not('content_type', 'is', null).order('id').limit(500);
  if (cursor) query = query.gt('id', cursor);
  const { data, error } = await query;
  if (error) throw error;
  if (!data.length) break;
  for (const row of data) {
    // Keep every review of the same work on the same side of the split.
    const hash = createHash('sha256').update(row.content_type + '/' + row.content_id).digest();
    const group = hash.readUInt32BE(0) % 5 === 0 ? 'evaluation' : 'development';
    splits[group].push(JSON.stringify({
      videoId: row.id, title: row.title, expectedType: row.content_type, expectedId: row.content_id,
    }));
  }
  cursor = data.at(-1).id;
}
await mkdir(destination);
for (const [name, rows] of Object.entries(splits)) {
  await writeFile(join(destination, name + '.jsonl'), rows.join('\n') + '\n');
  console.log(name, rows.length);
}
