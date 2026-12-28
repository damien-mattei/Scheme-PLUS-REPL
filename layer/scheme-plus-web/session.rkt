#lang racket/base
;; The Racket side of the Scheme+ web REPL (started by docs/app.js with
;; `racket -S /scheme-plus -l racket/base -l scheme-plus-web/session`).
;;
;; Input: frames written by the page on stdin
;;     run  <n>\n  followed by n characters : a program, as the Definitions of DrRacket
;;     eval <n>\n  followed by n characters : expressions typed at the prompt
;;     wait <n>\n  followed by n characters : a file, that the page is adding to the file system; the prompt
;;                 comes back when it is there. The thread that adds the files is blocked while Racket reads stdin.
;; While a program runs, stdin belongs to it (read-line ...), so the page only
;; sends frames when it has seen the `prompt` marker.
;;
;; Output: plain text, with zero-width markers ESC ] sp ; NAME BEL that tell the page
;; what the text is: `code` (what the Scheme+ reader generated), `value`, `error`,
;; `prompt`. A block ends with /NAME.

(require racket/port
         racket/class
         syntax/modread
         web-repl/display-bm)

(define program-path (string->path "/tmp/main.rkt"))

;; ---------------------------------------------------------------- markers

(define (mark name)
  (write-string (string-append "\e]sp;" name "\a"))
  (void))

(define (call-with-block name thunk)
  (dynamic-wind (lambda () (mark name)) thunk (lambda () (mark (string-append "/" name)))))

;; The readers SRFI 105 and SRFI 110 display the Racket code they generate. Collect it
;; and send it as one `code` block, so the page can show it apart from the output.
(define (call-with-reader-output thunk)
  (define generated (open-output-string))
  (dynamic-wind
   void
   (lambda () (parameterize ([current-output-port generated]) (thunk)))
   (lambda ()
     (define text (get-output-string generated))
     (unless (regexp-match? #px"^\\s*$" text)
       (call-with-block "code" (lambda () (write-string text)))))))

;; ---------------------------------------------------------------- printing

(define (bitmap-like? v)
  (and (object? v) (method-in-interface? 'get-argb-pixels (object-interface v))))

;; A pict can only exist if the program loaded the pict library, so the library is
;; never loaded here just to print a number.
(define (pict->bitmap-or-false v)
  (define (loaded name export)
    (and (module-declared? name #f) (dynamic-require name export)))
  (and (struct? v)
       (let ([convertible? (loaded 'pict/convert 'pict-convertible?)])
         (and convertible? (convertible? v)
              (let ([convert (dynamic-require 'pict/convert 'pict-convert)]
                    [inset (dynamic-require 'pict 'inset)]
                    [->bitmap (dynamic-require 'pict 'pict->bitmap)])
                (->bitmap (inset (convert v) 1)))))))

(define base-print (current-print))

(define (print-value v)
  (cond
    [(void? v) (void)]
    [(bitmap-like? v) (display-bm v)]
    [(pict->bitmap-or-false v) => display-bm]
    [else (call-with-block "value" (lambda () (base-print v)))])
  (flush-output))

(define base-error-display (error-display-handler))

;; An error raised by a reader is displayed while its output is still being collected,
;; so this always writes to the page itself.
(define page (current-output-port))

(define (display-error message exn)
  (flush-output (current-output-port))
  (parameterize ([current-output-port page]
                 [current-error-port page])
    (call-with-block "error" (lambda () (base-error-display message exn)))
    (flush-output)))

;; ---------------------------------------------------------------- the program

(define default-reader (current-read-interaction))
(define scheme+-reader #f) ; the REPL reader installed by SRFI-105

;; Run `thunk`; #t if it returned, #f if it raised an error (already displayed).
(define (completes? thunk)
  (call-with-continuation-prompt
   (lambda () (thunk) #t)
   (default-continuation-prompt-tag)
   (lambda _ #f)))

(define (read-program)
  (call-with-input-file program-path
    (lambda (in)
      (port-count-lines! in)
      (with-module-reading-parameterization
        (lambda ()
          (define form (read-syntax program-path in))
          (when (eof-object? form)
            (raise-user-error "The program is empty. Start it with: #lang reader SRFI-105"))
          (check-module-form form 'main program-path))))))

(define (run-program text)
  (call-with-output-file program-path #:exists 'truncate
    (lambda (out) (write-string text out)))
  ;; The prompt reads with the reader of the program.
  (current-read-interaction
   (if (regexp-match? #px"(?m:^\\s*#(?:lang\\s+reader|reader)\\s+(?:SRFI-105|curly-infix)\\b)" text)
       scheme+-reader
       default-reader))
  (parameterize ([current-load-relative-directory (string->path "/tmp/")])
    (define declaration (call-with-reader-output read-program))
    (parameterize ([current-module-declare-name (make-resolved-module-path program-path)]
                   ;; as DrRacket: a definition can be changed at the prompt
                   [compile-enforce-module-constants #f])
      (eval declaration))
    (dynamic-require program-path #f)
    (for ([name '(configure-runtime main)])
      (define sub `(submod ,program-path ,name))
      (when (module-declared? sub #t) (dynamic-require sub #f))))
  (current-namespace (module->namespace program-path)))

;; ---------------------------------------------------------------- the prompt

(define (evaluate text)
  (define in (open-input-string text))
  (port-count-lines! in)
  (let loop ()
    ;; One form at a time: a pragma or a declaration changes how the next one is read.
    (define form (call-with-reader-output (lambda () ((current-read-interaction) 'repl in))))
    (unless (eof-object? form)
      (call-with-values
       (lambda ()
         (eval (namespace-syntax-introduce
                (datum->syntax #f (cons '#%top-interaction form) form))))
       (lambda results (for-each (current-print) results)))
      (flush-output)
      (loop))))

(define (read-frame)
  (define header (read-line))
  (cond
    [(eof-object? header) (exit 0)]
    [(regexp-match #px"^(run|eval|wait) (\\d+)$" header)
     => (lambda (m)
          (define size (string->number (caddr m)))
          (values (cadr m) (if (zero? size) "" (read-string size))))]
    [else (read-frame)])) ; a line sent to a program that did not read it

(define (wait-for file)
  (unless (file-exists? file)
    (sleep 0.05)
    (wait-for file)))

(define (session)
  (file-stream-buffer-mode (current-output-port) 'line)
  (current-print print-value)
  (error-display-handler display-error)
  (error-print-context-length 0)
  ;; Before the first Run the prompt is already a Scheme+ one.
  (parameterize ([current-output-port (open-output-nowhere)])
    (namespace-require 'racket)
    (dynamic-require 'SRFI-105 #f)
    (namespace-require 'Scheme+))
  (set! scheme+-reader (current-read-interaction))
  (let loop ()
    (mark "prompt")
    (flush-output)
    (define-values (command text) (read-frame))
    (completes? (lambda ()
                  (case command
                    [("run") (run-program text)]
                    [("wait") (wait-for text)]
                    [else (evaluate text)])))
    (flush-output)
    (loop)))

(session)
