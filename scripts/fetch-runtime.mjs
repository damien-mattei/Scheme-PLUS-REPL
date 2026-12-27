// Puts the Racket WebAssembly runtime in docs/runtime/<commit>, after a change of its commit in sources.lock.json.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fetchRuntimeFiles, lock, root, runtimeDir } from "./lib.mjs";

const worker = await readFile(path.join(root, "docs/racket-worker.js"), "utf8");
if (!worker.includes(`"./runtime/${path.basename(runtimeDir)}/"`)) {
  throw new Error("RUNTIME in docs/racket-worker.js does not match the commit in sources.lock.json");
}
await fetchRuntimeFiles(lock.runtime.files, runtimeDir, true);
