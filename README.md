# Scheme+ for Racket: REPL in the browser

**Try it: <https://damien-mattei.github.io/Scheme-PLUS-REPL/>**

An editor and a REPL for [Scheme+ for Racket](https://github.com/damien-mattei/Scheme-PLUS-for-Racket), in one web page.
The programs run in the visitor's browser: the site has no server code.

- **Definitions**: write a program, press Run (Ctrl/Cmd+Enter). It starts with `#lang reader SRFI-105`
  (or `SRFI-110`, `curly-infix`, `infix-sweet`, or any language of the image such as `#lang racket`).
- **Interactions**: a prompt in the namespace of the program. Before the first Run it is already a Scheme+ prompt.
  A program can also read a line from it (`read-line`), and bitmaps and picts are drawn in it.
- "Show generated Racket" opens the prefix code written by the Scheme+ reader.
- "Copy link" puts the program in the link itself; it is loaded, never run, when the link is opened.

**To run a Scheme+ program in your own web site, see [USE-IN-YOUR-SITE.md](USE-IN-YOUR-SITE.md).**

## Technology

- [racket-wasm](https://github.com/bradlord/racket-wasm-backend): Racket CS 9.2 compiled to WebAssembly.
- The "layer": Scheme+ 23.0, SRFI-105, SRFI-110, the SRFI, R6RS and R7RS libraries, rackunit, racket/draw and pict,
  compiled in advance for that WebAssembly Racket.
- Plain HTML, CSS and JavaScript, with CodeMirror 5. No bundler, no npm dependency.

The first visit downloads about 40 MB; the browser then keeps the biggest part. The libraries `plot` and `math`, 22 MB more,
are only downloaded by the programs that require them. It needs a recent browser, and does
not work in a private window of some of them.

`(require plot)` works: `plot` and `plot3d` give a bitmap, shown in the page (no mouse, no `plot-frame`). Not included:
`racket/gui`, `colors`, so the examples of Scheme+ that need them do not run.

## Run it locally

The site is the directory `docs/`, complete:

    npx serve docs       # any static web server works (python3 -m http.server -d docs too)

## Update Scheme+

Change the commit of `damien-mattei/Scheme-PLUS-for-Racket` in `sources.lock.json`, then:

    npm run runtime      # only if the commit of racket-wasm changed
    npm install --no-save playwright && npx playwright install chromium
    npm run layer        # compiles the layer (about 4 minutes the first time, then only what changed) and checks it

It needs Node.js 20 or later. Commit the two files of `docs/layer/`. `npm run check` only runs the checks: every program of `docs/examples/`
and a session at the prompt.

The files of `plot` and `math` (`docs/layer/plot.*`) do not depend on Scheme+: they only change with the runtime, see
[scripts/plot-layer/build.sh](scripts/plot-layer/build.sh).

## Licence

Scheme+ and this site: GNU LGPL version 3 or later, see [COPYING.LESSER](COPYING.LESSER) and [LICENSE](LICENSE). The other
programs that the site contains have their own licences: [licenses.html](docs/licenses.html).
