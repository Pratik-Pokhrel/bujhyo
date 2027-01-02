/** What the tests that check the app's own source code share. The app does not import it. */
import ts from 'typescript';

// The app is type-checked without Node's types, so what is used of Node is typed here.
const { readFileSync } = jest.requireActual<{
  readFileSync(file: string, encoding: 'utf8'): string;
}>('node:fs');

export const parseSource = (file: string) =>
  ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);

/** Whether this module name is required in development builds alone: `__DEV__ ? require(…)`. */
export function requiredInDevelopment(name: ts.StringLiteralLike) {
  const use = name.parent;
  return (
    ts.isCallExpression(use) &&
    use.expression.getText() === 'require' &&
    ts.isConditionalExpression(use.parent) &&
    use.parent.condition.getText() === '__DEV__' &&
    use.parent.whenTrue === use
  );
}
