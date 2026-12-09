#!/usr/bin/env node
// 规格版本对比：只报变化，不改文件。用于「确认动作」与「改版」留痕。
// 用法: node spec/tools/diff-spec.mjs <旧版.json> <新版.json>
import { readFileSync } from 'node:fs';

const [oldPath, newPath] = process.argv.slice(2);
if (!oldPath || !newPath) {
  console.error('用法: node spec/tools/diff-spec.mjs <旧版.json> <新版.json>');
  process.exit(2);
}
const before = JSON.parse(readFileSync(oldPath, 'utf8'));
const after = JSON.parse(readFileSync(newPath, 'utf8'));

function walk(a, b, path, out) {
  const type = value => Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  if (type(a) !== type(b)) {
    out.push({path, before: a, after: b});
    return out;
  }
  if (Array.isArray(a)) {
    const length = Math.max(a.length, b.length);
    for (let index = 0; index < length; index++) {
      if (index >= a.length) out.push({path: path + '[' + index + ']', before: '(缺)', after: b[index]});
      else if (index >= b.length) out.push({path: path + '[' + index + ']', before: a[index], after: '(删)'});
      else walk(a[index], b[index], path + '[' + index + ']', out);
    }
    return out;
  }
  if (a && typeof a === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) {
      if (key === 'digest') continue;
      const next = path ? path + '.' + key : key;
      if (!(key in a)) out.push({path: next, before: '(缺)', after: b[key]});
      else if (!(key in b)) out.push({path: next, before: a[key], after: '(删)'});
      else walk(a[key], b[key], next, out);
    }
    return out;
  }
  if (a !== b) out.push({path, before: a, after: b});
  return out;
}

const changes = walk(before, after, '', []);
const show = value => {
  if (value === undefined) return '(无)';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 90 ? text.slice(0, 89) + '…' : text;
};

console.log('# 规格版本对比');
console.log('');
console.log('- 旧版：' + oldPath + '（' + (before.meta?.version ?? '?') + '，' + (before.meta?.status ?? '?') + '）');
console.log('- 新版：' + newPath + '（' + (after.meta?.version ?? '?') + '，' + (after.meta?.status ?? '?') + '）');
console.log('- 变化处：' + changes.length);
console.log('- 摘要：' + (before.meta?.digest || '无') + ' → ' + (after.meta?.digest || '无'));
console.log('');
if (!changes.length) {
  console.log('两版内容相同（除摘要）。');
  process.exit(0);
}
console.log('| 位置 | 旧 | 新 |');
console.log('| --- | --- | --- |');
for (const change of changes) {
  console.log('| `' + change.path + '` | ' + show(change.before).replace(/\|/g, '\\|') + ' | ' +
    show(change.after).replace(/\|/g, '\\|') + ' |');
}
