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
    phase: 'TASK_03_BATCH_02_COMPLETE',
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
  const psFile = path.join(ZIPS_DIR, '_zip_task03_tmp.ps1');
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

const srcZip = stageAndZipPosix(
  'jiedianku2027-TASK03-source.zip',
  '节点库2027 TASK 03 第二批完成版完整源码包（JDK-001..100 共 100 篇 / 1000 篇内 FAQ / 1216 全站唯一 FAQ，全正斜杠路径）',
  '# jiedianku2027-TASK03-source.zip\n\n项目：节点库2027 (`https://jiedianku2027.top/`)\n阶段：TASK 03 第二批完成（JDK-001..JDK-100，100/200 篇；其余 100 篇尚未启动）\n路径分隔符：全部统一为 POSIX 正斜杠 `/`。',
  srcEntries
);

const qaZip = stageAndZipPosix(
  'jiedianku2027-TASK03-qa-evidence.zip',
  '节点库2027 TASK 03 QA 证据包（含 100 篇 / 1216 FAQ 校验、142 页 step=1 原创性、浏览器 QA 与独立构建日志，全正斜杠路径）',
  '# jiedianku2027-TASK03-qa-evidence.zip\n\n包含：100 篇与 1,216 条唯一 FAQ 校验、142 页 step=1 穷举原创性、SSOT/定价/SEO/Sitemap/浏览器 QA 及独立干净目录重新构建日志。',
  qaEntries
);

const summary = {
  generatedAt: new Date().toISOString(),
  zips: [srcZip, qaZip],
};
fs.writeFileSync(path.join(ZIPS_DIR, 'zip-delivery-receipt-task03.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
