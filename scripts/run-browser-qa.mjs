import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIST = path.resolve('dist');
const HIST_ROOT = 'd:\\公司赞助';
const OUT_DIR = path.resolve('qa-output');
const SHOT_DIR = path.join(OUT_DIR, 'screenshots');
const HIST_SHOT_DIR = path.join(OUT_DIR, 'historical-screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });
fs.mkdirSync(HIST_SHOT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.pf_fragment': 'application/octet-stream',
  '.pf_index': 'application/octet-stream',
  '.pf_meta': 'application/octet-stream',
  '.pagefind': 'application/octet-stream',
};

// Parse CSP & security headers directly from public/_headers
function parseSecurityHeaders() {
  const hdrs = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  };
  const hp = path.resolve('public/_headers');
  if (fs.existsSync(hp)) {
    const lines = fs.readFileSync(hp, 'utf8').split(/\r?\n/);
    let inGlobal = false;
    for (const l of lines) {
      if (l.trim() === '/*') { inGlobal = true; continue; }
      if (/^\/\S+/.test(l.trim())) { inGlobal = false; continue; }
      if (inGlobal && l.includes(':')) {
        const idx = l.indexOf(':');
        const k = l.slice(0, idx).trim();
        const v = l.slice(idx + 1).trim();
        if (k && v && k !== 'Cache-Control') hdrs[k] = v;
      }
    }
  }
  return hdrs;
}

function startStaticServer(rootDir, headers = {}) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(rootDir, urlPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      } else if (!fs.existsSync(filePath) && fs.existsSync(filePath + '.html')) {
        filePath += '.html';
      } else if (!fs.existsSync(filePath) && fs.existsSync(path.join(rootDir, '404.html'))) {
        const ext = path.extname(filePath);
        if (!ext) {
          res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', ...headers });
          res.end(fs.readFileSync(path.join(rootDir, '404.html')));
          return;
        }
      }
      if (!fs.existsSync(filePath) || !filePath.startsWith(rootDir)) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', ...headers });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 1;
    this.pending = new Map();
    this.events = [];
    this.openPromise = new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.events) fn(msg);
      }
    });
  }
  async send(method, params = {}) {
    await this.openPromise;
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  onEvent(fn) {
    this.events.push(fn);
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

async function launchChrome() {
  const userDataDir = path.join(OUT_DIR, '.chrome-profile-' + Date.now());
  fs.mkdirSync(userDataDir, { recursive: true });
  const proc = spawn(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  const wsEndpoint = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('Chrome launch timeout')), 20000);
    proc.stderr.on('data', (chunk) => {
      buf += String(chunk);
      const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}): ${buf}`));
    });
  });

  const port = new URL(wsEndpoint).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  const client = new CDPClient(pageTarget.webSocketDebuggerUrl);
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Network.enable');
  await client.send('Log.enable');

  return {
    client,
    async cleanup() {
      client.close();
      try { proc.kill('SIGTERM'); } catch {}
      await new Promise((r) => setTimeout(r, 400));
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    },
  };
}

async function navWait(client, url, timeoutMs = 12000) {
  await client.send('Page.navigate', { url });
  await new Promise((resolve) => {
    const t = setTimeout(resolve, timeoutMs);
    const check = async () => {
      try {
        const res = await client.send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
        if (res.result?.value === 'complete') {
          clearTimeout(t);
          setTimeout(resolve, 250);
          return;
        }
      } catch {}
      setTimeout(check, 150);
    };
    setTimeout(check, 200);
  });
}

async function screenshot(client, outPath, fullPage = false) {
  const res = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage });
  fs.writeFileSync(outPath, Buffer.from(res.data, 'base64'));
}

async function makeSideBySide(client, pairs, title, outPath) {
  // pairs: [{ label, curPngPath, histPngPath }]
  const items = pairs.map((p) => ({
    label: p.label,
    cur: 'data:image/png;base64,' + fs.readFileSync(p.curPngPath).toString('base64'),
    hist: 'data:image/png;base64,' + fs.readFileSync(p.histPngPath).toString('base64'),
  }));
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;padding:18px;background:#eef0ec;font-family:"Microsoft YaHei",sans-serif;color:#16201c;}
    h1{margin:0 0 14px;font-size:20px;}
    .row{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:18px;background:#fff;padding:10px;border:1px solid #cbd2c6;}
    .lbl{grid-column:1/-1;font-size:13px;font-weight:700;color:#1e5b43;border-bottom:1px solid #e2e6de;padding-bottom:4px;margin-bottom:2px;}
    .col img{width:100%;height:auto;display:block;border:1px solid #d5dbd0;}
    .cap{font-size:11px;color:#5a6860;margin-bottom:4px;}
  </style></head><body><h1>${title}</h1>
  ${items.map((it) => `<div class="row"><div class="lbl">${it.label}</div>
    <div class="col"><div class="cap">节点库2027 (Current)</div><img src="${it.cur}"/></div>
    <div class="col"><div class="cap">Historical Blog</div><img src="${it.hist}"/></div>
  </div>`).join('')}</body></html>`;

  const tmpHtml = path.join(OUT_DIR, '_sbs_tmp.html');
  fs.writeFileSync(tmpHtml, html);
  await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await navWait(client, 'file:///' + tmpHtml.replace(/\\/g, '/'));
  await new Promise((r) => setTimeout(r, 400));
  const hRes = await client.send('Runtime.evaluate', { expression: 'document.documentElement.scrollHeight', returnByValue: true });
  const totalH = Math.min(8000, Math.max(900, Number(hRes.result?.value || 2400)));
  await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: totalH, deviceScaleFactor: 1, mobile: false });
  await new Promise((r) => setTimeout(r, 200));
  await screenshot(client, outPath, false);
  try { fs.unlinkSync(tmpHtml); } catch {}
}

const errors = [];
const consoleErrors = [];
const pageErrors = [];
const cspViolations = [];
const failedRequests = [];
const overflowResults = [];
const interactionResults = [];
const h1VisResults = [];

const secHeaders = parseSecurityHeaders();
const { server, url: baseUrl } = await startStaticServer(DIST, secHeaders);
const chrome = await launchChrome();
const { client } = chrome;

client.onEvent((msg) => {
  if (msg.method === 'Runtime.exceptionThrown') {
    pageErrors.push(msg.params.exceptionDetails?.text || 'exception');
  } else if (msg.method === 'Log.entryAdded') {
    const e = msg.params.entry;
    if (e.level === 'error') {
      if (/Content Security Policy|CSP/i.test(e.text)) cspViolations.push(e.text);
      consoleErrors.push(`${e.source}: ${e.text}`);
    }
  } else if (msg.method === 'Network.loadingFailed') {
    if (msg.params.canceled) return;
    failedRequests.push(`${msg.params.errorText} (${msg.params.type})`);
  }
});

try {
  // 1. 8-viewport responsive matrix on key routes
  const routes = ['/', '/rankings/', '/providers/', '/providers/huanqiuti/', '/providers/dalaoyun/', '/pricing/', '/articles/', '/articles/huanqiuti-review-2027/', '/articles/clash-verge-rev-setup-guide/', '/articles/dalaoyun-review-2027/', '/faq/', '/tools/', '/tools/cost-calculator/', '/tools/compare/', '/tools/budget-finder/', '/tools/client-matrix/', '/topics/clients/', '/methodology/', '/contact/'];
  const viewports = [
    { w: 320, h: 640, m: true },
    { w: 375, h: 812, m: true },
    { w: 390, h: 844, m: true },
    { w: 430, h: 932, m: true },
    { w: 768, h: 1024, m: false },
    { w: 1024, h: 768, m: false },
    { w: 1440, h: 900, m: false },
    { w: 1920, h: 1080, m: false },
  ];

  for (const route of routes) {
    await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await navWait(client, baseUrl + route);

    // Check H1 visibility on desktop 1440
    const h1Res = await client.send('Runtime.evaluate', {
      expression: `(() => {
        const h1s = document.querySelectorAll('h1');
        if (h1s.length !== 1) return { ok: false, count: h1s.length };
        const el = h1s[0];
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return { ok: r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0 && el.innerText.trim().length > 0, text: el.innerText.trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) };
      })()`,
      returnByValue: true,
    });
    h1VisResults.push({ route, ...h1Res.result?.value });
    if (!h1Res.result?.value?.ok) errors.push(`H1 visibility fail on ${route}: ${JSON.stringify(h1Res.result?.value)}`);

    for (const vp of viewports) {
      await client.send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.m });
      await new Promise((r) => setTimeout(r, 90));
      const ov = await client.send('Runtime.evaluate', {
        expression: `(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth) }))()`,
        returnByValue: true,
      });
      const data = ov.result?.value || { sw: 0, iw: vp.w, overflow: 999 };
      overflowResults.push({ route, viewport: `${vp.w}x${vp.h}`, ...data });
      if (data.overflow > 0) errors.push(`Overflow ${data.overflow}px on ${route} @ ${vp.w}x${vp.h}`);
    }
  }

  // 2. Capture key current-site screenshots (desktop 1440x900 + mobile 390x844)
  const shotRoutes = [
    ['home', '/'],
    ['rankings', '/rankings/'],
    ['huanqiuti', '/providers/huanqiuti/'],
    ['pricing', '/pricing/'],
    ['articles', '/articles/'],
    ['faq', '/faq/'],
    ['compare', '/tools/compare/'],
  ];
  for (const [name, route] of shotRoutes) {
    await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await navWait(client, baseUrl + route);
    await screenshot(client, path.join(SHOT_DIR, `${name}-desktop-1440.png`), false);

    await client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await new Promise((r) => setTimeout(r, 120));
    await screenshot(client, path.join(SHOT_DIR, `${name}-mobile-390.png`), false);
  }

  // Capture footer desktop + mobile drawer open
  await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await navWait(client, baseUrl + '/');
  await client.send('Runtime.evaluate', { expression: `document.querySelector('footer')?.scrollIntoView();` });
  await new Promise((r) => setTimeout(r, 200));
  await screenshot(client, path.join(SHOT_DIR, 'footer-desktop-1440.png'), false);

  await client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await navWait(client, baseUrl + '/');
  const drawerCheck = await client.send('Runtime.evaluate', {
    expression: `(() => {
      const btn = document.querySelector('[data-drawer-toggle]');
      const dr = document.querySelector('[data-mobile-drawer]');
      btn.click();
      const links = Array.from(dr.querySelectorAll('a')).map(a => a.textContent.trim());
      return { open: !dr.hidden, hasArticles: links.includes('文章目录'), hasFaq: links.includes('常见问答'), links };
    })()`,
    returnByValue: true,
  });
  await new Promise((r) => setTimeout(r, 150));
  await screenshot(client, path.join(SHOT_DIR, 'mobile-nav-open-390.png'), false);
  interactionResults.push({ test: 'mobile_drawer', ok: !!drawerCheck.result?.value?.open && drawerCheck.result?.value?.hasArticles && drawerCheck.result?.value?.hasFaq, detail: drawerCheck.result?.value });
  if (!interactionResults[interactionResults.length - 1].ok) errors.push('Mobile drawer missing mandatory links');

  // 3. Test Pagefind WASM live search under real CSP headers!
  await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await navWait(client, baseUrl + '/search/');
  await new Promise((r) => setTimeout(r, 1000));
  const pfTest = await client.send('Runtime.evaluate', {
    expression: `(async () => {
      const inp = document.querySelector('.pagefind-ui__search-input');
      if (!inp) return { ok: false, reason: 'input not mounted' };
      inp.value = '环球梯';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 1200));
      const results = document.querySelectorAll('.pagefind-ui__result').length;
      return { ok: results > 0, results };
    })()`,
    awaitPromise: true,
    returnByValue: true,
  });
  await screenshot(client, path.join(SHOT_DIR, 'search-wasm-desktop-1440.png'), false);
  interactionResults.push({ test: 'pagefind_wasm_under_csp', ok: !!pfTest.result?.value?.ok, detail: pfTest.result?.value });
  if (!pfTest.result?.value?.ok) errors.push(`Pagefind WASM under CSP failed: ${JSON.stringify(pfTest.result?.value)}`);

  // 4. Test Cost Calculator interaction
  await navWait(client, baseUrl + '/tools/cost-calculator/');
  const calcTest = await client.send('Runtime.evaluate', {
    expression: `(() => {
      const mode = document.getElementById('calc-mode');
      const price = document.getElementById('calc-price');
      const gb = document.getElementById('calc-gb');
      const factor = document.getElementById('calc-factor');
      mode.value = 'annual_monthly_reset'; price.value = '96'; gb.value = '60'; factor.value = '0.8';
      factor.dispatchEvent(new Event('input', { bubbles: true }));
      return { total: document.getElementById('out-total').textContent, monthly: document.getElementById('out-monthly').textContent, gb: document.getElementById('out-gb').textContent };
    })()`,
    returnByValue: true,
  });
  const cVal = calcTest.result?.value;
  interactionResults.push({ test: 'cost_calculator', ok: cVal?.total === '¥76.8' && cVal?.monthly?.includes('¥6.4') && cVal?.gb === '720 GB', detail: cVal });
  if (!interactionResults[interactionResults.length - 1].ok) errors.push(`Calculator mismatch: ${JSON.stringify(cVal)}`);

  // 5. Test FAQ search & category filter
  await navWait(client, baseUrl + '/faq/');
  const faqTest = await client.send('Runtime.evaluate', {
    expression: `(() => {
      const inp = document.getElementById('jdk-faq-search');
      inp.value = '环球梯';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      const shown = Array.from(document.querySelectorAll('[data-faq-item]')).filter(el => !el.hidden).length;
      return { ok: shown >= 10, shown };
    })()`,
    returnByValue: true,
  });
  interactionResults.push({ test: 'faq_search_filter', ok: !!faqTest.result?.value?.ok, detail: faqTest.result?.value });

  // 6. Test Pricing filter
  await navWait(client, baseUrl + '/pricing/');
  const prTest = await client.send('Runtime.evaluate', {
    expression: `(() => {
      const btn = document.querySelector('[data-cycle="onetime"]');
      btn.click();
      const shown = Array.from(document.querySelectorAll('#jdk-pricing-table [data-cycle-group]')).filter(el => !el.hidden).length;
      return { ok: shown === 12, shown };
    })()`,
    returnByValue: true,
  });
  interactionResults.push({ test: 'pricing_onetime_filter', ok: !!prTest.result?.value?.ok, detail: prTest.result?.value });
  if (!interactionResults[interactionResults.length - 1].ok) errors.push(`Pricing onetime filter mismatch: ${JSON.stringify(prTest.result?.value)}`);

  // 7. Capture TOP 10 most similar historical blogs (read-only!) & build side-by-side PNGs
  const vdiffPath = path.join(OUT_DIR, 'visual-diff.json');
  const histCaptured = [];
  if (fs.existsSync(vdiffPath)) {
    const vd = JSON.parse(fs.readFileSync(vdiffPath, 'utf8'));
    const top10 = (vd.top10 || []).slice(0, 10);
    for (const item of top10) {
      const sRoot = item.source === 'dist'
        ? path.join(HIST_ROOT, item.site, 'dist')
        : path.join(HIST_ROOT, item.site, 'local-preview');
      if (!fs.existsSync(sRoot)) continue;
      const hs = await startStaticServer(sRoot, {});
      try {
        await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
        await navWait(client, hs.url + '/', 8000);
        const dp = path.join(HIST_SHOT_DIR, `${item.site}-desktop-1440.png`);
        await screenshot(client, dp, false);

        await client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        await new Promise((r) => setTimeout(r, 120));
        const mp = path.join(HIST_SHOT_DIR, `${item.site}-mobile-390.png`);
        await screenshot(client, mp, false);
        histCaptured.push({ site: item.site, totalPct: item.totalPct, desktop: dp, mobile: mp });
      } catch (e) {
        histCaptured.push({ site: item.site, error: e.message });
      } finally {
        hs.server.close();
      }
    }

    const curHomeDesk = path.join(SHOT_DIR, 'home-desktop-1440.png');
    const valid = histCaptured.filter((h) => h.desktop && fs.existsSync(h.desktop));
    if (valid.slice(0, 5).length > 0) {
      await makeSideBySide(
        client,
        valid.slice(0, 5).map((h, i) => ({ label: `TOP ${i + 1}: ${h.site} (Fingerprint ${h.totalPct}%)`, curPngPath: curHomeDesk, histPngPath: h.desktop })),
        '节点库2027 vs TOP 1–5 Most Similar Historical Blogs (Desktop 1440×900)',
        path.join(OUT_DIR, 'top1-5-side-by-side.png')
      );
    }
    if (valid.slice(5, 10).length > 0) {
      await makeSideBySide(
        client,
        valid.slice(5, 10).map((h, i) => ({ label: `TOP ${i + 6}: ${h.site} (Fingerprint ${h.totalPct}%)`, curPngPath: curHomeDesk, histPngPath: h.desktop })),
        '节点库2027 vs TOP 6–10 Most Similar Historical Blogs (Desktop 1440×900)',
        path.join(OUT_DIR, 'top6-10-side-by-side.png')
      );
    }
  }

  // Record results
  const finalStatus =
    errors.length === 0 &&
    consoleErrors.length === 0 &&
    pageErrors.length === 0 &&
    cspViolations.length === 0 &&
    failedRequests.length === 0
      ? 'PASS'
      : 'FAIL';

  const report = {
    status: finalStatus,
    generatedAt: new Date().toISOString(),
    cspMode: 'Simulated Cloudflare Pages _headers served via local HTTP server',
    routesTested: routes.length,
    viewportsPerRoute: viewports.length,
    totalViewportChecks: overflowResults.length,
    overflowFailCount: overflowResults.filter((o) => o.overflow > 0).length,
    consoleErrors,
    pageErrors,
    cspViolations,
    failedRequests,
    h1VisResults,
    interactionResults,
    currentScreenshots: fs.readdirSync(SHOT_DIR),
    historicalScreenshotsCaptured: histCaptured.length,
    historicalScreenshots: histCaptured,
    errors,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'browser-qa.json'), JSON.stringify(report, null, 2));
  console.log(`BROWSER_QA: status=${finalStatus} checks=${overflowResults.length} overflowFails=${report.overflowFailCount} consoleErr=${consoleErrors.length} pageErr=${pageErrors.length} cspErr=${cspViolations.length} reqErr=${failedRequests.length} histShots=${histCaptured.length}`);
  if (finalStatus !== 'PASS') {
    console.error('ERRORS:', JSON.stringify({ errors, consoleErrors, pageErrors, cspViolations, failedRequests }, null, 2));
    process.exitCode = 1;
  }
} finally {
  await chrome.cleanup();
  server.close();
}
