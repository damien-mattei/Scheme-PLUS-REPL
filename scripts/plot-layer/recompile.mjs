// recompile.mjs WORK PAGES : WORK/versioned -> docs/layer/plot.json and plot.data.gz , with the WebAssembly Racket in
// headless Chromium , several pages at once. See build.sh.
import { readFile } from "node:fs/promises";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { listFiles, pack, root } from "../lib.mjs";

const [work, pages] = [process.argv[2], Number(process.argv[3] || 4)];
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)("playwright");
const from = path.join(work, "versioned");
const names = await listFiles(from);
const files = await Promise.all(names.map(async (name) => [name, await readFile(path.join(from, name))]));

// The names are only resolved where the directories of the collections exist.
const layer = (await readFile(path.join(work, "layer-files.txt"), "utf8")).split("\n");
const directories = new Set([...names, ...layer].filter((name) => name.includes("/compiled/")).map((name) => path.dirname(path.dirname(name))));
const common = [["recompile.rkt", await readFile(new URL("./recompile.rkt", import.meta.url))],
  ...[...directories].map((name) => [`${name}/.keep`, Buffer.from("-")])];

const jobs = Array.from({ length: Math.min(files.length, pages * 5) }, () => ({ size: 0, files: [] }));
for (const file of files.toSorted((a, b) => b[1].length - a[1].length)) {
  const job = jobs.reduce((a, b) => (b.size < a.size ? b : a));
  job.files.push(file);
  job.size += file[1].length;
}
const served = new Map();
jobs.forEach((job, number) => {
  const all = [["list.txt", Buffer.from(job.files.map(([name]) => name + "\n").join(""))], ...common, ...job.files.map(([name, bytes]) => [`files/${name}`, bytes])];
  let at = 0;
  const index = all.map(([name, bytes]) => [name, at, (at += bytes.length)]);
  served.set(`/job/${number}.json`, Buffer.from(JSON.stringify({ version: "0", size: at, files: index })));
  served.set(`/job/${number}.data.gz`, gzipSync(Buffer.concat(all.map(([, bytes]) => bytes)), { level: 1 }));
});

const types = { ".js": "text/javascript", ".json": "application/json" };
const isolated = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" };
const server = http.createServer(async (request, response) => {
  const name = decodeURIComponent(new URL(request.url, "http://x").pathname);
  const bytes = name === "/blank" ? Buffer.from("<!doctype html>") : served.get(name) || (await readFile(path.join(root, "docs", path.normalize(name))).catch(() => null));
  response.writeHead(bytes ? 200 : 404, { ...isolated, "Content-Type": name === "/blank" ? "text/html" : types[path.extname(name)] || "application/octet-stream" }).end(bytes);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch();
const compiled = new Map();
let next = 0;
async function worker() {
  while (next < jobs.length) {
    const number = next++;
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/blank`);
    const result = await page.evaluate(async (number) => {
      const { RacketProcess } = await import("/racket-process.js");
      let text = "";
      const { code, files } = await new Promise((resolve) => new RacketProcess({
        argv: ["-S", "/scheme-plus", "-u", "/scheme-plus/recompile.rkt"], layers: [`/job/${number}`], collect: "/out",
        onOutput: (chunk) => (text += chunk),
        onExit: (code, files) => resolve({ code, files }),
        onAbort: (reason) => resolve({ code: reason, files: [] }),
      }));
      const out = files.map(({ path, bytes }) => {
        let binary = "";
        for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
        return [path, btoa(binary)];
      });
      return { code, text, out };
    }, number);
    await page.close();
    if (result.code !== 0 || result.out.length !== jobs[number].files.length) throw new Error(`job ${number}: ${result.code}\n${result.text}`);
    for (const [name, base64] of result.out) compiled.set(name, Buffer.from(base64, "base64"));
    console.log(`${compiled.size} of ${files.length} modules`);
  }
}
try { await Promise.all(Array.from({ length: pages }, worker)); }
finally { await browser.close(); server.close(); }
// The last file tells session.rkt that the others are there.
await pack(path.join(root, "docs/layer/plot"), [...names.map((name) => [name, compiled.get(name)]), ["plot.end", Buffer.from("\n")]]);
