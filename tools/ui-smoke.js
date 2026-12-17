'use strict';
/* BluetoothForge UI smoke by A.R.J: renders every view at 1180/760/420 px
   (plus large font) with hostile seeded data, checks horizontal overflow,
   navigation with Back/Close, the confirm-preview flow, scan cancel,
   search, reduced motion, and saves an overview screenshot.
   Run: xvfb-run -a npx electron tools/ui-smoke.js */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0, checks = 0;
function check(name, cond, detail = '') {
  checks++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) failures++;
}

app.whenReady().then(async () => { try { await run(); } catch (e) { console.error('SMOKE ERROR', e); app.exit(2); } });
async function run() {
  const win = new BrowserWindow({
    width: 1180, height: 840, show: true,
    webPreferences: {
      preload: path.join(__dirname, 'ui-stub-preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await sleep(900);
  const js = code => win.webContents.executeJavaScript(code);
  // xvfb window-size race: poll until the renderer really has the width.
  const waitInnerWidth = async w => {
    for (let i = 0; i < 24; i++) {
      await sleep(150);
      if (await js('innerWidth') >= w - 2) return;
    }
  };

  check('overview renders adapter and counts',
    await js(`document.body.innerText.includes('forge-workstation') && document.body.innerText.includes('00:1A:7D:DA:71:13')`));
  check('battery shown only when reported (85% yes, keyboard none)',
    await js(`document.body.innerText.includes('Battery 85%')`));
  // CSP regression: bar width must come from CSSOM (data-bar-pct), since
  // style-src 'self' blocks inline style attributes; computed ratio ~85%.
  const barRatio = await js(`(() => { const el = document.querySelector('[data-bar-pct="85"]');
    return el && el.parentElement.clientWidth ? el.clientWidth / el.parentElement.clientWidth : -1; })()`);
  check('battery bar computed width is 85% under CSP (not full width)',
    barRatio > 0.8 && barRatio < 0.9, `ratio ${barRatio}`);
  check('no script injection from hostile device name',
    await js(`!document.querySelector('main script')`));
  await js(`document.querySelector('[data-view="devices"]').click()`);
  await sleep(200);
  check('hostile name renders as inert text',
    await js(`document.body.innerText.includes('<script>alert(1)</script>') && !document.querySelector('#deviceList script')`));
  check('long device name present', await js(`document.body.innerText.includes('Very Long Name')`));

  const sizes = [[1180, 840], [760, 900], [420, 850], [360, 740]];
  const views = ['overview', 'devices', 'scan', 'guide', 'settings', 'pro'];
  for (const [w, h] of sizes) {
    win.setSize(w, h); await waitInnerWidth(w);
    for (const v of views) {
      await js(`document.querySelector('[data-view="${v}"]')?.click()`);
      await sleep(130);
      const overflow = await js(
        `Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth`);
      check(`no horizontal overflow ${v} @${w}px`, overflow <= 1, `overflow ${overflow}px`);
    }
  }
  win.setSize(420, 850); await waitInnerWidth(420);
  await js(`document.documentElement.style.fontSize = '22px'`);
  for (const v of views) {
    await js(`document.querySelector('[data-view="${v}"]')?.click()`);
    await sleep(130);
    const overflow = await js(
      `Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth`);
    check(`no horizontal overflow ${v} @420px large font`, overflow <= 1, `overflow ${overflow}px`);
  }
  await js(`document.documentElement.style.fontSize = ''`);

  // --- Overflow audit (2026-12-17): 800x600 / 1024x768 / 1280x800, each at
  // default root font and root font-size 22px, every view, hostile stub data.
  // Asserts doc scrollWidth<=clientWidth+1, no visible bbox beyond viewport
  // horizontally (scroll/ellipsis wrappers allowed), text containers not
  // overflowing, and big numbers/gauges inside their cards.
  // Failure screenshots: ~/workspace/desktop-overflow-audit-2026-12-17-shots/<app>/
  {
    const auditJs = `(() => {
      const vw = innerWidth, viol = [];
      const docOver = Math.max(document.documentElement.scrollWidth,
        document.body.scrollWidth) - document.documentElement.clientWidth;
      if (docOver > 1) viol.push('doc-overflow ' + docOver + 'px vw=' + vw);
      const clipped = el => {
        for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
          const o = getComputedStyle(a).overflowX;
          if (o === 'auto' || o === 'scroll' || o === 'hidden') {
            const r = a.getBoundingClientRect();
            if (r.left >= -1 && r.right <= vw + 1) return true;
          }
        } return false;
      };
      const desc = el => {
        const r = el.getBoundingClientRect();
        const id = el.id ? '#' + el.id : '';
        const cls = (typeof el.className === 'string' && el.className)
          ? '.' + el.className.trim().split(/\\s+/).join('.') : '';
        const txt = (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 48);
        return el.tagName.toLowerCase() + id + cls + ' [' +
          Math.round(r.left) + '..' + Math.round(r.right) + 'x' +
          Math.round(r.width) + '] "' + txt + '"';
      };
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('[hidden]')) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 2 || r.height <= 2) continue; // sr-only / collapsed
        if ((r.left < -1 || r.right > vw + 1) && !clipped(el))
          viol.push('bbox-out ' + desc(el));
        const direct = [...el.childNodes].some(
          n => n.nodeType === 3 && n.textContent.trim());
        if (direct && cs.display !== 'inline' &&
            el.scrollWidth > el.clientWidth + 2 &&
            cs.textOverflow !== 'ellipsis' &&
            !['auto', 'scroll', 'hidden'].includes(cs.overflowX) && !clipped(el))
          viol.push('text-overflow sw=' + el.scrollWidth + ' cw=' +
            el.clientWidth + ' ' + desc(el));
        const big = (direct && parseFloat(cs.fontSize) >= 28) ||
          el.matches('svg,canvas,progress,meter,.bar,[class*="gauge"],[class*="meter"]');
        if (big) {
          const card = el.closest('.card,.panel,.tip,[class*="card"]');
          if (card && card !== el) {
            const cr = card.getBoundingClientRect();
            if (r.left < cr.left - 2 || r.right > cr.right + 2)
              viol.push('big-outside-card ' + desc(el) +
                ' card[' + Math.round(cr.left) + '..' + Math.round(cr.right) + ']');
          }
        }
        if (viol.length >= 14) break;
      }
      return viol;
    })()`;
    const appName = path.basename(path.join(__dirname, '..'));
    const shotDir = process.env.OVERFLOW_SHOT_DIR ||
      path.join(__dirname, '..', '..',
        'desktop-overflow-audit-2026-12-17-shots', appName);
    for (const rootFont of ['', '22px']) {
      await js("document.documentElement.style.fontSize = '" + rootFont + "'");
      for (const [w, h] of [[800, 600], [1024, 768], [1280, 800]]) {
        win.setSize(w, h); await waitInnerWidth(w);
        for (const v of views) {
          await js(`document.querySelector('[data-view="${v}"]')?.click()`);
          await sleep(170);
          const viol = await js(auditJs);
          check(`overflow-audit ${v} @${w}x${h}${rootFont ? ' root22px' : ''}`,
            viol.length === 0, viol.join(' | '));
          if (viol.length) {
            try {
              fs.mkdirSync(shotDir, { recursive: true });
              const img = await win.capturePage();
              fs.writeFileSync(path.join(shotDir,
                `${v}-${w}x${h}${rootFont ? '-root22px' : ''}.png`), img.toPNG());
            } catch (e) { console.log('screenshot failed: ' + e.message); }
          }
        }
      }
    }
    await js(`document.documentElement.style.fontSize = ''`);
  }
  win.setSize(1180, 840); await sleep(250);

  // Drawer + Back navigation.
  await js(`document.querySelector('#hamburger').click()`);
  await sleep(150);
  check('hamburger opens drawer', await js(`!document.querySelector('#drawer').hidden`));
  await js(`document.querySelector('#drawerClose').click()`);
  await sleep(120);
  check('drawer Close works', await js(`document.querySelector('#drawer').hidden`));
  await js(`document.querySelector('[data-view="devices"]').click()`);
  await sleep(150);
  await js(`document.querySelector('#backBtn').click()`);
  await sleep(150);
  check('Back returns to a previous view',
    await js(`document.querySelector('#view-devices').hidden`));

  // Search filter.
  await js(`document.querySelector('[data-view="devices"]').click()`);
  await sleep(150);
  await js(`document.querySelector('#deviceSearch').value='keyboard'; document.querySelector('#deviceSearch').dispatchEvent(new Event('input',{bubbles:true}))`);
  await sleep(150);
  check('search filters devices',
    await js(`document.querySelector('#deviceList').innerText.includes('Keyboard') && !document.querySelector('#deviceList').innerText.includes('Headphones')`));
  await js(`document.querySelector('#deviceSearch').value=''; document.querySelector('#deviceSearch').dispatchEvent(new Event('input',{bubbles:true}))`);
  await sleep(150);

  // Confirm preview: remove shows exact command, Cancel changes nothing.
  await js(`document.querySelector('[data-action="remove"][data-mac="AA:BB:CC:DD:EE:02"]').click()`);
  await sleep(200);
  check('remove preview shows exact command',
    await js(`!document.querySelector('#confirmWrap').hidden && document.querySelector('#confirmCommand').innerText.includes('bluetoothctl remove AA:BB:CC:DD:EE:02')`));
  await js(`document.querySelector('#confirmCancel').click()`);
  await sleep(120);
  check('confirm Cancel closes modal', await js(`document.querySelector('#confirmWrap').hidden`));
  // Confirm path executes and toasts.
  await js(`document.querySelector('[data-action="connect"][data-mac="AA:BB:CC:DD:EE:02"]').click()`);
  await sleep(200);
  await js(`document.querySelector('#confirmOk').click()`);
  await sleep(350);
  check('confirm executes and toasts Done',
    await js(`document.querySelector('#toast').innerText.includes('Done')`));

  // rfkill preview from overview.
  await js(`document.querySelector('[data-view="overview"]').click()`);
  await sleep(200);
  await js(`document.querySelector('[data-action="rfkill-block"]').click()`);
  await sleep(200);
  check('rfkill preview shows exact command',
    await js(`document.querySelector('#confirmCommand').innerText.includes('rfkill block bluetooth')`));
  await js(`document.querySelector('#confirmCancel').click()`);
  await sleep(120);

  // Scan + cancel.
  await js(`document.querySelector('[data-view="scan"]').click()`);
  await sleep(150);
  await js(`document.querySelector('#scanBtn').click()`);
  await sleep(300);
  check('scan shows cancel + progress',
    await js(`!document.querySelector('#scanCancel').hidden && !document.querySelector('#scanBar').hidden`));
  await js(`document.querySelector('#scanCancel').click()`);
  await sleep(2800);
  check('scan cancel reported with results',
    await js(`document.querySelector('#scanStatus').innerText.includes('cancelled') && document.querySelector('#scanResults').innerText.includes('Forge Speaker')`));

  // Guide + reduced motion setting.
  await js(`document.querySelector('[data-view="guide"]').click()`);
  await sleep(150);
  check('guide renders sections', await js(`document.querySelector('#guideBody').innerText.includes('Radio switch')`));
  await js(`document.querySelector('[data-view="settings"]').click()`);
  await sleep(150);
  await js(`document.querySelector('#optMotion').click(); document.querySelector('#saveSettings').click()`);
  await sleep(250);
  check('reduced motion applies', await js(`document.body.classList.contains('reduced-motion')`));

  await js(`document.querySelector('[data-view="overview"]').click()`);
  await sleep(300);
  const image = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, '..', 'ui-smoke-overview.png'), image.toPNG());
  check('overview screenshot saved', fs.existsSync(path.join(__dirname, '..', 'ui-smoke-overview.png')));

  console.log(`\nUI smoke: ${checks - failures}/${checks} checks passed`);
  app.exit(failures ? 1 : 0);
}
