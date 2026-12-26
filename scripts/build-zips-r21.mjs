import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

const ZIPS_DIR = path.resolve('zips');
fs.mkdirSync(ZIPS_DIR, { recursive: true });

function sha256File(fp) {
  return crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex').toUpperCase();
}

function collectFiles(rootDir, excludeDirs = new Set(), excludeFiles = new Set()) {
  const out = [];
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const fp = path.join(d, ent.name);
      const rel = path.relative(rootDir, fp).replace(/\\/g, '/');
      if (ent.isDirectory()) {
        if (excludeDirs.has(ent.name)) continue;
        walk(fp);
      } else {
        if (excludeFiles.has(ent.name)) continue;
        if (ent.name.startsWith('.env') && ent.name !== '.env.example') continue;
        if (ent.name.endsWith('.zip')) continue;
        out.push({ abs: fp, rel, size: fs.statSync(fp).size, sha256: sha256File(fp) });
      }
    }
  };
  walk(rootDir);
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

const root = path.resolve('.');
const qaEntries = collectFiles(
  path.join(root, 'qa-output'),
  new Set(['screenshots', 'historical-screenshots']),
  new Set(['top1-5-side-by-side.png', 'top6-10-side-by-side.png', '_sbs_tmp.html'])
);

// Include reference copy of R2.1 check-originality.mjs
const checkerFp = path.join(root, 'scripts', 'check-originality.mjs');
qaEntries.push({
  abs: checkerFp,
  rel: 'scripts-ref/check-originality-r21.mjs',
  size: fs.statSync(checkerFp).size,
  sha256: sha256File(checkerFp),
});
qaEntries.sort((a, b) => a.rel.localeCompare(b.rel));

const zipName = 'jiedianku2027-TASK01-R2.1-qa-evidence.zip';
const stageDir = path.join(ZIPS_DIR, '_stage_r21_qa');
if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });

for (const e of qaEntries) {
  const dest = path.join(stageDir, e.rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(e.abs, dest);
}

const readmeText = [
  '# jiedianku2027-TASK01-R2.1-qa-evidence.zip',
  '',
  '项目：节点库2027 (`https://jiedianku2027.top/`)',
  '阶段：TASK 01-R2.1（最终检测器完整性核验）',
  '',
  '包含内容：',
  '- `c40-exhaustive-report.json / .md`：逐字符步进 1 的 40 字符穷举检测完整源页面级报告（42 页 × 52 站 2,317 页，102,517 个窗口）。',
  '- `c40-bruteforce-crosscheck.log`：独立无预筛暴力交叉核对日志（10 个联集候选窗口全部 0 单一来源精确命中）。',
  '- `whitelist-diff-r1-r2.json / .md`：TASK01 / R1 / R2 `MINIMAL_FACT_TERMS` 与 `brands.json` 逐项差异与 SHA-256 证明。',
  '- `check-originality-r2-to-r21.diff`：R2 → R2.1 `scripts/check-originality.mjs` 完整 unified diff。',
  '- `originality-r21-run.log`：R2.1 原创性完整运行日志。',
  '- `originality-baseline.json / .md` 及全套既有 SSOT/定价/QA/视觉/浏览器证据。',
  '- `scripts-ref/check-originality-r21.mjs`：R2.1 检测脚本参考副本（SHA-256 见 MANIFEST.json）。',
  '',
  '未修改任何已通过页面内容、SSOT、套餐、排名、视觉系统或导航。未初始化 Git，未部署公网，未删除任何历史 ZIP。',
].join('\n');

fs.writeFileSync(path.join(stageDir, 'README.md'), readmeText + '\n');
const manifestData = {
  project: '节点库2027',
  domain: 'jiedianku2027.top',
  phase: 'TASK_01_R2_1',
  package: zipName,
  label: '节点库2027 TASK 01-R2.1 最终检测器完整性核验 QA 证据包（保留全部既有 9 份 ZIP 未删改）',
  generatedAt: new Date().toISOString(),
  fileCount: qaEntries.length,
  totalUncompressedBytes: qaEntries.reduce((a, b) => a + b.size, 0),
  files: qaEntries.map((e) => ({ path: e.rel, size: e.size, sha256: e.sha256 })),
};
fs.writeFileSync(path.join(stageDir, 'MANIFEST.json'), JSON.stringify(manifestData, null, 2) + '\n');
fs.writeFileSync(path.join(stageDir, 'SHA256SUMS.txt'), qaEntries.map((e) => `${e.sha256}  ${e.rel}`).join('\n') + '\n');

const zipPath = path.join(ZIPS_DIR, zipName);
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

const psCmd = `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${stageDir.replace(/'/g, "''")}', '${zipPath.replace(/'/g, "''")}', [System.IO.Compression.CompressionLevel]::Optimal, $false)`;
execSync(`powershell -NoProfile -Command "${psCmd}"`, { stdio: 'inherit' });

const verifyPs = `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z = [System.IO.Compression.ZipFile]::OpenRead('${zipPath.replace(/'/g, "''")}'); $cnt = $z.Entries.Count; $tot = 0; foreach ($e in $z.Entries) { $s = $e.Open(); $buf = New-Object byte[] 4096; while (($n = $s.Read($buf, 0, $buf.Length)) -gt 0) { $tot += $n }; $s.Close() }; $z.Dispose(); Write-Output "ZIP_OK entries=$cnt bytes=$tot"`;
const verifyOut = execSync(`powershell -NoProfile -Command "${verifyPs}"`, { encoding: 'utf8' }).trim();
const zipSize = fs.statSync(zipPath).size;
const zipSha = sha256File(zipPath);

fs.rmSync(stageDir, { recursive: true, force: true });

const receipt = {
  generatedAt: new Date().toISOString(),
  zipName,
  zipPath,
  zipSize,
  zipSha,
  verifyOut,
  manifestFileCount: qaEntries.length + 3,
  uncompressedBytes: manifestData.totalUncompressedBytes,
};
fs.writeFileSync(path.join(ZIPS_DIR, 'zip-delivery-receipt-r21.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify(receipt, null, 2));
