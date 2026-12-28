# Use Scheme+ in your own web site

A web page can run a program written in Scheme+ for Racket: it runs in the browser of the visitor, in a real Racket
compiled to WebAssembly. Your site stays a set of static files, there is nothing to install on a server.

Working example: [mandelbrot.html](docs/mandelbrot.html), with its program [mandelbrot-zoom+.rkt](docs/mandelbrot-zoom+.rkt).

## 1. Copy these files

From the directory `docs/` of this repository to the directory of your page:

| File | Role |
|---|---|
| `scheme-plus.js` | what your page calls: `runSchemePlus` |
| `racket-process.js`, `racket-worker.js` | start Racket in a worker and exchange text with it |
| `runtime/` | Racket CS compiled to WebAssembly |
| `layer/` | Scheme+ and its libraries, already compiled (`plot.*`, 22 MB, only if a program requires `plot` or `math`) |
| `isolate.js` | needed on hosts such as GitHub Pages, see 4 |
| `licenses/`, `licenses.html` | the licences of all these programs, see 6 |

## 2. Write the program

`program+.rkt`, a usual Scheme+ program: it displays text, and reads with `read-line` what the page sends.

```scheme
#lang reader SRFI-105

(require Scheme+)

(displayln "Give me a number.")
{line ⥆ (read-line)}
(while (string? line)
  {x ⥆ (string->number line)}
  (if x
      (printf "~a ² + 1 = ~a\n" x {x ² + 1})
      (displayln "This is not a number."))
  {line ← (read-line)})
```

## 3. Write the page

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>My page</title>
  <script src="./isolate.js"></script>
</head>
<body>
  <pre id="output"></pre>
  <form id="form"><input id="number"> <button>Send</button></form>

  <script type="module">
    import { runSchemePlus } from "./scheme-plus.js";

    const output = document.getElementById("output");
    const source = await (await fetch("./program+.rkt")).text();

    if (globalThis.crossOriginIsolated) { // else isolate.js is reloading the page
      const program = runSchemePlus(source, {
        onText: (text) => output.append(text),
        onFail: (reason) => output.append("Racket stopped: " + reason),
      });
      document.getElementById("form").addEventListener("submit", (event) => {
        event.preventDefault();
        program.send(document.getElementById("number").value + "\n"); // read by (read-line)
      });
    }
  </script>
</body>
</html>
```

The page and the program only exchange text and pictures:

| | In the page | In the program |
|---|---|---|
| page → program | `program.send("some text\n")` | `(read-line)` |
| program → page | `onText(text)` | `(displayln ...)`, `(printf ...)` |
| picture → page | `onImage(image)`, then `drawImage(canvas, image)` | `(display-bm bitmap)`, with `(require racket/draw web-repl/display-bm)` |

The program can not change the page directly: it sends a text, and your JavaScript decides what to do with it. The other
handlers are `onProgress({ label, loaded, total })` and `onEnd(exitCode)`; `program.terminate()` stops the program.

## 4. Publish

Try it first on your computer, with any static server (a page opened as a file `file://` can not work):

    python3 -m http.server

Then copy the directory to your host. Racket needs `SharedArrayBuffer`, that browsers only allow on pages served by
https (or localhost) with these two headers:

    Cross-Origin-Opener-Policy: same-origin
    Cross-Origin-Embedder-Policy: require-corp

- **Your host lets you set headers** (Netlify, Apache, nginx ...): send them for all the files. `isolate.js` then does nothing
  and can be removed.
- **It does not** (GitHub Pages): keep `isolate.js` in the same directory as the page, or above it. It is a service worker
  that adds the two headers; the page is reloaded once at the first visit. On GitHub Pages, add an empty file `.nojekyll`.

With these headers the page can only load files of your own site, or files of other sites that allow it (CORS or CORP).

## 5. Start faster

From its source, the program is converted and compiled at each visit. The page [compile.html](docs/compile.html) compiles it
once, in your browser, and downloads a file `program.zo`. Give this file in place of the source:

```js
const compiled = await (await fetch("./program.zo")).arrayBuffer();
const program = runSchemePlus(compiled, { ... });
```

A `.zo` file only works with the exact `runtime/` and `layer/` that compiled it: compile again when you update them.

## 6. Good to know

- **Size**: about 40 MB at the first visit, then most of it stays in the cache of the browser. Show a message while it loads.
- **Speed**: Racket is interpreted there (bytecode), much slower than Racket on a computer. The type annotation of Scheme+
  (`ANNOTATION-ON`) works.
- **One file**: `runSchemePlus` runs one program file. It can require Scheme+, `racket`, the SRFI, R6RS and R7RS libraries,
  `rackunit`, `racket/draw`, `pict`, `plot` and `math`; not `racket/gui`. `plot` gives a bitmap: `(display-bm (plot ...))`. For
  a compiled program that requires `plot` or `math`, add the option `plot: true` to `runSchemePlus`. To add packages, see `sources.lock.json` and
  [ARCHITECTURE.md](ARCHITECTURE.md).
- **Not in a frame**: the page can not be shown in an `<iframe>` of an ordinary site, because of the headers. Use a link.
- **Licences**: Scheme+ is under the GNU LGPL version 3 or later. Your program can have the licence you want. Say on your site
  that it uses Scheme+, and keep the licence files with it, see [licenses.html](docs/licenses.html). If you modify Scheme+,
  give the source of your version. If you only give the `.zo` file of your program, not its source, read section 4 of the LGPL.
- **A lighter way**: for small programs that change the page themselves, Scheme+ can also be compiled to JavaScript with
  RacketScript, with a part of Racket only:
  [examples](https://damien-mattei.github.io/Scheme-PLUS-for-Racket/racketscript/index.html).
