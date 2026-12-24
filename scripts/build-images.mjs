#!/usr/bin/env node
// Responsive sizes and blurred placeholders for the app's pictures (ProgressiveImage).
//
// For every picture under public/assets/bibbi/ and every video poster under public/assets/promo/,
// writes smaller WebP copies to public/assets/responsive/ (only widths below the original's) and a
// placeholder: the picture at 16 px wide, inlined as a data URI. src/generated/image-manifest.json
// lists them with each picture's size, so the component can hold the exact space before anything
// loads. Run after adding or changing a picture: npm run images:build (a test fails until you do).
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(repo, 'public');
export const SOURCES = [
  { dir: 'assets/bibbi', match: /\.(webp|png|jpe?g|svg)$/i },
  { dir: 'assets/promo', match: /-poster\.(jpe?g|png|webp)$/i },
];
export const WIDTHS = [96, 160, 240, 320, 480, 640, 960, 1280];
const OUT = 'assets/responsive';

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});

/** Public paths of every picture the manifest should cover. */
export function sourcePictures() {
  return SOURCES.flatMap(({ dir, match }) => walk(join(pub, dir)).filter((p) => match.test(p)))
    .map((p) => `/${relative(pub, p).split('\\').join('/')}`).sort();
}

async function build() {
  const manifest = {};
  for (const src of sourcePictures()) {
    const file = join(pub, src);
    const image = sharp(file, { density: 144 });
    const { width, height } = await image.metadata();
    const placeholder = await sharp(file, { density: 72 }).resize({ width: 16 }).webp({ quality: 40 }).toBuffer();
    const entry = { width, height, placeholder: `data:image/webp;base64,${placeholder.toString('base64')}`, srcset: [] };
    if (extname(src).toLowerCase() !== '.svg') {
      for (const w of WIDTHS.filter((w) => w < width)) {
        const out = `/${OUT}${src.slice('/assets'.length).replace(/\.[^.]+$/, '')}-${w}.webp`;
        mkdirSync(dirname(join(pub, out)), { recursive: true });
        await sharp(file).resize({ width: w }).webp({ quality: 80 }).toFile(join(pub, out));
        entry.srcset.push({ src: out, width: w });
      }
      entry.srcset.push({ src, width });
    }
    manifest[src] = entry;
  }
  writeFileSync(join(repo, 'src/generated/image-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`${Object.keys(manifest).length} pictures`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await build();
