#lang reader SRFI-110

;; Sweet-expressions (SRFI 110): the indentation replaces the outer parentheses,
;; and Scheme+ stays available in { }.

require Scheme+

define factorial(n)
  if {n ≤ 1}
    1
    {n * factorial{n - 1}}

define show(n)
  printf "~a! = ~a\n" n factorial(n)

for-each show '(1 5 10 20)
