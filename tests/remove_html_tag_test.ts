import { strict as assert } from 'node:assert';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { assertSuccess, runScript, withTempDir } from './test_utils.ts';

test('remove_html_tag removes tags and writes a sibling output file', async () => {
  await withTempDir(async (dir) => {
    const inputPath = join(dir, 'sample.html');
    const outputPath = join(dir, 'sample_no_tags.html');

    await writeFile(inputPath, '<p>Alpha</p>\n<p>Beta &amp; Gamma</p>\n');

    const result = await runScript('remove_html_tag.ts', ['--ext', 'html', dir]);

    assertSuccess(result);
    assert.match(result.stdout, /Files processed:/);
    assert.equal(await readFile(outputPath, 'utf8'), 'Alpha\nBeta & Gamma');
  });
});
