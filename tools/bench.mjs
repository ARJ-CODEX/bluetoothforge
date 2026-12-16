// BluetoothForge Rust vs JavaScript device-list parsing benchmark by A.R.J.
// Workload: parsing `bluetoothctl devices` / scan output (the largest text
// BluetoothForge parses) into deduplicated devices. Identical input,
// identical output required, including the 128-device safety cap.
// Build first:  cargo build --release --manifest-path rust/Cargo.toml
// Run:          node tools/bench.mjs
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const core = createRequire(import.meta.url)('../core.js');
const BIN = new URL('../rust/target/release/bluetoothforge-devlist', import.meta.url).pathname;
if (!fs.existsSync(BIN)) {
  console.error('Rust helper not built. Run: cargo build --release --manifest-path rust/Cargo.toml');
  process.exit(2);
}
function jsParse(text) {
  const devices = core.parseDeviceList(text);
  return {
    devices: devices.length,
    nameLength: devices.reduce((a, d) => a + d.name.length, 0),
    macChecksum: devices.reduce((a, d) =>
      a + d.mac.split(':').reduce((x, p) => x + parseInt(p, 16), 0), 0),
  };
}
function rustParse(text) {
  const r = spawnSync(BIN, [], { input: text, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(r.stdout.trim());
}
function synthetic(n) {
  const lines = [];
  for (let i = 0; i < n; i++) {
    const mac = `AA:BB:CC:${(i >> 16 & 255).toString(16).padStart(2, '0')}:${(i >> 8 & 255).toString(16).padStart(2, '0')}:${(i & 255).toString(16).padStart(2, '0')}`.toUpperCase();
    lines.push(`Device ${mac} Forge Device Number ${i}`);
  }
  return lines.join('\n') + '\n';
}
function bench(label, text, runs) {
  const jsOut = jsParse(text), rustOut = rustParse(text);
  const identical = JSON.stringify(jsOut) === JSON.stringify(rustOut);
  let t = performance.now();
  for (let i = 0; i < runs; i++) jsParse(text);
  const jsMs = (performance.now() - t) / runs;
  t = performance.now();
  for (let i = 0; i < runs; i++) rustParse(text);
  const rustMs = (performance.now() - t) / runs;
  const result = { label, lines: text.split('\n').length - 1, runs, identical,
    jsMsPerParse: +jsMs.toFixed(3), rustMsPerParseInclSpawn: +rustMs.toFixed(3),
    speedupInclSpawn: +(jsMs / rustMs).toFixed(2), output: jsOut };
  console.log(JSON.stringify(result, null, 2));
  return result;
}
// Realistic known-device list, a busy scan, and an absurd synthetic flood
// (the parser caps at 128 devices either way).
const results = [
  bench('typical known devices (12)', synthetic(12), 500),
  bench('busy scan (128, at cap)', synthetic(128), 500),
  bench('synthetic flood (100000 lines, capped)', synthetic(100000), 20),
];
if (results.some(r => !r.identical)) { console.error('OUTPUT MISMATCH'); process.exit(1); }
console.log('All outputs identical between JavaScript and Rust.');
