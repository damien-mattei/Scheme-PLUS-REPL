#lang reader SRFI-105

;; Overloaded operators and square brackets: + and * on vectors, M[i j] on a matrix.

(require Scheme+)

(define (add-vectors u v) (vector-map + u v))
(define (dot-product u v) (apply + (vector->list (vector-map * u v))))

(overload-operator + add-vectors (vector? vector?))
(overload-operator * dot-product (vector? vector?))

{u ⥆ (vector 1 2 3)}
{w ⥆ (vector 4 5 6)}

(printf "u + w = ~a\n" {u + w})
(printf "u * w = ~a\n" {u * w})

(struct matrix (rows))

(define (matrix-ref M i j)
  {rows ⥆ (matrix-rows M)}
  {rows[i][j]})

(define (matrix-set! M i j x)
  {rows ⥆ (matrix-rows M)}
  {rows[i][j] ← x})

(overload-square-brackets matrix-ref matrix-set! (matrix? number? number?))

{M ⥆ (matrix (vector (vector 1 2)
                     (vector 3 4)))}
{M[1 0] ← M[0 1] * 10}
(printf "trace = ~a , M[1 0] = ~a\n" {M[0 0] + M[1 1]} {M[1 0]})

;; > {u + w + u}
;; => '#(6 9 12)
;; > {M[1 0] / 5}
;; => 4
