#lang reader SRFI-105

;; A program that reads its input: answer in the box below the output.

(require Scheme+)

(display "Your number? ")
{answer ⥆ (string->number (read-line))}

(if answer
    (printf "~a ² + 1 = ~a\n" answer {answer ² + 1})
    (displayln "That is not a number."))
