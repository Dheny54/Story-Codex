import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const distHtmlPath = path.join(rootDir, 'dist', 'index.html');

if (!fs.existsSync(distHtmlPath)) {
  console.error('dist/index.html not found! Run vite build first.');
  process.exit(1);
}

let distHtml = fs.readFileSync(distHtmlPath, 'utf8');

// 1. Remove any modulepreload fetch polyfill that triggers CORS errors on file://
distHtml = distHtml.replace(
  /\(function\(\)\{const \w+=document\.createElement\("link"\)\.relList;[\s\S]*?fetch\(\w+\.href,\w+\)\}\}\)\(\);?/g,
  ''
);
distHtml = distHtml.replace(/<link rel="modulepreload"[^>]*>/g, '');

// 2. Remove module and crossorigin attributes so it runs as classic script on file://
distHtml = distHtml.replace(/<script\s+type="module"\s+crossorigin>/gi, '<script>');
distHtml = distHtml.replace(/<script\s+type="module">/gi, '<script>');
distHtml = distHtml.replace(/<script\s+crossorigin>/gi, '<script>');

// 3. Ensure no infinite reload / location.replace scripts exist in the standalone HTML
distHtml = distHtml.replace(/<script id="file-protocol-redirect">[\s\S]*?<\/script>/gi, '');
distHtml = distHtml.replace(/if\s*\(window\.location\.protocol\s*===\s*['"]file:['"][\s\S]*?window\.location\.replace[\s\S]*?\}?\s*\}?/g, '');
distHtml = distHtml.replace(/window\.location\.replace\(['"]\.\/story-codex\.html['"]\);?/g, '');

// 4. Save clean standalone HTML to all target locations
const targets = [
  path.join(rootDir, 'dist', 'index.html'),
  path.join(rootDir, 'dist', 'story-codex.html'),
  path.join(rootDir, 'dist', 'story-codex-offline.html'),
  path.join(rootDir, 'story-codex.html'),
  path.join(rootDir, 'public', 'story-codex.html'),
  path.join(rootDir, 'public', 'story-codex-offline.html'),
];

const publicDir = path.join(rootDir, 'public');
if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
}

targets.forEach((targetPath) => {
  fs.writeFileSync(targetPath, distHtml, 'utf8');
});

console.log('Successfully generated clean offline standalone HTML:');
targets.forEach((t) => {
  console.log(' - ' + path.relative(rootDir, t) + ' (' + (distHtml.length / 1024).toFixed(1) + ' KB)');
});

const EXCLUDED_DIRS = new Set(['node_modules', '.git', '.aistudio', 'dist', '.codex-data']);

function isSafeToInclude(relPosixPath, entryName) {
  if (!entryName) return false;
  // Never package real .env files or local credentials; only .env.example is allowed
  if (entryName === '.env' || (entryName.startsWith('.env.') && entryName !== '.env.example')) {
    return false;
  }
  // Never recursively embed zip archives
  if (entryName.toLowerCase().endsWith('.zip')) {
    return false;
  }
  // Skip OS/editor temp artifacts
  if (entryName === '.DS_Store' || entryName === 'Thumbs.db') {
    return false;
  }
  return !relPosixPath.startsWith('node_modules/') && !relPosixPath.startsWith('.git/');
}

function addDirectoryToZip(zip, absDirPath, zipPrefix) {
  if (!fs.existsSync(absDirPath)) return 0;
  let added = 0;
  const entries = fs.readdirSync(absDirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const fullPath = path.join(absDirPath, entry.name);
    const relPosix = zipPrefix ? `${zipPrefix}/${entry.name}` : entry.name;
    if (!isSafeToInclude(relPosix, entry.name)) continue;

    if (entry.isDirectory()) {
      added += addDirectoryToZip(zip, fullPath, relPosix);
    } else if (entry.isFile()) {
      zip.file(relPosix, fs.readFileSync(fullPath));
      added++;
    }
  }
  return added;
}

// 5. Generate and package complete updated ZIP files (standalone HTML + full local server & source files)
async function buildOfflineZip() {
  const zip = new JSZip();

  // 5.1 Standalone single-file HTMLs (ready for 100% offline execution on file://)
  zip.file('story-codex.html', distHtml);
  zip.file('story-codex-offline.html', distHtml);
  zip.file('public/story-codex.html', distHtml);
  zip.file('public/story-codex-offline.html', distHtml);

  // 5.2 Root project, server, launcher, configuration, and documentation files
  const rootFiles = [
    'index.html',
    'iniciar.bat',
    'LEIA-ME_COMO_RODAR_LOCAL.md',
    'README.md',
    '.env.example',
    '.gitignore',
    'metadata.json',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'vite.config.ts',
    'server.ts',
    'firebase-applet-config.json',
  ];

  for (const filename of rootFiles) {
    if (!isSafeToInclude(filename, filename)) continue;
    const fullPath = path.join(rootDir, filename);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      zip.file(filename, fs.readFileSync(fullPath));
    }
  }

  // Fallback launcher only if iniciar.bat was not present on disk
  if (!zip.file('iniciar.bat')) {
    zip.file(
      'iniciar.bat',
      `@echo off\r\ntitle Story Codex\r\nchcp 65001 >nul\r\necho ====================================================\r\necho        Story Codex — Enciclopedia Narrativa\r\necho ====================================================\r\necho.\r\necho Abrindo o Story Codex no seu navegador padrao...\r\necho.\r\nstart "" "story-codex.html"\r\nexit\r\n`
    );
  }

  // 5.3 Full updated source, build scripts, automated tests, and static assets
  const projectDirs = [
    { abs: path.join(rootDir, 'src'), prefix: 'src' },
    { abs: path.join(rootDir, 'scripts'), prefix: 'scripts' },
    { abs: path.join(rootDir, 'tests'), prefix: 'tests' },
    { abs: path.join(rootDir, 'public', 'assets'), prefix: 'public/assets' },
  ];

  for (const dir of projectDirs) {
    addDirectoryToZip(zip, dir.abs, dir.prefix);
  }

  // Safety guard: verify .env was never added
  if (zip.file('.env')) {
    zip.remove('.env');
  }

  const totalEntries = Object.values(zip.files).filter((f) => !f.dir).length;

  const zipBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const zipTargets = [
    path.join(rootDir, 'dist', 'story-codex.zip'),
    path.join(rootDir, 'public', 'story-codex.zip'),
    path.join(rootDir, 'story-codex.zip'),
  ];

  zipTargets.forEach((zipTarget) => {
    fs.writeFileSync(zipTarget, zipBuffer);
    console.log(
      ' - ' +
        path.relative(rootDir, zipTarget) +
        ' (' +
        (zipBuffer.length / 1024).toFixed(1) +
        ' KB, ' +
        totalEntries +
        ' files)'
    );
  });

  console.log('Successfully generated updated Story Codex + NOMEN ZIP packages!');
}

async function buildProductionServerApiBundle() {
  const { build } = await import('esbuild');
  const entry = path.join(rootDir, 'src', 'server', 'geminiNomenService.ts');
  const outfile = path.join(rootDir, 'dist', 'server-api.mjs');
  const shareEntry = path.join(rootDir, 'src', 'server', 'shareApiService.ts');
  const shareOutfile = path.join(rootDir, 'dist', 'share-api.mjs');

  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    packages: 'external',
    sourcemap: false,
    logLevel: 'silent',
  });

  await build({
    entryPoints: [shareEntry],
    outfile: shareOutfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    packages: 'external',
    sourcemap: false,
    logLevel: 'silent',
  });

  console.log('Successfully bundled production server API modules: dist/server-api.mjs & dist/share-api.mjs');
}

await buildOfflineZip();
await buildProductionServerApiBundle();

