// Attaches the demo evidence photos in this folder to their demo reports (matched by exact title).
//
//   node supabase/seed/demo-photos/attach.js           upload + insert report_images (skips reports that already have a photo)
//   node supabase/seed/demo-photos/attach.js remove    delete these photos and their rows (run before demo_cleanup.sql)
//
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from web/.env.local (never printed).
// Photos are freely licensed; see CREDITS.md. They were resized and their EXIF/GPS data stripped.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const WEB = path.resolve(__dirname, '../../../web');
const { createClient } = require(path.join(WEB, 'node_modules/@supabase/supabase-js'));
const env = Object.fromEntries(
  fs.readFileSync(path.join(WEB, '.env.local'), 'utf8').split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const BUCKET = 'report-media';
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8'));

async function findReport(title) {
  const { data, error } = await db.from('reports').select('id, reporter_id, created_at').eq('title', title);
  if (error) throw new Error(error.message);
  if (!data || data.length !== 1) throw new Error(`expected exactly one report titled "${title}", found ${data ? data.length : 0}`);
  return data[0];
}

async function attach() {
  for (const p of manifest) {
    const r = await findReport(p.report);
    const { count } = await db.from('report_images').select('id', { count: 'exact', head: true }).eq('report_id', r.id);
    if (count) { console.log('skip (already has a photo):', p.file); continue; }
    const storagePath = `reports/${r.id}/${crypto.randomUUID()}.jpg`;
    const bytes = fs.readFileSync(path.join(__dirname, p.file));
    const { error: upErr } = await db.storage.from(BUCKET).upload(storagePath, bytes, { contentType: 'image/jpeg', upsert: false });
    if (upErr) throw new Error(`${p.file}: ${upErr.message}`);
    const { error: insErr } = await db.from('report_images').insert({
      report_id: r.id, uploader_id: r.reporter_id, kind: 'evidence', storage_path: storagePath, mime_type: 'image/jpeg',
      size_bytes: bytes.length, width: p.width, height: p.height, blur_data_url: p.blur, position: 0, created_at: r.created_at,
    });
    if (insErr) { await db.storage.from(BUCKET).remove([storagePath]); throw new Error(`${p.file}: ${insErr.message}`); }
    console.log('attached', p.file);
  }
}

async function remove() {
  for (const p of manifest) {
    let r;
    try { r = await findReport(p.report); } catch (e) { console.log('skip:', e.message); continue; }
    const { data: rows } = await db.from('report_images').select('id, storage_path').eq('report_id', r.id).eq('size_bytes', p.bytes);
    for (const row of rows || []) {
      await db.storage.from(BUCKET).remove([row.storage_path]);
      await db.from('report_images').delete().eq('id', row.id);
      console.log('removed', p.file);
    }
  }
}

(process.argv[2] === 'remove' ? remove() : attach()).catch((e) => { console.error('FAILED', e.message); process.exit(1); });
