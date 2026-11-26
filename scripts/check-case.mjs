// Fails when two tracked code modules differ only by letter case (ignoring the extension).
// Windows and default macOS file systems ignore case, so './Foo' may load 'foo.ts'.
/* global console, process */
import { execSync } from 'node:child_process';

const files = execSync('git ls-files', { encoding: 'utf8' })
  .split('\n')
  .filter((file) => /\.(m?[jt]sx?)$/.test(file));
const seen = new Map();
const clashes = [];
for (const file of files) {
  const stem = file.replace(/\.[^./]+$/, '');
  const key = stem.toLowerCase();
  const other = seen.get(key);
  if (other !== undefined && other !== stem) clashes.push(`${other} <-> ${stem}`);
  else seen.set(key, stem);
}
if (clashes.length > 0) {
  console.error(`Files differ only by letter case:\n${clashes.join('\n')}`);
  process.exit(1);
}
