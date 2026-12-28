#lang reader curly-infix ; SRFI-105

;; First steps in Scheme+ : infix expressions in { } , definitions with ⥆ ,
;; assignments with ← , [ ] for indexing. Prefix Scheme stays valid everywhere.

(require Scheme+)

(define (fib n)
  (if {n < 2}
      n
      {(fib {n - 1}) + (fib {n - 2})}))

{n ⥆ 15}
(printf "fib(~a) = ~a\n" n (fib n))

{v ⥆ (vector 10 20 30 40)}
{v[0] ← v[-1] + 2}
(printf "v = ~a\n" v)

{x ⥆ 3}
{x ² + 2 · x + 1}

;; The definitions are now at the prompt. Try:
;; > {(fib 10) + v[0]}
;; => 97
;; > {0 < x ≤ 3}
;; => #t
