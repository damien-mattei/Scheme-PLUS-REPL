import { RacketProcess, PLOT, PLOT_END, needsPlot } from "./racket-process.js";

const $ = (id) => document.getElementById(id);
const output = $("output"), input = $("input"), showCode = $("show-code");
const SYMBOLS = "⥆ ← → · × √ ∛ ≤ ≥ ≠ ² ³ ⁿ ⁻ ¹ ∣ ⇜ ⇝ λ ℕ ℤ ℝ".split(" ");
const MAX_NODES = 3000;

/* ---- editor ---------------------------------------------------------- */

const editor = CodeMirror($("editor"), {
  mode: "scheme-plus", lineNumbers: true, matchBrackets: true, autoCloseBrackets: true,
  indentUnit: 2, tabSize: 2, screenReaderLabel: "Definitions, Scheme+ program",
  extraKeys: {
    "Ctrl-Enter": run, "Cmd-Enter": run,
    Tab: (cm) => (cm.somethingSelected() ? cm.indentSelection("smart") : cm.replaceSelection("  ")),
    "Shift-Tab": false, // keeps a way out of the editor with the keyboard
  },
});
document.fonts.ready.then(() => editor.refresh()); // measured again with the real font

// Symbols go to whichever of the editor and the prompt was used last.
let target = editor;
editor.on("focus", () => (target = editor));
input.addEventListener("focus", () => (target = input));
for (const symbol of SYMBOLS) {
  const button = Object.assign(document.createElement("button"), { type: "button", textContent: symbol });
  button.addEventListener("pointerdown", (event) => event.preventDefault()); // keep the focus
  button.addEventListener("click", () => {
    if (target === editor) { editor.replaceSelection(symbol); editor.focus(); }
    else { input.setRangeText(symbol, input.selectionStart, input.selectionEnd, "end"); input.focus(); }
  });
  document.querySelector(".symbols").append(button);
}

/* ---- transcript ------------------------------------------------------ */

let block = null; // the open marker block: { name, element }
let held = "";    // an escape sequence cut at the end of a chunk

function append(node) {
  const follow = output.scrollHeight - output.scrollTop - output.clientHeight < 40;
  output.append(node);
  while (output.childNodes.length > MAX_NODES) output.firstChild.remove();
  if (follow) output.scrollTop = output.scrollHeight;
}

function line(className, text) {
  const last = output.lastChild?.textContent;
  if (last && !last.endsWith("\n") && !(output.lastChild instanceof HTMLDetailsElement)) append(document.createTextNode("\n"));
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text + "\n";
  append(element);
}

function openBlock(name) {
  if (name === "code") {
    const details = document.createElement("details");
    details.open = showCode.checked;
    details.innerHTML = "<summary>Generated Racket</summary><pre></pre>";
    append(details);
    block = { name, element: details.lastChild };
  } else {
    const span = document.createElement("span");
    span.className = name;
    append(span);
    block = { name, element: span };
  }
}

function text(chunk) {
  if (!chunk) return;
  if (!block) return append(document.createTextNode(chunk));
  const follow = output.scrollHeight - output.scrollTop - output.clientHeight < 40;
  block.element.append(block.element.textContent ? chunk : chunk.replace(/^\n+/, ""));
  if (follow) output.scrollTop = output.scrollHeight;
}

// The markers are described in layer/scheme-plus-web/session.rkt.
function receive(chunk) {
  chunk = held + chunk;
  held = "";
  const escape = chunk.lastIndexOf("\x1b");
  if (escape >= 0 && /^\x1b(\](s(p(;[^\x07]*)?)?)?|\[[\d;?]*)?$/.test(chunk.slice(escape))) {
    held = chunk.slice(escape);
    chunk = chunk.slice(0, escape);
  }
  let at = 0;
  for (const match of chunk.matchAll(/\x1b\]sp;(\/?)(\w+)\x07|\x1b\[[\d;?]*[ -/]*[@-~]/g)) {
    text(chunk.slice(at, match.index));
    at = match.index + match[0].length;
    if (!match[2]) continue; // a color code of a terminal
    if (match[2] === "prompt") { block = null; promptReady(); }
    else if (match[1]) block = null;
    else openBlock(match[2]);
  }
  text(chunk.slice(at));
}

function drawCanvas({ w, h, pixels }) {
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Drawing, ${w} by ${h} pixels`);
  canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
  append(canvas);
}

/* ---- process --------------------------------------------------------- */

let racket = null;
let state = "loading"; // loading | ready | running | input | error
let fresh = true;      // nothing has been evaluated yet in this process
let prompted = false;  // this process has shown its prompt
let queued = null;     // [command, text] waiting for the prompt
let plot = "";         // the library plot in this process: "" (not there) | "loading" | "there"
let suggestion = "{3 · (2 + 1)}"; // the example shown in the empty prompt , until something is typed there

const STATUS = { ready: "Ready", running: "Running", input: "Waiting for your input", error: "Stopped" };

function setState(next, label = STATUS[next]) {
  state = next;
  $("status").dataset.state = next;
  if ($("status").textContent !== label) $("status").textContent = label;
  $("stop").disabled = !(next === "running" || next === "input");
  $("prompt-sign").textContent = next === "input" ? "?" : ">";
  input.placeholder = next === "input" ? "The program reads this line" : suggestion || "An expression, then Enter";
}

function start() {
  racket?.terminate();
  held = ""; block = null; fresh = true; prompted = false; plot = "";
  setState("loading", "Starting");
  const progress = $("progress");
  progress.classList.remove("done");
  progress.firstElementChild.style.transform = "scaleX(0)";
  const loaded = {};
  racket = new RacketProcess({
    argv: ["-S", "/scheme-plus", "-l", "racket/base", "-l", "scheme-plus-web/session"],
    onProgress({ label, loaded: bytes, total }) {
      if (label === "plot") return setState("running", `Loading plot ${Math.floor((100 * bytes) / total)}%`);
      loaded[label] = bytes / total;
      const share = (0.85 * (loaded.Racket || 0) + 0.15 * (loaded["scheme-plus"] || 0));
      progress.firstElementChild.style.transform = `scaleX(${share})`;
      if (state === "loading") setState("loading", share < 1 ? `Loading Racket ${Math.floor(share * 100)}%` : "Starting");
    },
    onOutput: receive,
    onCanvas: drawCanvas,
    onTick() {
      if (plot === "loading") return;
      if (state === "running" && racket.waiting) {
        setState("input");
        if (!editor.hasFocus()) input.focus();
      }
      else if (state === "input" && !racket.waiting) setState("running");
    },
    onUnmounted(reason) {
      line("error", `The library plot could not be loaded (${reason}).`);
      queued = null;
      start();
    },
    onExit(code) {
      if (!prompted) return fail(`exit code ${code} before the first prompt`); // never restart in a loop
      line("note", `The program ended the Racket process (code ${code}). A new one is starting.`);
      start();
    },
    onAbort: fail,
  });
}

function fail(reason) {
  line("error", `Racket stopped: ${reason}`);
  line("note", "Press Run to start it again.");
  queued = null; racket = null;
  setState("error");
}

function send(command, body) {
  fresh = false;
  setState("running");
  if (!plot && needsPlot(body)) { // Racket waits for the end of its files, then shows its prompt again
    plot = "loading";
    queued = [command, body];
    [command, body] = ["wait", PLOT_END];
    racket.mount(PLOT);
  }
  // The size counts characters (code points), as read-string does.
  racket.send(`${command} ${[...body].length}\n${body}`);
}

function promptReady() {
  if (plot === "loading") plot = "there";
  prompted = true;
  $("progress").classList.add("done");
  setState("ready");
  if (queued) { const [command, body] = queued; queued = null; send(command, body); }
}

function run() {
  output.replaceChildren();
  const program = ["run", editor.getValue().replaceAll("\r\n", "\n")];
  // As in DrRacket, each Run has a new Racket: no definition or overload is left from before.
  if (!racket || !fresh) start();
  if (state === "ready") send(...program);
  else queued = program;
}

/* ---- prompt ---------------------------------------------------------- */

const history = [];
let position = 0;

function takeSuggestion() { // the example in grey becomes a text that can be edited
  input.value = suggestion;
  input.setSelectionRange(suggestion.length, suggestion.length);
  fitInput();
}

function submit() {
  if (!input.value && suggestion && (state === "ready" || state === "loading") && !queued) takeSuggestion();
  const value = input.value;
  if (state === "input") {
    const typed = document.createElement("span"); // on the line of the question
    typed.className = "typed";
    typed.textContent = value + "\n";
    append(typed);
    racket.send(value + "\n");
  } else {
    if (!value.trim() || state === "running" || state === "error" || queued) return;
    line("typed", "> " + value);
    if (state === "ready") send("eval", value);
    else queued = ["eval", value];
  }
  if (value.trim()) {
    if (history.at(-1) !== value) history.push(value);
    suggestion = "";
  }
  position = history.length;
  input.value = "";
  fitInput();
}

function fitInput() {
  input.style.height = "auto";
  input.style.height = input.scrollHeight + "px";
}

function recall(step) {
  const next = position + step;
  if (next < 0 || next > history.length) return;
  position = next;
  input.value = history[position] ?? "";
  fitInput();
}

input.addEventListener("input", fitInput);
input.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submit(); }
  else if (!input.value && suggestion && state !== "input" && /^(Arrow|End$|Home$)/.test(event.key)) { event.preventDefault(); takeSuggestion(); }
  else if (event.key === "ArrowUp" && !input.value.slice(0, input.selectionStart).includes("\n")) { event.preventDefault(); recall(-1); }
  else if (event.key === "ArrowDown" && !input.value.slice(input.selectionEnd).includes("\n")) { event.preventDefault(); recall(1); }
});
$("prompt").addEventListener("submit", (event) => { event.preventDefault(); submit(); });
$("run").addEventListener("click", run);
$("stop").addEventListener("click", () => { line("note", "Stopped. The definitions are gone, press Run to load them again."); queued = null; start(); });
showCode.addEventListener("change", () => {
  for (const details of output.querySelectorAll("details")) details.open = showCode.checked;
});

/* ---- examples and links ---------------------------------------------- */

const select = $("example");
let loadedText = "";

function load(text) { editor.setValue(text); editor.clearHistory(); loadedText = editor.getValue(); }

const toBase64 = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const fromBase64 = (code) => new TextDecoder().decode(Uint8Array.from(atob(code.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)));

async function loadExample(file) {
  const response = await fetch("./examples/" + encodeURIComponent(file), { cache: "no-cache" }) /* asks if it has changed */;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  load(await response.text());
}

let chosen = "";
select.addEventListener("change", async () => {
  if (editor.getValue() !== loadedText && !confirm("Replace your program with this example?")) { select.value = chosen; return; }
  try {
    await loadExample(select.value);
    chosen = select.value;
    window.history.replaceState(null, "", location.pathname);
  } catch (error) {
    select.value = chosen;
    line("error", `The example could not be loaded (${error.message}).`);
  }
});

$("share").addEventListener("click", async () => {
  const url = `${location.origin}${location.pathname}#code=${toBase64(editor.getValue())}`;
  window.history.replaceState(null, "", url);
  let label = "Copied";
  try { await navigator.clipboard.writeText(url); } catch { label = "Link is in the address bar"; }
  $("share").textContent = label;
  setTimeout(() => ($("share").textContent = "Copy link"), 2000);
});

async function loadFirstProgram() {
  const examples = await (await fetch("./examples/index.json", { cache: "no-cache" })).json();
  select.append(...examples.map(({ file, title }) => new Option(title, file)));
  const shared = /^#code=([\w-]+)$/.exec(location.hash);
  if (shared) {
    try {
      load(fromBase64(shared[1])); // shown, never run by itself
      select.prepend(new Option("Shared program", "", true, true));
      select.options[0].disabled = true;
      return;
    } catch { line("error", "The program in this link could not be read."); }
  }
  chosen = examples[0].file;
  await loadExample(chosen);
}

/* ---- start ----------------------------------------------------------- */

fitInput();
loadFirstProgram().catch((error) => line("error", `The examples could not be loaded (${error.message}).`));
if (globalThis.crossOriginIsolated) {
  line("note", "A Scheme+ prompt is starting below. Run loads the definitions into it.");
  start();
} else notIsolated.then(() => { // see isolate.js , that reloads the page
  setState("error", "Not available");
  $("run").disabled = true;
  line("error", "This browser did not isolate the page, and Racket needs shared memory. Open the site in its own tab, in a recent version of Chrome, Edge, Firefox or Safari (not in a private window).");
});
