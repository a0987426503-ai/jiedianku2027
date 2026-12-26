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

function stageAndZipPosix(zipName, label, readmeText, entries) {
  const stageDir = path.join(ZIPS_DIR, `_stage_${zipName.replace(/\.zip$/, '')}`);
  if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(stageDir, { recursive: true });

  for (const e of entries) {
    const relPosix = e.rel.replace(/\\/g, '/');
    const dest = path.join(stageDir, relPosix);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(e.abs, dest);
  }
  fs.writeFileSync(path.join(stageDir, 'README.md'), readmeText + '\n');
  const manifestData = {
    project: '节点库2027',
    domain: 'jiedianku2027.top',
    phase: 'TASK_05_FINAL_200_COMPLETE',
    package: zipName,
    label,
    pathSeparator: 'POSIX (/)',
    generatedAt: new Date().toISOString(),
    fileCount: entries.length,
    totalUncompressedBytes: entries.reduce((a, b) => a + b.size, 0),
    files: entries.map((e) => ({ path: e.rel.replace(/\\/g, '/'), size: e.size, sha256: e.sha256 })),
  };
  fs.writeFileSync(path.join(stageDir, 'MANIFEST.json'), JSON.stringify(manifestData, null, 2) + '\n');
  fs.writeFileSync(
    path.join(stageDir, 'SHA256SUMS.txt'),
    entries.map((e) => `${e.sha256}  ${e.rel.replace(/\\/g, '/')}`).join('\n') + '\n'
  );

  const zipPath = path.join(ZIPS_DIR, zipName);
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

  const psScript = `
Add-Type -AssemblyName System.IO.Compression;
Add-Type -AssemblyName System.IO.Compression.FileSystem;
$stage = '${stageDir.replace(/'/g, "''")}';
$zipPath = '${zipPath.replace(/'/g, "''")}';
$fs = [System.IO.File]::Open($zipPath, [System.IO.FileMode]::Create);
$zip = New-Object System.IO.Compression.ZipArchive($fs, [System.IO.Compression.ZipArchiveMode]::Create, $false);
try {
  $files = Get-ChildItem -Path $stage -File -Recurse | Sort-Object FullName;
  foreach ($f in $files) {
    $rel = $f.FullName.Substring($stage.Length + 1).Replace('\\', '/');
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null;
  }
} finally {
  $zip.Dispose();
  $fs.Dispose();
}
$zr = [System.IO.Compression.ZipFile]::OpenRead($zipPath);
$cnt = $zr.Entries.Count;
$badSlash = 0;
$tot = 0;
foreach ($e in $zr.Entries) {
  if ($e.FullName.Contains('\\')) { $badSlash++ };
  $s = $e.Open();
  $buf = New-Object byte[] 4096;
  while (($n = $s.Read($buf, 0, $buf.Length)) -gt 0) { $tot += $n };
  $s.Close();
}
$zr.Dispose();
Write-Output "ZIP_OK entries=$cnt bytes=$tot backslashEntries=$badSlash";
`;
  const psFile = path.join(ZIPS_DIR, '_zip_task05_tmp.ps1');
  fs.writeFileSync(psFile, '\uFEFF' + psScript, 'utf8');
  let verifyOut = '';
  try {
    verifyOut = execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${psFile}"`, { encoding: 'utf8' }).trim();
  } finally {
    if (fs.existsSync(psFile)) fs.unlinkSync(psFile);
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
  const zipSize = fs.statSync(zipPath).size;
  const zipSha = sha256File(zipPath);
  return {
    zipName,
    zipPath,
    label,
    zipSize,
    zipSha,
    verifyOut,
    manifestFileCount: entries.length + 3,
    uncompressedBytes: manifestData.totalUncompressedBytes,
  };
}

const root = path.resolve('.');
const srcEntries = collectFiles(root, new Set(['node_modules', 'dist', '.astro', 'qa-output', 'zips', '.git']), new Set());
const qaEntries = collectFiles(
  path.join(root, 'qa-output'),
  new Set(['screenshots', 'historical-screenshots']),
  new Set(['top1-5-side-by-side.png', 'top6-10-side-by-side.png', '_sbs_tmp.html'])
);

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

const srcZip = stageAndZipPosix(
  'jiedianku2027-TASK05-FINAL-source.zip',
  '节点库2027 最终完整源码包（JDK-001..200 共 200 篇 / 2,000 篇内 FAQ / 2,216 全站唯一 FAQ，全正斜杠路径）',
  '# jiedianku2027-TASK05-FINAL-source.zip\n\n项目：节点库2027 (`https://jiedianku2027.top/`)\n阶段：TASK 05 全站 200/200 篇完成（待 ChatGPT 终审；ZIP 清理暂未执行）\n路径分隔符：全部统一为 POSIX 正斜杠 `/`。',
  srcEntries
);

const qaZip = stageAndZipPosix(
  'jiedianku2027-TASK05-FINAL-qa-evidence.zip',
  '节点库2027 最终 QA 证据包（含 200 篇 / 2,216 FAQ 校验、242 页 step=1 原创性、浏览器 QA 与独立构建日志，全正斜杠路径）',
  '# jiedianku2027-TASK05-FINAL-qa-evidence.zip\n\n包含：200 篇与 2,216 条唯一 FAQ 校验、242 页 step=1 穷举原创性、SSOT/定价/SEO/Sitemap/浏览器 QA 及独立干净目录重新构建日志。',
  qaEntries
);

const visZip = stageAndZipPosix(
  'jiedianku2027-TASK05-FINAL-visual-evidence.zip',
  '节点库2027 最终视觉截图与设计证据包（全正斜杠路径）',
  '# jiedianku2027-TASK05-FINAL-visual-evidence.zip\n\n包含：全站 200 篇终版 Chrome 采集的本站双端截图、TOP 10 历史博客双端截图、并排对比图及视觉指纹报告。',
  visEntries
);

const summary = {
  generatedAt: new Date().toISOString(),
  zips: [srcZip, qaZip, visZip],
};
fs.writeFileSync(path.join(ZIPS_DIR, 'zip-delivery-receipt-task05-final.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
