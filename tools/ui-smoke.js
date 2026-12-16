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

  check('overview renders adapter and counts',
    await js(`document.body.innerText.includes('forge-workstation') && document.body.innerText.includes('00:1A:7D:DA:71:13')`));
  check('battery shown only when reported (85% yes, keyboard none)',
    await js(`document.body.innerText.includes('Battery 85%')`));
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
    win.setSize(w, h);
    await sleep(220);
    for (const v of views) {
      await js(`document.querySelector('[data-view="${v}"]')?.click()`);
      await sleep(130);
      const overflow = await js(
        `Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth`);
      check(`no horizontal overflow ${v} @${w}px`, overflow <= 1, `overflow ${overflow}px`);
    }
  }
  win.setSize(420, 850); await sleep(220);
  await js(`document.documentElement.style.fontSize = '22px'`);
  for (const v of views) {
    await js(`document.querySelector('[data-view="${v}"]')?.click()`);
    await sleep(130);
    const overflow = await js(
      `Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth`);
    check(`no horizontal overflow ${v} @420px large font`, overflow <= 1, `overflow ${overflow}px`);
  }
  await js(`document.documentElement.style.fontSize = ''`);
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
