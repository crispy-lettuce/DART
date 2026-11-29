// Generates the PNG app icons from public/icon.svg. Run with `npm run icons` after
// changing the SVG, and commit the results.
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const svg = await readFile(new URL('../public/icon.svg', import.meta.url));
const out = (name) => new URL(`../public/${name}`, import.meta.url).pathname;

// The artwork already sits inside the maskable safe zone (a circle of 40% radius),
// so the same image serves as both the normal and the maskable icon.
await sharp(svg).resize(192, 192).png().toFile(out('icon-192.png'));
await sharp(svg).resize(512, 512).png().toFile(out('icon-512.png'));
await sharp(svg).resize(512, 512).png().toFile(out('icon-maskable-512.png'));
await sharp(svg).resize(180, 180).png().toFile(out('apple-touch-icon.png'));
console.log('Icons written to public/');
