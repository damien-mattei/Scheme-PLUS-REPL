#lang reader SRFI-105

;; A quasi-periodic map of the plane, drawn in a bitmap with racket/draw:
;;   x' = a·x + y + d·x / (x ² + 1)     y' = -x
;; After examples/chaos/chaos+.rkt of Scheme+ by Damien Mattei.
;; A bitmap returned by an expression is displayed in the REPL.

(require racket/draw
         Scheme+)

{size ⥆ 420}
{bitmap ⥆ (make-bitmap size size)}
{dc ⥆ (new bitmap-dc% [bitmap bitmap])}
(send dc set-smoothing 'smoothed)
(send dc set-background "white")
(send dc clear)
(send dc set-pen "white" 0 'transparent)

;; draw an orbit of `points` points from (x0 , y0)
(define (draw-orbit p q d x0 y0 points unit color)
  {a ⥆ 2 * (cos (2 * pi * p / q))}
  {x ⥆ x0}
  {y ⥆ y0}
  (send dc set-brush color 'solid)
  (for ({i ⥆ 0} {i < points} {i ← i + 1})
    (send dc draw-ellipse {size / 2 + unit * x} {size / 2 - unit * y} 1.6 1.6)
    {x-next ⥆ a * x + y + d * x / (x ² + 1)}
    {y ← (- x)}
    {x ← x-next}))

(draw-orbit 1 5 0.6 1.0 0.5 1200 9.0 "firebrick")
(draw-orbit 1 5 0.6 4.0 1.0 1200 9.0 "darkorange")
(draw-orbit 1 5 0.6 8.0 2.0 1200 9.0 "seagreen")
(draw-orbit 1 5 0.6 12.5 3.0 1200 9.0 "royalblue")

bitmap
