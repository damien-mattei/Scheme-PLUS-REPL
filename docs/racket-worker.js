/* Boots Racket CS (WebAssembly) in a dedicated worker, with the Scheme+ layer
 * mounted at /scheme-plus.
 *
 * Adapted from shell-worker.js of racket-wasm (MIT / Apache-2.0),
 * https://github.com/bradlord/racket-wasm-backend
 *
 * Page -> worker:  { type: "init", argv, layers, files?, collect? }, then { type: "mount", layer } at any time
 * Worker -> page:  progress | ready | unmounted | canvas | abort | exit
 */
"use strict";

const LAYER_ROOT = "/scheme-plus";
// Named after the pinned commit in sources.lock.json, so it can be cached for ever.
const RUNTIME = "./runtime/41139388/";

// The big files are compressed in the site (GitHub Pages does not compress all of them) : fetch gives them decompressed.
const networkFetch = self.fetch.bind(self);
self.fetch = async (url, options) => {
  const response = await networkFetch(url, options);
  const name = String(url).replace(/\?.*/, "");
  if (!response.ok || !name.endsWith(".gz")) return response;
  const type = name.endsWith(".wasm.gz") ? "application/wasm" : "application/octet-stream";
  return new Response(response.body.pipeThrough(new DecompressionStream("gzip")), { headers: { "Content-Type": type } });
};

function post(message, transfer) { self.postMessage(message, transfer || []); }

function seed(path, bytes) {
  const slash = path.lastIndexOf("/");
  const dir = path.slice(0, slash) || "/";
  FS.mkdirTree(dir);
  FS.createDataFile(dir, path.slice(slash + 1), bytes, true, true, true);
}

// Fetch with byte progress. Sizes come from the manifests: they are those of the decompressed files.
async function fetchBytes(url, size, label) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(label + ": HTTP " + response.status);
  const out = new Uint8Array(size);
  const reader = response.body.getReader();
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out.set(value, at);
    at += value.length;
    post({ type: "progress", label, loaded: at, total: size });
  }
  if (at !== size) throw new Error(label + ": expected " + size + " bytes, got " + at);
  return out;
}

async function mountLayer(base) {
  const name = base.slice(base.lastIndexOf("/") + 1);
  // no-cache = revalidate: an index and data file from two different deploys
  // must never be combined.
  const response = await fetch(base + ".json", { cache: "no-cache" });
  if (!response.ok) throw new Error(name + " layer: HTTP " + response.status);
  const index = await response.json();
  const data = await fetchBytes(base + ".data.gz?v=" + index.version, index.size, name);
  // Sources are listed before compiled files, so no .zo looks older than its source.
  for (const [path, start, end] of index.files) {
    seed(LAYER_ROOT + "/" + path, data.subarray(start, end));
  }
}

// Used by scripts/build-layer.mjs: return every compiled file below a directory.
function collectCompiled(root) {
  const found = [];
  (function walk(dir) {
    for (const name of FS.readdir(dir)) {
      if (name === "." || name === "..") continue;
      const path = dir + "/" + name;
      if (FS.isDir(FS.stat(path).mode)) walk(path);
      else if (/\/compiled\/[^/]+\.(zo|dep)$/.test(path)) {
        found.push({ path: path.slice(root.length + 1), bytes: FS.readFile(path) });
      }
    }
  })(root);
  return found;
}

function buildModule(init) {
  return {
    arguments: init.argv,
    _idbfsEnabled: false, // each run starts from a clean file system
    locateFile: (path) => RUNTIME + path + (/\.(wasm|data)$/.test(path) ? ".gz" : ""),
    // The pthread workers must load the Emscripten module, not this file.
    mainScriptUrlOrBlob: RUNTIME + "racket-web.js",
    print() {},
    printErr() {},
    setStatus(text) {
      const m = /\((\d+(?:\.\d+)?)\/(\d+)\)/.exec(text || "");
      if (m) post({ type: "progress", label: "Racket", loaded: +m[1], total: +m[2] });
    },
    preRun: [
      function () {
        for (const [path, text] of Object.entries(init.files || {})) {
          seed(path, typeof text === "string" ? new TextEncoder().encode(text) : text);
        }
        const M = self.Module;
        M.addRunDependency("scheme-plus");
        Promise.all(init.layers.map(mountLayer)).then(
          () => M.removeRunDependency("scheme-plus"),
          (error) => post({ type: "abort", reason: String(error.message || error) }),
        );
      },
    ],
    onRuntimeInitialized() {
      const M = self.Module;
      post({
        type: "ready",
        heap: M.HEAPU8.buffer, // SharedArrayBuffer; the fields below are int32 indexes in it
        input: { base: M._shell_in_addr() >> 2, capacity: M._shell_in_cap() },
        output: { base: M._shell_out_addr() >> 2, capacity: M._shell_out_cap() },
        waiting: M._shell_io_state_addr() >> 2,
      });
    },
    onAbort(reason) { post({ type: "abort", reason: String(reason) }); },
    onExit(code) {
      const files = init.collect ? collectCompiled(init.collect) : undefined;
      post({ type: "exit", code: code | 0, files });
    },
  };
}

self.onmessage = (event) => {
  if (!event.data || event.data.type !== "init") return;
  // Racket runs in another thread, so files can be added while it runs, but not while it reads stdin: see `wait` in session.rkt.
  self.onmessage = ({ data }) => {
    if (data?.type === "mount") mountLayer(data.layer).catch((error) => post({ type: "unmounted", reason: String(error.message || error) }));
  };
  self.Module = buildModule(event.data);
  importScripts(RUNTIME + "racket-web.js");
};
