import { strict as assert } from 'node:assert';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { assertSuccess, runScript, withTempDir } from './test_utils.ts';

test('pipe2flow prints a dry-run lodash flow transform', async () => {
  await withTempDir(async (dir) => {
    const targetDir = join(dir, 'target');
    const inputPath = join(targetDir, 'example.js');
    const source = 'const result = value |> first |> second;\n';

    await mkdir(targetDir);
    await writeFile(inputPath, source);

    const result = await runScript('pipe2flow.ts', [], { cwd: dir });

    assertSuccess(result);
    assert.match(result.stdout, /import\{flow\}from"lodash\/fp";/);
    assert.match(result.stdout, /flow\(first,second\)\(value\)/);
    assert.match(result.stdout, /Dry run, no files were modified\./);
    assert.equal(await readFile(inputPath, 'utf8'), source);
  });
});
