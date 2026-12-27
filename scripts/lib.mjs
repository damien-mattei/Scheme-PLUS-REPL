import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const lock = JSON.parse(await readFile(path.join(root, "sources.lock.json"), "utf8"));

/** Where the site serves the runtime from; racket-worker.js holds the same name. */
export const runtimeDir = path.join(root, "docs/runtime", lock.runtime.commit.slice(0, 8));

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === 4) throw new Error(`${url}: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    }
  }
}

/** Compressed as the site serves it: racket-worker.js decompresses the files .gz. */
export const compress = (bytes) => gzipSync(bytes, { level: 9 });

/** Download files of the pinned runtime into `dir`, checking each SHA-256. `forSite`: the big ones are written compressed. */
export async function fetchRuntimeFiles(files, dir, forSite = false) {
  const { repo, commit, path: from } = lock.runtime;
  await mkdir(dir, { recursive: true });
  for (const [name, expected] of Object.entries(files)) {
    const zipped = forSite && !name.endsWith(".js");
    const target = path.join(dir, zipped ? `${name}.gz` : name);
    const present = await readFile(target).then((bytes) => (zipped ? gunzipSync(bytes) : bytes)).catch(() => null);
    if (present && sha256(present) === expected) {
      console.log(`${name}: already there`);
      continue;
    }
    const bytes = await get(`https://raw.githubusercontent.com/${repo}/${commit}/${from}/${name}`);
    const actual = sha256(bytes);
    if (actual !== expected) throw new Error(`${name}: SHA-256 is ${actual}, expected ${expected}`);
    await writeFile(`${target}.part`, zipped ? compress(bytes) : bytes);
    await rename(`${target}.part`, target);
    console.log(`${name}: ${(bytes.length / 1e6).toFixed(1)} MB`);
  }
}
