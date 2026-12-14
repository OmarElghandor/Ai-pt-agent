import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
function loadEnv(name: string) {
  const path = resolve(process.cwd(), name);
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!key || process.env[key] !== undefined) continue;
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    process.env[key] = val;
  }
}
loadEnv('.env.local'); loadEnv('.env');
async function main() {
  const { getPublishedLesson, getLatestLessonPack } = await import('@/lib/v2/content/getPublishedLesson');
  const pub = await getPublishedLesson(8);
  console.log('published', pub ? `v${pub.version}` : null);
  if (!pub) {
    const latest = await getLatestLessonPack(8);
    console.log('latest pack', latest ? `v${latest.version} ${latest.status}` : null);
  } else {
    const pat = pub.pack.items.find((i) => i.type === 'pattern');
    console.log('pattern', pat?.id, 'slots', (pat as any)?.slots?.length, 'mistakes', (pat as any)?.common_mistakes?.length);
    const ns = pub.pack.items.filter((i) => i.type === 'number_set');
    console.log('number_sets', ns.map((s: any) => s.id));
  }
  process.exit(0);
}
main();
