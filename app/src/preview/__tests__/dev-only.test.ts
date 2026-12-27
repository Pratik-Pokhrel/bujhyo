/**
 * Published builds contain no preview code: outside this folder, the app may reach a preview
 * module only through `__DEV__ ? require('@/preview/…')`, which a published build removes.
 */
import ts from 'typescript';

// The app is type-checked without Node's types, so what the test uses of Node is typed here.
declare const __dirname: string;
const { readdirSync, readFileSync } = jest.requireActual<{
  readdirSync(folder: string, options: { recursive: true }): string[];
  readFileSync(file: string, encoding: 'utf8'): string;
}>('node:fs');
const path = jest.requireActual<{
  sep: string;
  dirname(file: string): string;
  join(...parts: string[]): string;
  relative(from: string, to: string): string;
  resolve(...parts: string[]): string;
}>('node:path');

const src = path.resolve(__dirname, '..', '..');
const preview = path.join(src, 'preview');

/** Every .ts and .tsx file of the app, without the preview folder and the tests. */
const files = readdirSync(src, { recursive: true })
  .map((name) => path.join(src, name))
  .filter(
    (file) =>
      /\.tsx?$/.test(file) &&
      !file.startsWith(preview + path.sep) &&
      !file.split(path.sep).includes('__tests__'),
  );

const isPreview = (from: string, name: string) => {
  if (/^@\/preview(\/|$)/.test(name)) return true;
  if (!name.startsWith('.')) return false;
  const target = path.resolve(path.dirname(from), name);
  return target === preview || target.startsWith(preview + path.sep);
};

/** Whether this module name is only a type, or is required in development builds alone. */
function allowed(name: ts.StringLiteralLike) {
  const use = name.parent;
  // typeof import('…'): types are erased.
  if (ts.isLiteralTypeNode(use) && ts.isImportTypeNode(use.parent)) return true;
  return (
    name.text.startsWith('@/preview/') &&
    ts.isCallExpression(use) &&
    use.expression.getText() === 'require' &&
    ts.isConditionalExpression(use.parent) &&
    use.parent.condition.getText() === '__DEV__' &&
    use.parent.whenTrue === use
  );
}

/** Every place where a file names a preview module. */
function previewUses(file: string) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const uses: { where: string; allowed: boolean }[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node) && isPreview(file, node.text)) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart());
      const where = `${path.relative(src, file).split(path.sep).join('/')}:${line + 1} ${node.text}`;
      uses.push({ where, allowed: allowed(node) });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return uses;
}

test('the app reaches preview code only in development builds', () => {
  const uses = files.flatMap(previewUses);
  // The two routes use preview mode, so finding nothing would mean the search is broken.
  expect(uses.filter((use) => use.allowed).length).toBeGreaterThan(0);
  expect(uses.filter((use) => !use.allowed).map((use) => use.where)).toEqual([]);
});
