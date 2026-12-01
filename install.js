/**
 * install.js — 把简牍追加到当前 DSH profile
 *
 * 用法：
 *   node install.js                         # 只有一个 profile 时自动选它
 *   node install.js --profile web           # dsh web
 *   node install.js --profile desktop       # 桌面端
 *   node install.js --dry-run               # 只打印要写入的内容
 *   node install.js --max-chars 20000 --head-chars 12000 --tail-chars 6000
 *
 * 只追加一段 `- insert:`，不改已有条目；写前备份；发现 id: tool-result-trim 已存在就停。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));

function arg(name, def = '') {
  const i = process.argv.indexOf(name);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : def;
}

function has(name) {
  return process.argv.includes(name);
}

function positiveInt(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function fail(message) {
  console.error('失败：' + message);
  process.exit(1);
}

const dshHome = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
const profilesDir = path.join(dshHome, 'profiles');
const wanted = String(arg('--profile', '')).trim();
const maxChars = positiveInt(arg('--max-chars', '20000'), 20000);
const headChars = positiveInt(arg('--head-chars', '12000'), 12000);
const tailChars = positiveInt(arg('--tail-chars', '6000'), 6000);
const pluginPath = path.resolve(arg('--plugin', path.join(__dirname, 'index.js')));
const dryRun = has('--dry-run');

if (headChars + tailChars > maxChars) {
  fail('headChars + tailChars 不能大于 maxChars');
}
if (!fs.existsSync(pluginPath)) fail('插件文件不存在：' + pluginPath);
if (!fs.existsSync(profilesDir)) fail('找不到 DSH profiles 目录：' + profilesDir + '（可用 DSH_HOME 指定）');

const profiles = fs.readdirSync(profilesDir)
  .filter((name) => {
    try { return fs.statSync(path.join(profilesDir, name)).isDirectory(); } catch { return false; }
  })
  .filter((name) => fs.existsSync(path.join(profilesDir, name, 'cordis.patch.yml')));

if (!profiles.length) fail('没有任何带 cordis.patch.yml 的 profile：' + profilesDir);

let profile = wanted;
if (!profile) {
  if (profiles.length === 1) profile = profiles[0];
  else fail('有多个 profile，请用 --profile 指定：' + profiles.join(' / '));
}
if (!profiles.includes(profile)) {
  fail('profile 不存在或没有 cordis.patch.yml：' + profile + '（现有：' + profiles.join(' / ') + '）');
}

const patchFile = path.join(profilesDir, profile, 'cordis.patch.yml');
const current = fs.readFileSync(patchFile, 'utf8');
if (/(^|\n)\s*-\s*id:\s*tool-result-trim\b/.test(current)) {
  console.log('已安装：' + patchFile + ' 里已经有 id: tool-result-trim，不重复追加。');
  console.log('要改预算，请手动改那一段，或先备份后删掉整段再运行本脚本。');
  process.exit(0);
}

const yamlPath = pluginPath.replace(/\\/g, '/').replace(/'/g, "''");
const block = [
  '- insert:',
  '    - id: tool-result-trim',
  "      name: '" + yamlPath + "'",
  '      config:',
  '        enabled: true',
  '        maxChars: ' + maxChars,
  '        headChars: ' + headChars,
  '        tailChars: ' + tailChars,
].join('\n');
const next = current.replace(/\s+$/, '') + '\n\n# ── 简牍：工具结果只交有界结果给模型 ──\n' + block + '\n';

if (dryRun) {
  console.log('profile：' + profile);
  console.log('patch：' + patchFile);
  console.log('plugin：' + pluginPath);
  console.log('预算：max=' + maxChars + ' head=' + headChars + ' tail=' + tailChars);
  console.log('--- 将追加 ---');
  console.log(block);
  process.exit(0);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backup = patchFile + '.bak-jiandu-' + stamp;
fs.writeFileSync(backup, current, 'utf8');
fs.writeFileSync(patchFile, next, 'utf8');

console.log('已安装：' + patchFile);
console.log('备份：' + backup);
console.log('插件：' + pluginPath);
console.log('预算：max=' + maxChars + ' head=' + headChars + ' tail=' + tailChars);
console.log('下一步：重启 DSH。工具结果超过预算时，请求里只会看到头部 + 尾部，原始结果仍在会话日志。');
console.log('版本：v' + packageJson.version);