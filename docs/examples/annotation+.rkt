#lang reader SRFI-105

;; With ANNOTATION-ON the reader infers types and writes specialized operators.
;; Turn on "Show generated Racket" to see fl* , fl//fx and fx+ in place of * , / and +.

(require Scheme+)

ANNOTATION-ON

;; the integral of x ² between a and b , by the midpoint rule
(define (integral a b n)
  (type flonum? a b)
  (type fixnum? n)
  {h ⥆ (b - a) / n}
  {sum ⥆ 0.0}
  (for ({i ⥆ 0} {i < n} {i ← i + 1})
    {x ⥆ a + i * h + h / 2.0}
    {sum ← sum + x * x})
  {sum * h})

(printf "the integral of x ² from 0 to 3 is about ~a\n" (integral 0.0 3.0 2000))
