/**
 * The web app's starter pack (../starter.ts): only a development build has it. The file is named
 * with its ending, since Jest would else load starter.native.ts.
 */
import ts from 'typescript';

import { parseSource, requiredInDevelopment } from '@/testing/source';

declare const __dirname: string;
const build = globalThis as unknown as { __DEV__: boolean };
const development = build.__DEV__;

afterEach(() => {
  build.__DEV__ = development;
});

/** The web file's pack, as a build with this __DEV__ loads it. */
function starter(dev: boolean) {
  build.__DEV__ = dev;
  let pack: typeof import('../starter').STARTER;
  jest.isolateModules(() => {
    pack = jest.requireActual<typeof import('../starter')>('../starter.ts').STARTER;
  });
  return pack;
}

test('a published web build has no starter pack', () => {
  expect(starter(false)).toBeUndefined();
});

test('a development build on the web has the pack, with lessons', () => {
  expect(Object.keys(starter(true)?.files ?? {}).length).toBeGreaterThan(0);
});

// An import would put the pack in the published files even if STARTER did not use it.
test('the pack is reached only through a require in development builds', () => {
  const names: ts.StringLiteralLike[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node) && node.text.endsWith('pack.json')) names.push(node);
    ts.forEachChild(node, visit);
  };
  visit(parseSource(`${__dirname}/../starter.ts`));
  expect(names.map(requiredInDevelopment)).toEqual([true]);
});
