import { readFileSync } from 'node:fs';
import { supabaseAdmin as db } from '../src/config/supabase';
import { mapExercise, SourceExercise } from '../src/modules/content/exerciseImport';

const SOURCE_URL = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json';
const dryRun = process.argv.includes('--dry-run');

async function main() {
  console.log('Downloading exercises...');
  const res = await fetch(SOURCE_URL);
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  const source = (await res.json()) as SourceExercise[];

  // Optional tutorial links: { "barbell_squat": "https://www.youtube.com/watch?v=..." }
  const videos = JSON.parse(readFileSync('data/exercise-videos.json', 'utf8')) as Record<string, string>;

  const rows = source.map((ex) => {
    const row = mapExercise(ex);
    return { ...row, video_url: videos[row.slug] ?? null };
  });

  const slugs = new Set(rows.map((r) => r.slug));
  if (slugs.size !== rows.length) throw new Error('Duplicate exercise slugs in the source data');
  const unknown = Object.keys(videos).filter((s) => !slugs.has(s));
  if (unknown.length) console.warn(`Video links for unknown exercises (ignored): ${unknown.join(', ')}`);

  const active = rows.filter((r) => r.is_active).length;
  console.log(`${rows.length} exercises (${active} active, ${rows.length - active} hidden specialist exercises)`);
  if (dryRun) return console.log('Dry run: nothing written.');

  for (let i = 0; i < rows.length; i += 100) {
    // video_url is only overwritten when a link is provided
    const batch = rows.slice(i, i + 100).map(({ video_url, ...rest }) => (video_url ? { ...rest, video_url } : rest));
    const { error } = await db.from('exercises').upsert(batch, { onConflict: 'slug' });
    if (error) throw error;
    console.log(`  imported ${Math.min(i + 100, rows.length)} / ${rows.length}`);
  }
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});