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
    phase: 'TASK_01_R2_1_FINAL',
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
  if (fs.existsSync(zipPath)) throw new Error(`Refusing to overwrite existing ZIP: ${zipPath}`);

  // Build ZIP with explicit POSIX forward-slash entry names (no backslashes!)
  const psScript = `
Add-Type -AssemblyName System.IO.Compression;
Add-Type -AssemblyName System.IO.Compression.FileSystem;
$stage = '${stageDir.replace(/'/g, "''")}';
$zipPath = '${zipPath.replace(/'/g, "''")}';
$fs = [System.IO.File]::Open($zipPath, [System.IO.FileMode]::CreateNew);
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
  const psFile = path.join(ZIPS_DIR, '_zip_posix_tmp.ps1');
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

// Verify check-originality.mjs is the step=1 exhaustive version before archiving
const checkerSrc = fs.readFileSync(path.join(root, 'scripts', 'check-originality.mjs'), 'utf8');
if (!checkerSrc.includes('exhaustive_step_1_all_sources') || !checkerSrc.includes('for (let i = 0; i <= strict.length - 40; i++)')) {
  throw new Error('scripts/check-originality.mjs is NOT the step=1 exhaustive version!');
}

const srcEntries = collectFiles(root, new Set(['node_modules', 'dist', '.astro', 'qa-output', 'zips', '.git']), new Set());
const qaEntries = collectFiles(
  path.join(root, 'qa-output'),
  new Set(['screenshots', 'historical-screenshots']),
  new Set(['top1-5-side-by-side.png', 'top6-10-side-by-side.png', '_sbs_tmp.html'])
);
const checkerFp = path.join(root, 'scripts', 'check-originality.mjs');
qaEntries.push({
  abs: checkerFp,
  rel: 'scripts-ref/check-originality-r21.mjs',
  size: fs.statSync(checkerFp).size,
  sha256: sha256File(checkerFp),
});
qaEntries.sort((a, b) => a.rel.localeCompare(b.rel));

const srcZip = stageAndZipPosix(
  'jiedianku2027-TASK01-R2.1-source.zip',
  '节点库2027 TASK 01-R2.1 最终完整源码包（含 step=1 穷举原创性脚本，全正斜杠路径）',
  '# jiedianku2027-TASK01-R2.1-source.zip\n\n项目：节点库2027 (`https://jiedianku2027.top/`)\n阶段：TASK 01-R2.1 最终源码归档（试生产启动前冻结基线）\n确认：`scripts/check-originality.mjs` 为 step=1 穷举式单一来源 40 字符检测版本。\n路径分隔符：全部统一为 POSIX 正斜杠 `/`。',
  srcEntries
);

const qaZip = stageAndZipPosix(
  'jiedianku2027-TASK01-R2.1-qa-evidence-posix.zip',
  '节点库2027 TASK 01-R2.1 QA 证据包（正斜杠路径修正版，保留原 R2.1 QA ZIP 未删改）',
  '# jiedianku2027-TASK01-R2.1-qa-evidence-posix.zip\n\n修正了 ZIP 条目内路径分隔符为统一 POSIX 正斜杠 `/`，并保留原 `jiedianku2027-TASK01-R2.1-qa-evidence.zip` 未删改。',
  qaEntries
);

const summary = {
  generatedAt: new Date().toISOString(),
  checkerSha256: sha256File(checkerFp),
  zips: [srcZip, qaZip],
};
fs.writeFileSync(path.join(ZIPS_DIR, 'zip-delivery-receipt-r21-final.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
