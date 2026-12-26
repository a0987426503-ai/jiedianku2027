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

function stageAndZip(zipName, label, readmeText, entries) {
  const stageDir = path.join(ZIPS_DIR, `_stage_${zipName.replace(/\.zip$/, '')}`);
  if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(stageDir, { recursive: true });

  for (const e of entries) {
    const dest = path.join(stageDir, e.rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(e.abs, dest);
  }
  fs.writeFileSync(path.join(stageDir, 'README.md'), readmeText + '\n');
  const manifestData = {
    project: '节点库2027',
    domain: 'jiedianku2027.top',
    phase: 'TASK_01_R2',
    package: zipName,
    label,
    generatedAt: new Date().toISOString(),
    fileCount: entries.length,
    totalUncompressedBytes: entries.reduce((a, b) => a + b.size, 0),
    files: entries.map((e) => ({ path: e.rel, size: e.size, sha256: e.sha256 })),
  };
  fs.writeFileSync(path.join(stageDir, 'MANIFEST.json'), JSON.stringify(manifestData, null, 2) + '\n');
  fs.writeFileSync(path.join(stageDir, 'SHA256SUMS.txt'), entries.map((e) => `${e.sha256}  ${e.rel}`).join('\n') + '\n');

  const zipPath = path.join(ZIPS_DIR, zipName);
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

  const psCmd = `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${stageDir.replace(/'/g, "''")}', '${zipPath.replace(/'/g, "''")}', [System.IO.Compression.CompressionLevel]::Optimal, $false)`;
  execSync(`powershell -NoProfile -Command "${psCmd}"`, { stdio: 'inherit' });

  const verifyPs = `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z = [System.IO.Compression.ZipFile]::OpenRead('${zipPath.replace(/'/g, "''")}'); $cnt = $z.Entries.Count; $tot = 0; foreach ($e in $z.Entries) { $s = $e.Open(); $buf = New-Object byte[] 4096; while (($n = $s.Read($buf, 0, $buf.Length)) -gt 0) { $tot += $n }; $s.Close() }; $z.Dispose(); Write-Output "ZIP_OK entries=$cnt bytes=$tot"`;
  const verifyOut = execSync(`powershell -NoProfile -Command "${verifyPs}"`, { encoding: 'utf8' }).trim();
  const zipSize = fs.statSync(zipPath).size;
  const zipSha = sha256File(zipPath);

  fs.rmSync(stageDir, { recursive: true, force: true });
  return { zipName, zipPath, label, zipSize, zipSha, verifyOut, manifestFileCount: entries.length + 3, uncompressedBytes: manifestData.totalUncompressedBytes };
}

const root = path.resolve('.');
const srcEntries = collectFiles(root, new Set(['node_modules', 'dist', '.astro', 'qa-output', 'zips', '.git']), new Set());
const qaEntries = collectFiles(path.join(root, 'qa-output'), new Set(['screenshots', 'historical-screenshots']), new Set(['top1-5-side-by-side.png', 'top6-10-side-by-side.png', '_sbs_tmp.html']));

const visEntries = [];
const addDir = (sub, prefix) => {
  const full = path.join(root, 'qa-output', sub);
  if (!fs.existsSync(full)) return;
  for (const f of collectFiles(full)) visEntries.push({ ...f, rel: `${prefix}/${f.rel}` });
};
addDir('screenshots', 'screenshots');
addDir('historical-screenshots', 'historical-screenshots');
for (const name of ['top1-5-side-by-side.png', 'top6-10-side-by-side.png', 'visual-diff.json', 'visual-diff.md']) {
  const fp = path.join(root, 'qa-output', name);
  if (fs.existsSync(fp)) visEntries.push({ abs: fp, rel: name, size: fs.statSync(fp).size, sha256: sha256File(fp) });
}
const briefFp = path.join(root, 'docs', 'design-brief.md');
if (fs.existsSync(briefFp)) visEntries.push({ abs: briefFp, rel: 'design-brief.md', size: fs.statSync(briefFp).size, sha256: sha256File(briefFp) });

const srcZip = stageAndZip(
  'jiedianku2027-TASK01-R2-source.zip',
  '节点库2027 TASK 01-R2 整改后完整源码包（保留原有 TASK 01 及 R1 ZIP 未删改）',
  '# jiedianku2027-TASK01-R2-source.zip\n\n项目：节点库2027 (`https://jiedianku2027.top/`)\n阶段：TASK 01-R2（页面架构与原创性最终整改及全量复验）\nGit 状态：未初始化 Git。',
  srcEntries
);
const qaZip = stageAndZip(
  'jiedianku2027-TASK01-R2-qa-evidence.zip',
  '节点库2027 TASK 01-R2 QA 与原始证据包（含源页面级 40 字符归因与 R2 独立构建日志）',
  '# jiedianku2027-TASK01-R2-qa-evidence.zip\n\n包含：SSOT/定价/QA/Sitemap/URL-H1 CSV/52站原创性 JSON+MD（含 Raw/Strict/Diag 归因与 40 字符源页面证据）/浏览器 QA JSON/R2 独立构建日志。',
  qaEntries
);
const visZip = stageAndZip(
  'jiedianku2027-TASK01-R2-visual-evidence.zip',
  '节点库2027 TASK 01-R2 视觉截图与设计证据包',
  '# jiedianku2027-TASK01-R2-visual-evidence.zip\n\n包含：R2 重新采集的本站双端关键截图、TOP 10 历史博客双端截图、并排对比图及视觉指纹报告。',
  visEntries
);

const summary = { generatedAt: new Date().toISOString(), zips: [srcZip, qaZip, visZip] };
fs.writeFileSync(path.join(ZIPS_DIR, 'zip-delivery-receipt-r2.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
