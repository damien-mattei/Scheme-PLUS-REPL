/* A Racket process running in a worker: console bytes travel through two ring
 * buffers in shared memory (int32 cells: head, tail, then one byte per cell). */

const HEAD = 0, TAIL = 1, DATA = 2;

const SCHEME_PLUS = "./layer/scheme-plus";
/** The libraries plot and math (22 MB), apart: only fetched for the programs that use them. */
export const PLOT = "./layer/plot";
export const PLOT_END = "/scheme-plus/plot.end"; // the last file of this layer

/** True if a program, or an expression of the prompt, requires a module of plot or math. */
export function needsPlot(text) {
  for (const match of text.matchAll(/(\()?[\w-]*\brequire\b/g)) {
    let end = match.index, depth = 0;
    if (match[1]) do { if (text[end] === "(") depth++; else if (text[end] === ")") depth--; end++; } while (depth && end < text.length);
    else end = (text + "\n").indexOf("\n", end); // a sweet-expression
    const form = text.slice(match.index, end).replace(/;.*/g, "");
    if (/[\s('"](plot|math)(?=[\s)\/"]|$)/.test(form)) return true;
  }
  return false;
}

export class RacketProcess {
  #worker; #heap = null; #input; #output; #waitingAt;
  #pending = []; // bytes not yet written to the input ring
  #timer = 0; #outHead = 0;
  #encoder = new TextEncoder();
  #decoder = new TextDecoder();

  /** handlers: onProgress, onReady, onOutput(text), onCanvas, onUnmounted(reason), onExit(code, files), onAbort(reason) */
  constructor({ argv, layers = [SCHEME_PLUS], files, collect, ...handlers }) {
    this.handlers = handlers;
    this.#worker = new Worker(new URL("./racket-worker.js", import.meta.url));
    this.#worker.onmessage = (event) => this.#receive(event.data);
    this.#worker.onerror = (event) => this.#end("onAbort", event.message || "The worker could not start");
    this.#worker.postMessage({ type: "init", argv, layers, files, collect });
  }

  /** True while the process is blocked reading its standard input, with everything sent already read. */
  get waiting() {
    if (!this.#heap || this.#pending.length) return false;
    const { base } = this.#input;
    return Atomics.load(this.#heap, base + HEAD) === Atomics.load(this.#heap, base + TAIL)
      && Atomics.load(this.#heap, this.#waitingAt) === 1;
  }

  /** Add the files of a layer to the running process, that must not be reading its standard input. */
  mount(layer) { this.#worker.postMessage({ type: "mount", layer }); }

  send(text) {
    this.#pending.push(this.#encoder.encode(text));
    this.#pump();
  }

  terminate() {
    clearTimeout(this.#timer);
    this.#worker?.terminate();
    this.#worker = null;
    this.#heap = null;
  }

  #receive(message) {
    if (!this.#worker) return;
    switch (message.type) {
      case "progress": this.handlers.onProgress?.(message); break;
      case "ready":
        this.#heap = new Int32Array(message.heap);
        this.#input = message.input;
        this.#output = message.output;
        this.#waitingAt = message.waiting;
        this.#outHead = Atomics.load(this.#heap, this.#output.base + HEAD);
        this.handlers.onReady?.();
        this.#tick();
        break;
      case "unmounted": this.handlers.onUnmounted?.(message.reason); break;
      case "canvas":
        this.#drain(); // keep the image after the text printed before it
        this.handlers.onCanvas?.(message);
        break;
      case "exit":
        if (this.#heap) this.#drain();
        this.#end("onExit", message.code, message.files);
        break;
      case "abort":
        if (this.#heap) this.#drain();
        this.#end("onAbort", message.reason);
        break;
    }
  }

  #end(handler, ...args) {
    this.terminate();
    this.handlers[handler]?.(...args);
  }

  #tick() {
    if (!this.#heap) return;
    this.#pump();
    this.#drain();
    this.handlers.onTick?.();
    this.#timer = setTimeout(() => this.#tick(), 16);
  }

  // Write as many pending bytes as the ring has room for.
  #pump() {
    if (!this.#heap || this.#pending.length === 0) return;
    const { base, capacity } = this.#input;
    let tail = Atomics.load(this.#heap, base + TAIL);
    let room = capacity - (tail - Atomics.load(this.#heap, base + HEAD));
    while (room > 0 && this.#pending.length) {
      const bytes = this.#pending[0];
      const count = Math.min(room, bytes.length);
      for (let i = 0; i < count; i++) this.#heap[base + DATA + (tail++ % capacity)] = bytes[i];
      room -= count;
      if (count === bytes.length) this.#pending.shift();
      else this.#pending[0] = bytes.subarray(count);
    }
    Atomics.store(this.#heap, base + TAIL, tail);
    Atomics.notify(this.#heap, base + TAIL);
  }

  #drain() {
    const { base, capacity } = this.#output;
    const tail = Atomics.load(this.#heap, base + TAIL);
    if (tail === this.#outHead) return;
    const chunk = new Uint8Array(tail - this.#outHead);
    for (let i = 0; i < chunk.length; i++) chunk[i] = this.#heap[base + DATA + (this.#outHead++ % capacity)];
    Atomics.store(this.#heap, base + HEAD, this.#outHead);
    this.handlers.onOutput?.(this.#decoder.decode(chunk, { stream: true }));
  }
}
