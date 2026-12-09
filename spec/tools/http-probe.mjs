#!/usr/bin/env node
// 旧版服务实测：把「能不能跑起来、卡在哪」变成可重复的原始响应记录。
// 用法: 先启动旧版服务（node server.mjs），再执行 node spec/tools/http-probe.mjs
// 输出: spec/experiments/evidence/http-probe.json
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const BASE = 'http://127.0.0.1:8765';
const outDir = 'spec/experiments/evidence';
mkdirSync(outDir, {recursive: true});

const brief = readFileSync('spec/cases/travel/spec.brief.md', 'utf8');
const probes = [];

async function probe(name, method, path, body) {
  const options = {method, headers: {}};
  if (body !== undefined) {
    options.body = body;
    options.headers['Content-Type'] = 'application/json';
  }
  let status = 0;
  let text = '';
  try {
    const response = await fetch(BASE + path, options);
    status = response.status;
    text = (await response.text()).slice(0, 400);
  } catch (error) {
    status = -1;
    text = '连接失败：' + error.message;
  }
  probes.push({name, method, path, requestBytes: body ? Buffer.byteLength(body) : 0, status, body: text});
  console.log('  ' + (status > 0 ? status : 'ERR') + ' ' + method + ' ' + path + '  ' + text.slice(0, 90));
}

console.log('# 旧版服务实测');
await probe('静态页面', 'GET', '/');
await probe('状态接口（无密钥）', 'GET', '/api/status');
await probe('规格正文（已确认 v1.0，' + Buffer.byteLength(brief) + ' 字节）', 'POST', '/api/decompose',
  JSON.stringify({spec: brief}));
await probe('超过 4000 字的规格正文', 'POST', '/api/decompose', JSON.stringify({spec: 'A'.repeat(4200)}));
await probe('少于 15 字的规格正文', 'POST', '/api/decompose', JSON.stringify({spec: '太短'}));

const commit = (() => {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {encoding: 'utf8'}).trim();
  } catch {
    return 'unknown';
  }
})();

const record = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  commit,
  base: BASE,
  note: '无 DEEPSEEK_API_KEY 时工作台的在线生成不可用；本文件只记录实测原始响应，不含密钥。',
  probes,
};
writeFileSync(join(outDir, 'http-probe.json'), JSON.stringify(record, null, 2) + '\n', 'utf8');
console.log('');
console.log('产物：' + join(outDir, 'http-probe.json'));
