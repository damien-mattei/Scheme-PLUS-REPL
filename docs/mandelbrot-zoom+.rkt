#lang reader SRFI-105

;; The program of the page mandelbrot.html : it draws the Mandelbrot set , then it waits for the lines sent by the page ,
;; "x y size" , and answers each one with the drawing of this part of the complex plane.
;; Author: Damien Mattei

(require racket/draw
         web-repl/display-bm ; display-bm : sends a bitmap to the page
         Scheme+)

ANNOTATION-ON

{width ⥆ 540}
{height ⥆ 378}
{max-iterations ⥆ 256}

;; the number of iterations of z ← z ² + c before |z| > 2 , for the point c = cx + i·cy
(define (iterations cx cy max-n)
  (type flonum? cx cy)
  (type fixnum? max-n)
  {x ⥆ 0.0}
  {y ⥆ 0.0}
  {n ⥆ 0}
  (while {(n < max-n) and (x · x + y · y ≤ 4.0)}
    {x-next ⥆ x · x - y · y + cx}
    {y ← 2.0 · x · y + cy}
    {x ← x-next}
    {n ← n + 1})
  n)

;; the big cardioid and the disk on its left are in the set : no need to iterate for their points
(define (inside? cx cy)
  (type flonum? cx cy)
  {q ⥆ (cx - 0.25) · (cx - 0.25) + cy · cy}
  {(q · (q + cx - 0.25) ≤ 0.25 · cy · cy) or ((cx + 1.0) · (cx + 1.0) + cy · cy ≤ 0.0625)})

;; the color for n iterations : opacity , red , green , blue , from 0 to 255
(define (color n)
  {t ⥆ n / max-iterations} ; from 0 to 1 , 1 in the set (black)
  (bytes 255
         (exact-round {9 · (1 - t) · t ³ · 255})
         (exact-round {15 · (1 - t) ² · t ² · 255})
         (exact-round {8.5 · (1 - t) ³ · t · 255})))

{colors ⥆ (build-vector {max-iterations + 1} color)}

(define (mandelbrot x-center y-center size)
  {pixels ⥆ (make-bytes {4 · width · height})}
  {step ⥆ (exact->inexact size) / width}
  (for ({row ⥆ 0} {row < height} {row ← row + 1})
    {cy ⥆ y-center + (height / 2.0 - row) · step}
    (for ({column ⥆ 0} {column < width} {column ← column + 1})
      {cx ⥆ x-center + (column - width / 2.0) · step}
      {n ⥆ (max-iterations if (inside? cx cy) else (iterations cx cy max-iterations))}
      (bytes-copy! pixels {4 · (row · width + column)} {colors[n]})))
  {bitmap ⥆ (make-bitmap width height)}
  (send bitmap set-argb-pixels 0 0 width height pixels)
  bitmap)

(display-bm (mandelbrot -0.7 0.0 3.0))

{line ⥆ (read-line)}
(while (string? line)
  {numbers ⥆ (map string->number (string-split line))}
  (display-bm (apply mandelbrot numbers))
  {line ← (read-line)})
