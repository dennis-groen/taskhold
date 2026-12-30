import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants } from "node:zlib";

const compress = promisify(brotliCompress);
const ASSETS = path.join(import.meta.dirname, "dist/assets");

const files = (await readdir(ASSETS)).filter((file) => /\.(?:js|css)$/.test(file));
if (files.length === 0) throw new Error(`compress-assets: no scripts or stylesheets in ${ASSETS}`);

const sizes = await Promise.all(
  files.map(async (file) => {
    const source = await readFile(path.join(ASSETS, file));
    const compressed = await compress(source, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_SIZE_HINT]: source.length,
      },
    });
    await writeFile(path.join(ASSETS, `${file}.br`), compressed);
    return compressed.length;
  }),
);
const total = sizes.reduce((sum, size) => sum + size, 0);
console.log(`Brotli copies of ${files.length} assets: ${(total / 1000).toFixed(1)} kB`);
