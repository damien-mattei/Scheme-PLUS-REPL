// Regenerates docs/layer/scheme-plus.json and scheme-plus.data.gz: Scheme+ and the packages it needs,
// compiled by the WebAssembly Racket itself (in headless Chromium), then checks the layer
// by running every program of docs/examples/ with it.
//
//   npm install --no-save playwright && node scripts/build-layer.mjs [--check-only]
//
// Only needed after a change in sources.lock.json or layer/.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { compress, fetchRuntimeFiles, lock, root, runtimeDir } from "./lib.mjs";

const cache = process.env.LAYER_CACHE || path.join(root, ".layer-cache");
const tree = path.join(cache, "tree");
const publicDir = path.join(root, "docs");
const layerDir = path.join(publicDir, "layer");
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)("playwright");

const skipped = /(^|\/)(compiled|scribblings|examples|bootstrapping|src|tests|deprecated|parsed_files_directory|doc)(\/|$)/;

async function listFiles(dir, prefix = "") {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix + entry.name;
    if (entry.isDirectory()) out.push(...(await listFiles(path.join(dir, entry.name), rel + "/")));
    else out.push(rel);
  }
  return out.sort();
}

async function copyCollection(from, collection) {
  await cp(from, path.join(tree, collection), {
    recursive: true,
    filter: (file) => !skipped.test(path.relative(from, file)) && !/\.(png|jpe?g|html|css|js|py|swp)$/.test(file),
  });
}

async function assembleTree() {
  await rm(tree, { recursive: true, force: true });
  await mkdir(tree, { recursive: true });

  const runtime = path.join(cache, "runtime");
  await fetchRuntimeFiles(lock.runtime.packages, runtime);
  const loader = await readFile(path.join(runtime, "share.data.js"), "utf8");
  const data = await readFile(path.join(runtime, "share.data"));
  const start = loader.indexOf("[", loader.indexOf('"files"'));
  for (const file of JSON.parse(loader.slice(start, loader.indexOf("]", start) + 1))) {
    const [, pkg, rest] = /^\/share\/pkgs\/([^/]+)\/(.+)$/.exec(file.filename) || [];
    const wanted = lock.bundled[pkg];
    if (!wanted) continue;
    let target = null;
    if (typeof wanted === "string") target = path.join(tree, wanted.split(":")[1], rest);
    else if (wanted.includes(rest.split("/")[0])) target = path.join(tree, rest);
    if (!target || skipped.test(rest) || rest === "print.rkt") continue;
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, data.subarray(file.start, file.end));
  }

  for (const { repo, commit, collections } of lock.packages) {
    const dir = path.join(cache, "src", `${repo.replace("/", "--")}-${commit}`);
    if (!existsSync(dir)) {
      const response = await fetch(`https://codeload.github.com/${repo}/tar.gz/${commit}`);
      if (!response.ok) throw new Error(`${repo}: HTTP ${response.status}`);
      await mkdir(dir, { recursive: true });
      execFileSync("tar", ["xz", "--strip-components=1", "-C", dir], { input: Buffer.from(await response.arrayBuffer()) });
    }
    for (const [from, collection] of Object.entries(collections)) await copyCollection(path.join(dir, from), collection);
  }
  await copyCollection(path.join(root, "layer/scheme-plus-web"), "scheme-plus-web");
}

/** Write <base>.json and <base>.data.gz. `files`: [path, bytes], in the order they must be created. */
async function pack(base, files) {
  const index = [];
  let at = 0;
  for (const [name, bytes] of files) {
    index.push([name, at, at + bytes.length]);
    at += bytes.length;
  }
  const data = Buffer.concat(files.map(([, bytes]) => bytes));
  const version = createHash("sha256").update(JSON.stringify(index)).update(data).digest("hex").slice(0, 16);
  await mkdir(path.dirname(base), { recursive: true });
  await writeFile(`${base}.data.gz`, compress(data));
  await writeFile(`${base}.json`, JSON.stringify({ version, size: at, files: index }));
  console.log(`${path.basename(base)}: ${files.length} files, ${(at / 1e6).toFixed(1)} MB`);
}

/** Serve docs/ with the headers SharedArrayBuffer needs, plus /cache/ for the source layer. */
function serve() {
  const types = { ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".html": "text/html" };
  const server = http.createServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const isolation = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" };
    if (pathname === "/blank") return response.writeHead(200, { ...isolation, "Content-Type": "text/html" }).end("<!doctype html>");
    const file = pathname.startsWith("/cache/") ? path.join(cache, pathname.slice(7)) : path.join(publicDir, pathname);
    const bytes = await readFile(file).catch(() => null);
    if (!bytes) return response.writeHead(404, isolation).end();
    response.writeHead(200, { ...isolation, "Content-Type": types[path.extname(file)] || "application/octet-stream" }).end(bytes);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function compileLayer(page, files) {
  const inRoots = (file) =>
    lock.roots.modules.includes(file) ||
    (file.endsWith(".rkt") && lock.roots.all.includes(file.split("/")[0]));
  const roots = files.filter(inRoots).map((file) => `/scheme-plus/${file}`);
  console.log(`compiling from ${roots.length} modules`);
  const result = await page.evaluate(async (rootList) => {
    const { RacketProcess } = await import("/racket-process.js");
    const result = await new Promise((resolve, reject) => {
      new RacketProcess({
        layer: "/cache/sources",
        argv: ["-S", "/scheme-plus", "-l", "racket/base", "-l", "scheme-plus-web/compile"],
        files: { "/tmp/roots.txt": rootList },
        collect: "/scheme-plus",
        onOutput: (text) => console.log(text),
        onExit: (code, found) => resolve({ code, found }),
        onAbort: (reason) => reject(new Error(reason)),
      });
    });
    const out = [];
    for (const { path, bytes } of result.found) {
      let binary = "";
      for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
      out.push([path, btoa(binary)]);
    }
    return { code: result.code, out };
  }, roots.join("\n"));
  if (result.code !== 0) console.log(`(compiler exit code ${result.code}: see the FAILED modules above)`);
  return result.out.map(([name, base64]) => [name, Buffer.from(base64, "base64")]);
}

// Compiled files of the previous run, to recompile only what changed. The file of a changed
// source is left out; Racket's compilation manager then finds the modules that depend on it.
const compiledCache = path.join(cache, "compiled");
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function reusableCompiled(sources) {
  const known = JSON.parse(await readFile(path.join(compiledCache, "hashes.json"), "utf8").catch(() => "{}"));
  const out = [];
  for (const [name, bytes] of sources) {
    if (known[name] !== hash(bytes)) continue;
    const base = path.join(path.dirname(name), "compiled", path.basename(name).replace(/\.(\w+)$/, "_$1"));
    for (const file of [`${base}.zo`, `${base}.dep`]) {
      const compiled = await readFile(path.join(compiledCache, file)).catch(() => null);
      if (compiled) out.push([file, compiled]);
    }
  }
  console.log(`reusing ${out.length / 2} compiled modules`);
  return out;
}

async function saveCompiled(sources, compiled) {
  await rm(compiledCache, { recursive: true, force: true });
  for (const [name, bytes] of compiled) {
    await mkdir(path.dirname(path.join(compiledCache, name)), { recursive: true });
    await writeFile(path.join(compiledCache, name), bytes);
  }
  await writeFile(path.join(compiledCache, "hashes.json"), JSON.stringify(Object.fromEntries(sources.map(([name, bytes]) => [name, hash(bytes)]))));
}

/** The compiled programs of docs/ (see USE-IN-YOUR-SITE.md) only work with the layer that compiled them. */
async function compileProgram(page, name) {
  const base64 = await page.evaluate(async (file) => {
    const { compileSchemePlus } = await import("/scheme-plus.js");
    const bytes = await compileSchemePlus(await (await fetch(`/${encodeURIComponent(file)}`)).text());
    return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  }, `${name}+.rkt`);
  await writeFile(path.join(publicDir, `${name}.zo`), Buffer.from(base64, "base64"));
  console.log(`${name}.zo: compiled`);
}

/** Run a session: each step is sent when the prompt appears. Returns the transcript. */
function runSession(page, steps) {
  return page.evaluate(async (list) => {
    const { RacketProcess } = await import("/racket-process.js");
    const started = performance.now();
    const marks = [];
    let text = "";
    let images = 0;
    let next = 0;
    let seen = 0;
    return new Promise((resolve) => {
      const finish = (end) => { clearTimeout(timer); process.terminate(); resolve({ end, text, images, marks }); };
      const timer = setTimeout(() => finish("timeout"), 60000);
      const process = new RacketProcess({
        argv: ["-S", "/scheme-plus", "-l", "racket/base", "-l", "scheme-plus-web/session"],
        onCanvas: () => images++,
        onOutput(chunk) {
          text += chunk;
          for (let at; (at = text.indexOf("\x1b]sp;prompt\x07", seen)) >= 0; ) {
            seen = at + 1;
            marks.push(Math.round(performance.now() - started));
            if (next === list.length) return finish("ok");
            const [command, body] = list[next++];
            process.send(`${command} ${[...body].length}\n${body}`);
            // Input of the program itself: the prompt only comes back once it is read.
            if (list[next]?.[0] === "stdin") process.send(list[next++][1]);
          }
        },
        onExit: (code) => finish(`exit ${code}`),
        onAbort: (reason) => finish(`abort ${reason}`),
      });
    });
  }, steps);
}

const valuesIn = (text) => [...text.matchAll(/\x1b\]sp;value\x07([^\x1b]*)/g)].map((m) => m[1].trim());
const errorsIn = (text) => text.split("\x1b]sp;error\x07").length - 1;

async function checkExample(page, name) {
  const source = await readFile(path.join(publicDir, "examples", name), "utf8");
  // `;; > expression` then `;; => value` lines in an example are checked at the prompt.
  const probes = [...source.matchAll(/^;; > (.*)\n;; => (.*)$/gm)];
  const answers = source.includes("(read-line)") ? [["stdin", "12\n"]] : [];
  const result = await runSession(page, [["run", source], ...answers, ...probes.map((probe) => ["eval", probe[1]])]);
  const values = valuesIn(result.text);
  const missing = probes.find((probe) => !values.includes(probe[2].trim()));
  const problem = result.end !== "ok" ? result.end : errorsIn(result.text) ? "error in the output" : missing ? `no value ${missing[2]}` : "";
  return { name, result, problem };
}

async function checkPrompt(page) {
  const result = await runSession(page, [
    ["eval", "{1 + 2 * 3}"],
    ["eval", "{x := 5}\n{x ² + 1}"],
    ["eval", "(car '())"],
    ["eval", "(define v (vector 1 2 3)) {v[-1]}"],
    ["eval", "{1 + "],
    ["run", '#lang racket\n(define secret 42)\n(define (twice n) (* 2 n))\n(displayln "plain racket")'],
    ["eval", "(twice secret)"],
    ["eval", "(set! secret 50) secret"],
  ]);
  const values = JSON.stringify(valuesIn(result.text));
  const expected = JSON.stringify(["7", "26", "3", "84", "50"]);
  const errors = errorsIn(result.text);
  const problem = result.end !== "ok" ? result.end : values !== expected ? `values ${values}, expected ${expected}` : errors !== 2 ? `${errors} errors, expected 2` : "";
  return { name: "prompt session", result, problem };
}

/** Every check runs in its own page and process, three at a time. ONLY=text selects some of them. */
async function check(browser, url) {
  const names = JSON.parse(await readFile(path.join(publicDir, "examples/index.json"), "utf8")).map((example) => example.file);
  const jobs = [["prompt", checkPrompt], ...names.map((name) => [name, (page) => checkExample(page, name)])]
    .filter(([name]) => !process.env.ONLY || name.includes(process.env.ONLY));
  let failed = 0;
  const work = async () => {
    for (let job; (job = jobs.shift()); ) {
      const page = await browser.newPage();
      await page.goto(url);
      const { name, result, problem } = await job[1](page);
      await page.close();
      if (problem) failed++;
      console.log(`${problem ? "FAIL" : "ok  "} ${name}  prompts at ${result.marks.join(", ")} ms${result.images ? `, ${result.images} image(s)` : ""}`);
      if (problem || process.env.VERBOSE) console.log(`${problem}\n${result.text.replaceAll("\x1b", "␛").replaceAll("\x07", "␇")}\n`);
    }
  };
  await Promise.all([work(), work(), work()]);
  if (failed) throw new Error(`${failed} check(s) failed`);
}

await fetchRuntimeFiles(lock.runtime.files, runtimeDir, true);
const server = await serve();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on("console", (message) => process.stdout.write(message.text()));
  const url = `http://127.0.0.1:${server.address().port}/blank`;
  await page.goto(url);
  if (!process.argv.includes("--check-only")) {
    await assembleTree();
    const names = await listFiles(tree);
    const read = (name) => readFile(path.join(tree, name));
    const sources = await Promise.all(names.map(async (name) => [name, await read(name)]));
    await pack(path.join(cache, "sources"), [...sources, ...(await reusableCompiled(sources))]);
    const compiled = await compileLayer(page, names);
    await saveCompiled(sources, compiled);
    // The compiled files are enough at run time, except info.rkt, read by setup/getinfo.
    const infos = names.filter((name) => /^[^/]+\/info\.rkt$/.test(name));
    await pack(path.join(layerDir, "scheme-plus"), [
      ...(await Promise.all(infos.map(async (name) => [name, await read(name)]))),
      ...compiled.filter(([name]) => name.endsWith(".zo") && name !== "scheme-plus-web/compiled/compile_rkt.zo"),
    ]);
    await compileProgram(page, "mandelbrot-zoom");
  }
  await check(browser, url);
} finally {
  await browser.close();
  server.close();
}
