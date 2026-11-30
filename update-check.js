#!/usr/bin/env node
/**
 * 检查 GitHub 仓库里的简牍版本。
 *
 * 只读，不改本地文件，不自动更新。
 * 用法：
 *   node update-check.js
 *   node update-check.js --json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OWNER = 'a839124348';
const REPO = 'dsh-jiandu';
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;

function parseVersion(value) {
  return String(value || '0')
    .trim()
    .replace(/^v/i, '')
    .split(/[.+-]/)
    .map((part) => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) ? n : 0;
    });
}

/** 比较两个版本号：a<b 返回 -1，a=b 返回 0，a>b 返回 1。 */
export function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i++) {
    const x = left[i] || 0;
    const y = right[i] || 0;
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
}

function localVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
  return String(pkg.version || '0.0.0');
}

export async function checkForUpdate() {
  const current = localVersion();
  const res = await fetch(`${API}/contents/package.json`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'dsh-jiandu-update-check',
    },
  });
  if (!res.ok) {
    throw new Error(`GitHub API HTTP ${res.status}`);
  }
  const data = await res.json();
  if (!data || !data.content) throw new Error('远端 package.json 内容为空');
  const remote = JSON.parse(Buffer.from(data.content, 'base64').toString('utf8'));
  const latest = String(remote.version || '0.0.0');
  const cmp = compareVersions(current, latest);
  return {
    current,
    latest,
    updateAvailable: cmp < 0,
    localAhead: cmp > 0,
    url: `https://github.com/${OWNER}/${REPO}`,
  };
}

async function main() {
  const json = process.argv.includes('--json');
  try {
    const result = await checkForUpdate();
    if (json) {
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
      return;
    }
    console.log('简牍');
    console.log('本地版本：' + result.current);
    console.log('远端版本：' + result.latest);
    if (result.updateAvailable) {
      console.log('状态：有更新');
      console.log('更新：在插件目录执行 git pull --ff-only，或重新下载仓库；然后重启 DSH。');
    } else if (result.localAhead) {
      console.log('状态：本地版本领先远端（开发版）');
    } else {
      console.log('状态：已是最新');
    }
    console.log('仓库：' + result.url);
  } catch (error) {
    if (json) {
      process.stdout.write(JSON.stringify({ ok: false, error: String(error.message || error) }, null, 2) + '\n');
    } else {
      console.error('检查失败：' + (error.message || error));
      console.error('可以手动打开：' + `https://github.com/${OWNER}/${REPO}`);
    }
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();