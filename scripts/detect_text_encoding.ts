import { readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';

import { Command, InvalidArgumentError, Option } from '@commander-js/extra-typings';
import { detectFile } from 'chardet';
import Table from 'cli-table3';
import iconv from 'iconv-lite';

import { walk } from '../lib/walk.ts';

interface Options {
  ext: string;
  recursive?: boolean;
  depth: number;
  transform?: boolean;
  include?: boolean;
}

const detectFileEncoding = async (path: string) => {
  const encoding = await detectFile(path);
  return encoding;
};

const convertToGB18030 = async (path: string, encoding: string) => {
  try {
    const bytes = await readFile(path);
    const content = iconv.decode(bytes, encoding);
    const buffer = iconv.encode(content, 'GB18030');
    const ext = extname(path);
    const newPath = path.replace(new RegExp(`${ext}$`), `_GB18030${ext}`);

    await writeFile(newPath, buffer);
  } catch (error) {
    console.error(`Error converting ${path} to GB18030:\n`, error);
  }
};

const run = async ({ ext, recursive, depth, transform, include }: Options, dir: string = '.') => {
  try {
    const files = walk(resolve(dir), {
      exts: [ext],
      maxDepth: recursive ? depth : 1,
    });

    const okTable = new Table({
      head: ['File', 'Encoding'],
      colWidths: [60, 20],
      truncate: '...',
    });
    const errTable = new Table({
      head: ['File'],
      colWidths: [60],
      truncate: '...',
    });
    const convertedTable = new Table({
      head: ['File', 'Old Encoding'],
      colWidths: [60, 20],
      truncate: '...',
    });

    const detected: [path: string, encoding: string][] = [];

    for await (const file of files) {
      const encoding = await detectFileEncoding(file.path);

      if (!encoding) {
        errTable.push([file.path]);
        continue;
      }

      if (!include && encoding === 'GB18030') {
        continue;
      }

      detected.push([file.path, encoding]);
    }

    if (detected.length === 0) {
      console.log('No files to detect.');
    } else {
      if (!transform) console.log('Files detected:');
      for (const [path, encoding] of detected) {
        if (transform && encoding !== 'GB18030') {
          await convertToGB18030(path, encoding);
          convertedTable.push([path, encoding]);
        }
      }
      if (!transform) {
        okTable.push(...detected);
        console.log(okTable.toString());
      }
    }

    if (errTable.length > 0) {
      console.log('\nFiles with unknown encoding:');
      console.log(errTable.toString());
    }

    if (convertedTable.length > 0) {
      console.log('\nFiles converted to GB18030:');
      console.log(convertedTable.toString());
    }
  } catch (error) {
    console.error('An error occurred:\n', error);
  }
};

const parseNumber = (value: string) => {
  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    throw new InvalidArgumentError('Not a number.');
  }
  return parsed;
};

if (import.meta.main) {
  await new Command()
    .name('detect_text_encoding')
    .description('Detect and optionally transform text file encodings to GB18030.')
    .arguments('[dir]')
    .option('-e, --ext <ext>', 'The file extension to process.', 'txt')
    .option('-r, --recursive', 'Process files recursively.')
    .addOption(
      new Option('--depth <depth>', 'The maximum depth to process.')
        .argParser(parseNumber)
        .default(Infinity, 'Infinity'),
    )
    .option('-t, --transform', 'Transform files to GB18030 encoding.')
    .option('-i, --include', 'Include files that are already GB18030 encoded.')
    .action((dir, options, command) => {
      if (command.getOptionValueSource('depth') === 'cli' && !options.recursive) {
        command.error("error: option '--depth <depth>' depends on option '--recursive'");
      }
      return run(options, dir);
    })
    .parseAsync();
}
