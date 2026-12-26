import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const out = await build({ entryPoints: ['src/main.ts'], bundle: true, format: 'iife', target: 'es2022', write: false });
const js = out.outputFiles[0].text;
const html = readFileSync('src/index.html', 'utf8').replace('/*SCRIPT*/', () => js);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/flight-sim.html', html);
console.log(`dist/flight-sim.html ${(html.length / 1024).toFixed(1)} KiB`);
