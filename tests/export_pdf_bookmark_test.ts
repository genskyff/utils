import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

test('export_pdf_bookmark prints nested Acrobat bookmarks', async () => {
  const source = await readFile(
    new URL('../scripts/export_pdf_bookmark.js', import.meta.url),
    'utf8',
  );
  const lines: string[] = [];
  const acrobatConsole = {
    println: (value: string) => {
      lines.push(value);
    },
  };
  const bookmarkRoot = {
    children: [
      {
        name: 'Chapter 1',
        children: [{ name: 'Section 1.1' }],
      },
      { name: 'Appendix' },
    ],
  };

  runInNewContext(source, { bookmarkRoot, console: acrobatConsole });

  assert.deepEqual(lines, ['Chapter 1', '  Section 1.1', 'Appendix']);
});
