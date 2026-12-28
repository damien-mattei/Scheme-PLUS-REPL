#lang racket/base
;; expand.rkt OUT < LINES : each line is  path TAB name ; writes the module in machine-independent form in OUT
(require racket/file racket/path racket/string syntax/modread)

(define out (vector-ref (current-command-line-arguments) 0))
(for ([line (in-lines)])
  (define-values (file name) (apply values (string-split line "\t")))
  (define path (string->path file))
  (define target (build-path out (regexp-replace #rx"([^/]+)[.]([a-z]+)$" name "compiled/\\1_\\2.zo")))
  (with-handlers ([void (lambda (e) (printf "FAILED ~a : ~a\n" name (if (exn? e) (exn-message e) e)))])
    (define code
      (parameterize ([current-namespace (make-base-empty-namespace)]
                     [current-load-relative-directory (path-only path)]
                     [current-module-declare-name (make-resolved-module-path path)]
                     [current-output-port (current-error-port)])
        (define form
          (call-with-input-file path
            (lambda (in)
              (port-count-lines! in)
              (with-module-reading-parameterization (lambda () (read-syntax path in))))))
        (define module (check-module-form form (string->symbol (path->string (path-replace-extension (file-name-from-path path) #""))) #f))
        ;; expanded for this machine , to use its compiled files , then compiled for none
        (define expanded (expand (namespace-syntax-introduce module)))
        (parameterize ([current-compile-target-machine #f]) (compile expanded))))
    (make-directory* (path-only target))
    (call-with-output-file target #:exists 'truncate (lambda (port) (write code port)))
    (printf "ok ~a\n" name))
  (flush-output))
