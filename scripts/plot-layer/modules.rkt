#lang racket/base
;; modules.rkt MODULE ... : all the modules that these need , at all phases , without those of the runtime and of
;; the layer scheme-plus ; writes needed.txt : path TAB name in the collections
(require racket/file racket/list racket/set)

(define (zo-of path)
  (define-values (dir name dir?) (split-path path))
  (build-path dir "compiled" (regexp-replace #rx"[.]([a-z]+)$" (path->string name) "_\\1.zo")))

(define (imports code) ; with the submodules
  (append (append-map cdr (module-compiled-imports code))
          (append-map imports (module-compiled-submodules code #t))
          (append-map imports (module-compiled-submodules code #f))))

(define seen (make-hash))
(define order '())
(define (visit path)
  (unless (hash-ref seen path #f)
    (hash-set! seen path #t)
    (define zo (zo-of path))
    (when (file-exists? zo)
      (define code (parameterize ([read-accept-compiled #t]) (call-with-input-file zo read)))
      (for ([import (imports code)])
        (define-values (name base) (module-path-index-split import))
        (define module (if (and (pair? name) (eq? (car name) 'submod))
                           (and (not (member (cadr name) '("." ".."))) (cadr name))
                           name))
        (when module
          (define resolved
            (resolved-module-path-name
             (module-path-index-resolve (module-path-index-join module (make-resolved-module-path path)))))
          (define file (if (pair? resolved) (car resolved) resolved))
          (when (path? file) (visit (simplify-path file))))))
    (set! order (cons path order))))

(for ([module (current-command-line-arguments)])
  (visit (simplify-path (resolved-module-path-name (module-path-index-resolve (module-path-index-join (string->symbol module) #f))))))

(define (collection-name path)
  (define s (path->string path))
  (cond [(regexp-match #rx"/collects/(.*)$" s) => cadr]
        [(regexp-match #rx"/pkgs/source-syntax/(.*)$" s) => (lambda (m) (string-append "syntax/" (cadr m)))]
        [(regexp-match #rx"/pkgs/[^/]+/(.*)$" s) => cadr]
        [else (error 'modules "not in a package: ~a" s)]))

(define there (list->set (append (file->lines "runtime-files.txt")
                                 (map (lambda (f) (string-append "/collects/" f)) (file->lines "layer-files.txt")))))
(define needed
  (for*/list ([path (reverse order)]
              [name (in-value (collection-name path))]
              #:unless (set-member? there (string-append "/collects/" (regexp-replace #rx"([^/]+)[.]([a-z]+)$" name "compiled/\\1_\\2.zo"))))
    (string-append (path->string path) "\t" name)))
(display-lines-to-file needed "needed.txt" #:exists 'truncate)
(printf "~a modules, ~a are not in the browser\n" (length order) (length needed))
