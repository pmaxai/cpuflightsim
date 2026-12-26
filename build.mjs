import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const bundle = async (entry, define = {}) =>
  (await build({ entryPoints: [entry], bundle: true, format: 'iife', target: 'es2022', write: false, define })).outputFiles[0].text;

function page(template, js, name) {
  const html = readFileSync(template, 'utf8').replace('/*SCRIPT*/', () => js);
  writeFileSync(`dist/${name}`, html);
  console.log(`dist/${name} ${(html.length / 1024).toFixed(1)} KiB`);
}

mkdirSync('dist', { recursive: true });
page('src/index.html', await bundle('src/main.ts'), 'flight-sim.html');
const worker = await bundle('src/bench/worker.ts');
page('src/bench/index.html', await bundle('src/bench/main.ts', { WORKER_SOURCE: JSON.stringify(worker) }), 'render-test.html');
