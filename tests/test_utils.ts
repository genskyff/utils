import { strict as assert } from 'node:assert';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface CommandResult {
  code: number;
  success: boolean;
  stdout: string;
  stderr: string;
}

interface CommandOptions {
  cwd?: string;
  env?: Record<string, string>;
}

export const scriptPath = (name: string): string => {
  return join(import.meta.dirname, '..', 'scripts', name);
};

export const runScript = async (
  name: string,
  args: string[] = [],
  options: CommandOptions = {},
): Promise<CommandResult> => {
  return await runCommand(process.execPath, [scriptPath(name), ...args], options);
};

export const runCommand = (
  command: string,
  args: string[] = [],
  options: CommandOptions = {},
): Promise<CommandResult> => {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      {
        cwd: options.cwd,
        env: options.env && { ...process.env, ...options.env },
        encoding: 'utf8',
      },
      (error, stdout, stderr) => {
        const code = error ? error.code : 0;
        if (typeof code !== 'number') {
          reject(error);
          return;
        }

        resolve({ code, success: code === 0, stdout, stderr });
      },
    );
  });
};

export const assertSuccess = (result: CommandResult): void => {
  assert.equal(
    result.code,
    0,
    `Expected command to exit successfully.\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
  );
};

export const withTempDir = async <T>(fn: (dir: string) => Promise<T>): Promise<T> => {
  const dir = await mkdtemp(join(tmpdir(), 'utils_test_'));

  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true });
  }
};
