import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

interface WalkOptions {
  exts: string[];
  maxDepth?: number;
}

export async function* walk(
  root: string,
  { exts, maxDepth = Infinity }: WalkOptions,
): AsyncGenerator<{ path: string; name: string }> {
  if (maxDepth < 1) {
    return;
  }

  const suffixes = exts.map((ext) => (ext.startsWith('.') ? ext : `.${ext}`));

  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);

    if (entry.isDirectory()) {
      yield* walk(path, { exts: suffixes, maxDepth: maxDepth - 1 });
    } else if (entry.isFile() && suffixes.some((suffix) => entry.name.endsWith(suffix))) {
      yield { path, name: entry.name };
    }
  }
}
