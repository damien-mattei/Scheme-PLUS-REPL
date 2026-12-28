#lang reader SRFI-105

;; The library plot of Racket : a curve and a surface , change the formulas and press Run.
;; It is downloaded the first time that a program requires it (22 MB).

(require Scheme+ plot)

;; ---- a curve : a damped oscillator , and its envelope ----

(define (envelope x) {(exp (- x / 10.0)) / 1.7})
(define (oscillator x) {(sin x) · (envelope x)})

{samples ⥆ (build-list 19 (λ (k)
                            {x ⥆ k - 7}
                            (vector x (oscillator x))))}

(plot (list (axes)
            (function envelope #:color "gray" #:style 'long-dash)
            (function (λ (x) (- (envelope x))) #:color "gray" #:style 'long-dash)
            (function oscillator #:color "royalblue" #:width 2 #:label "oscillator")
            (points samples #:color "firebrick" #:sym 'fullcircle #:label "samples"))
      #:x-min -7 #:x-max 11
      #:width 540 #:height 320
      #:title "Harmonic oscillator")

;; ---- a surface : a wave , weaker far from the centre ----

(define (wave x y)
  {r ⥆ (√ {x ² + y ²})}
  {(cos {2 · r}) · (exp (- r / 3.0))})

(plot3d (surface3d wave -4 4 -4 4 #:samples 31 #:color "skyblue")
        #:width 540 #:height 420
        #:title "cos(2r) exp(-r/3)")

;; At the prompt , other formulas :
;;   (plot (function sin -7 7))
;;   (plot (polar (λ (t) {1 + (cos {5 · t})})))
