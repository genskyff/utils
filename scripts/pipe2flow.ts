import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { generate } from '@babel/generator';
import { parse } from '@babel/parser';
import traverse, { type NodePath } from '@babel/traverse';
import * as t from '@babel/types';

import { walk } from '../lib/walk.ts';

const CONFIG = {
  dir: './target',
  exts: ['.js', '.jsx'],
  dryRun: true,
};

type Operands = [t.Expression, ...t.Expression[]];

const collectPipelineChain = (path: NodePath<t.BinaryExpression>) => {
  let current = path;

  const operands = collectNestedPipeline(current.node);

  while (
    current.parentPath?.isBinaryExpression() &&
    current.parentPath.node.operator === '|>' &&
    current.parentPath.node.left === current.node
  ) {
    current = current.parentPath;
    operands.push(current.node.right);
  }

  return {
    operands,
    topPath: current,
  };
};

const collectNestedPipeline = (expr: t.Expression): Operands => {
  if (!(t.isBinaryExpression(expr) && expr.operator === '|>' && t.isExpression(expr.left))) {
    return [expr];
  }

  const leftOperands = collectNestedPipeline(expr.left);

  return [...leftOperands, expr.right];
};

const createFlowExpression = ({ operands }: { operands: Operands }) => {
  const initialValue = operands[0];
  const functions = operands.slice(1);

  // create flow(func1, func2, ...)(initialValue)
  return t.callExpression(t.callExpression(t.identifier('flow'), functions), [initialValue]);
};

const processSrc = (src: string) => {
  const ast = parse(src, {
    sourceType: 'module',
    plugins: ['jsx', ['pipelineOperator', { proposal: 'fsharp' }], 'exportDefaultFrom'],
    tokens: true,
    createParenthesizedExpressions: true,
  });
  let shouldTransform = false;

  traverse(ast, {
    Program: {
      exit(path) {
        if (path.scope.hasBinding('flow')) {
          const binding = path.scope.getBinding('flow');
          if (
            binding &&
            binding.path.parent.type === 'ImportDeclaration' &&
            (binding.path.parent.source.value === 'lodash' ||
              binding.path.parent.source.value === 'lodash/fp')
          ) {
            return;
          }
        }

        if (shouldTransform) {
          const importDeclaration = t.importDeclaration(
            [t.importSpecifier(t.identifier('flow'), t.identifier('flow'))],
            t.stringLiteral('lodash/fp'),
          );
          const lastImport = path
            .get('body')
            .findLast((statement) => statement.isImportDeclaration());

          if (lastImport) {
            lastImport.insertAfter(importDeclaration);
          } else {
            path.unshiftContainer('body', importDeclaration);
          }
        }
      },
    },

    BinaryExpression: {
      exit(path) {
        const { node } = path;
        if (node.operator !== '|>') {
          return;
        }

        shouldTransform = true;

        if (t.isBinaryExpression(node.left) && node.left.operator === '|>') {
          return;
        }

        const pipelineChain = collectPipelineChain(path);
        const flowExpression = createFlowExpression(pipelineChain);
        pipelineChain.topPath.replaceWith(flowExpression);
      },
    },
  });

  const { code } = generate(ast, { retainLines: true, experimental_preserveFormat: true }, src);
  return [shouldTransform, code] as const;
};

const run = async () => {
  const files = walk(resolve(CONFIG.dir), {
    exts: CONFIG.exts,
    maxDepth: Infinity,
  });
  let count = 0;

  try {
    for await (const file of files) {
      const src = readFileSync(file.path, 'utf8');
      const [shouldTransform, code] = processSrc(src);

      if (shouldTransform && CONFIG.dryRun) {
        count++;
        console.log('-'.repeat(file.path.length));
        console.log(file.path);
        console.log('-'.repeat(file.path.length));
        console.log(code);
        console.log();
      } else if (shouldTransform) {
        count++;
        console.log(`Processing ${file.path}`);
        await writeFile(file.path, code);
      }
    }
    console.log('-'.repeat(40));
    console.log(`Processed ${count} files.`);
    if (CONFIG.dryRun && count > 0) {
      console.log('Dry run, no files were modified.');
      console.log('set CONFIG.dryRun = false to apply changes.');
    }
  } catch (error) {
    console.error('An error occurred:\n', error);
  }
};

if (import.meta.main) {
  await run();
}
