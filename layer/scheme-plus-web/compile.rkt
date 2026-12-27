#lang racket/base
;; Run by scripts/build-layer.mjs inside the WebAssembly Racket: compiles the modules
;; listed in /tmp/roots.txt, so that their .zo files fit that virtual machine.

(require compiler/cm
         racket/file
         (only-in racket/port open-output-nowhere))

(define compile-module (make-caching-managed-compile-zo))
(define failures 0)

(for ([path (file->lines "/tmp/roots.txt")])
  (define start (current-inexact-milliseconds))
  (with-handlers ([exn:fail? (lambda (e)
                               (set! failures (add1 failures))
                               (printf "FAILED ~a\n  ~a\n" path (exn-message e)))])
    (parameterize ([current-output-port (open-output-nowhere)])
      (compile-module path)))
  (define elapsed (- (current-inexact-milliseconds) start))
  (when (> elapsed 1000)
    (printf "~a s  ~a\n" (round (/ elapsed 1000)) path))
  (flush-output))

(printf "compiled, ~a failed\n" failures)
(flush-output)
(exit (if (zero? failures) 0 3))
