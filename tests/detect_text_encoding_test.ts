import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import iconv from 'iconv-lite';

import { assertSuccess, runScript, withTempDir } from './test_utils.ts';

test('detect_text_encoding reports detected text files', async () => {
  await withTempDir(async (dir) => {
    const inputPath = join(dir, 'utf8.txt');
    await writeFile(inputPath, 'hello, encoding\n');

    const result = await runScript('detect_text_encoding.ts', [dir]);

    assertSuccess(result);
    assert.match(result.stdout, /Files detected:/);
    assert.match(result.stdout, /Encoding/);
  });
});

test('detect_text_encoding reports GBK encoded files', async () => {
  await withTempDir(async (dir) => {
    const inputPath = join(dir, 'gbk.txt');
    const content = '这是一段用于编码识别的 GBK 文本，包含多组中文字符和标点。';

    await writeFile(inputPath, iconv.encode(content, 'gbk'));

    const result = await runScript('detect_text_encoding.ts', ['--include', dir]);

    assertSuccess(result);
    assert.match(result.stdout, /Files detected:/);
    assert.match(result.stdout, /GB(?:18030|K|2312)/i);
  });
});
