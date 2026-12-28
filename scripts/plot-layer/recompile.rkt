;; Run by recompile.mjs in the WebAssembly Racket , that has nothing but '#%kernel at hand : the files of
;; /scheme-plus/list.txt , machine-independent , are compiled for its virtual machine , in /out
(module recompile '#%kernel
  (#%require '#%paramz)
  ;; the names of the modules are resolved , but the modules are not loaded
  (define-values (standard) (current-module-name-resolver))
  (current-module-name-resolver
   (case-lambda [(name namespace) (standard name namespace)]
                [(path base stx load?) (standard path base stx #f)]))
  (define-values (make-directories)
    (lambda (file)
      (let-values ([(dir name dir?) (split-path file)])
        (if (directory-exists? dir)
            (void)
            (begin
              (let-values ([(above name dir?) (split-path dir)]) (make-directories (build-path above name)))
              (make-directory dir))))))
  (define-values (read-code)
    (lambda (file)
      (with-continuation-mark parameterization-key
        (extend-parameterization (continuation-mark-set-first #f parameterization-key) read-accept-compiled #t)
        (let-values ([(in) (open-input-file file)])
          (begin0 (read in) (close-input-port in))))))
  (define-values (loop)
    (lambda (list)
      (let-values ([(file) (read-line list)])
        (if (eof-object? file)
            (void)
            (let-values ([(code) (compiled-expression-recompile (read-code (string-append "/scheme-plus/files/" file)))]
                         [(target) (string-append "/out/" file)])
              (make-directories target)
              (let-values ([(out) (open-output-file target 'truncate)])
                (write code out)
                (close-output-port out))
              (loop list))))))
  (make-directory "/out")
  (loop (open-input-file "/scheme-plus/list.txt"))
  (exit 0))
