import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';

import { Command, InvalidArgumentError, Option } from '@commander-js/extra-typings';
import Table from 'cli-table3';
import { Window } from 'happy-dom';

import { walk } from '../lib/walk.ts';

interface Options {
  ext: string;
  recursive?: boolean;
  depth: number;
}

const removeTag = (fragment: string): string => {
  const window = new Window();
  window.document.body.innerHTML = fragment;
  return window.document.body.textContent || '';
};

const processContent = (content: string) => {
  const withoutTags = removeTag(content);

  return withoutTags
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => line.trim())
    .join('\n');
};

const run = async ({ ext, recursive, depth }: Options, dir = '.') => {
  try {
    const files = walk(resolve(dir), {
      exts: [ext],
      maxDepth: recursive ? depth : 1,
    });

    const processedTable = new Table({
      head: ['File', 'New File'],
      colWidths: [40, 40],
      truncate: '...',
    });

    for await (const file of files) {
      const content = readFileSync(file.path, 'utf8');
      const processedContent = processContent(content);
      const ext = extname(file.name);
      const newPath = file.path.replace(new RegExp(`${ext}$`), `_no_tags${ext}`);
      await writeFile(newPath, processedContent);
      processedTable.push([file.path, newPath]);
    }

    if (processedTable.length > 0) {
      console.log('Files processed:');
      console.log(processedTable.toString());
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
    .name('remove_html_tag')
    .description('Remove HTML tags from files in a directory.')
    .arguments('[dir]')
    .option('-e, --ext <ext>', 'The file extension to process.', 'html')
    .option('-r, --recursive', 'Process files recursively.')
    .addOption(
      new Option('--depth <depth>', 'The maximum depth to process.')
        .argParser(parseNumber)
        .default(Infinity, 'Infinity'),
    )
    .action((dir, options, command) => {
      if (command.getOptionValueSource('depth') === 'cli' && !options.recursive) {
        command.error("error: option '--depth <depth>' depends on option '--recursive'");
      }
      return run(options, dir);
    })
    .parseAsync();
}
