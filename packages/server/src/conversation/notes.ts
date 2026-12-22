import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { Note } from '@shared/protocol';

/** Markdown notes from `<home>/notes`, newest first; the title is the first `# heading`. */
export async function readNotes(home: string): Promise<Note[]> {
  const dir = join(home, 'notes');
  const names = (await readdir(dir).catch(() => [] as string[])).filter(f => f.endsWith('.md'));
  const list = await Promise.all(
    names.map(async f => {
      const text = await readFile(join(dir, f), 'utf8');
      return { name: f, title: text.match(/^#\s+(.+)$/m)?.[1] || f, at: (await stat(join(dir, f))).mtimeMs, text };
    })
  );
  return list.sort((a, b) => b.at - a.at);
}
