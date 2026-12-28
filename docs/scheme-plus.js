/* Scheme+ in any web page: runs a Scheme+ program, without the editor and the prompt of the demo.
 *
 *   import { runSchemePlus } from "./scheme-plus.js";
 *   const program = runSchemePlus(sourceOrCompiled, { onText, onImage, onProgress, onEnd, onFail });
 *   program.send("a line for (read-line)\n");
 *   program.terminate();
 *
 * sourceOrCompiled: the text of the program (#lang reader SRFI-105 ...), or its compiled file made by compile.html
 * onText(text)              what the program displays, errors included
 * onImage({ w, h, pixels }) a bitmap shown by (display-bm bitmap) of web-repl/display-bm
 * onProgress({ label, loaded, total }), onEnd(exitCode), onFail(reason)
 * plot: true                for a compiled program that requires plot or math (for a source, it is seen by itself)
 *
 * See USE-IN-YOUR-SITE.md. */
import { RacketProcess, PLOT, needsPlot } from "./racket-process.js";

const racket = (expression, more = []) => ["-S", "/scheme-plus", "-l", "racket/base", "-l", "racket/port", ...more, "-e", expression];

const layers = (plot) => ["./layer/scheme-plus", ...(plot ? [PLOT] : [])];

// From the source: the first dynamic-require only declares the module, so that what the reader of Scheme+ displays (the
// generated Racket code) is not sent to the page. The second one runs the program.
const RUN = `
  (let ((program (string->path "/app/main.rkt")))
    (file-stream-buffer-mode (current-output-port) 'line)
    (when (file-exists? program)
      (parameterize ((current-output-port (open-output-nowhere))) (dynamic-require program (void))))
    (dynamic-require program #f)
    (flush-output))`;

const COMPILE = `
  (parameterize ((current-output-port (open-output-nowhere))) (managed-compile-zo "/app/main.rkt"))`;

/** program: the source (a string), or the result of compileSchemePlus (an ArrayBuffer or Uint8Array). */
export function runSchemePlus(program, { onText, onImage, onProgress, onEnd, onFail, plot = false } = {}) {
  const files = typeof program === "string" ? { "/app/main.rkt": program } : { "/app/compiled/main_rkt.zo": new Uint8Array(program) };
  return new RacketProcess({
    argv: racket(RUN), files, layers: layers(plot || (typeof program === "string" && needsPlot(program))),
    onOutput: onText, onCanvas: onImage, onProgress, onExit: onEnd, onAbort: onFail,
  });
}

/** Compile a program: a promise of its bytes (a .zo file of Racket), that start faster than the source. */
export function compileSchemePlus(source) {
  return new Promise((resolve, reject) => {
    let text = "";
    new RacketProcess({
      argv: [...racket(COMPILE, ["-l", "compiler/cm"]), "-e", "(exit 0)"],
      files: { "/app/main.rkt": source }, collect: "/app", layers: layers(needsPlot(source)),
      onOutput: (chunk) => (text += chunk),
      onExit(code, files) {
        const compiled = files?.find((file) => file.path === "compiled/main_rkt.zo");
        if (compiled) resolve(compiled.bytes); else reject(new Error(text || `exit code ${code}`));
      },
      onAbort: (reason) => reject(new Error(reason)),
    });
  });
}

/** Draw an image of the program in a <canvas>. */
export function drawImage(canvas, { w, h, pixels }) {
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
}
