#lang reader SRFI-105

;; A big neural network , 10121 weights , learns a harmonic oscillator : the network and the
;; numbers of examples/racket/backpropagation-v4/ of Scheme+.
;; Author: Damien Mattei

;; IT IS SLOW HERE : at least a quarter of an hour , 22 seconds with Racket on a computer , because
;; in the browser Racket interprets a bytecode. The curve is drawn after each of the 14 steps ,
;; about one a minute : watch it learn , and press Stop when you want.

(require plot
         Scheme+)

ANNOTATION-ON

(type ℝ pi)
(type [(ℝ) procedure? ()] random)
(random-seed 7)

;; ---- matrices : vectors of vectors , with M[i j] and M · v ----

(struct matrix-vect (v))

(define (create-matrix-vect f lines columns)
  (matrix-vect (build-vector lines (λ (i) (build-vector columns (λ (j) (f i j)))))))

(define (dim-matrix-vect M)
  (type vector? v {v[]})
  {v ⥆ (matrix-vect-v M)}
  {lines ⥆ (vector-length v)}
  {columns ⥆ (vector-length v[0])}
  (values lines columns))

(define (matrix-vect-ref M i j)
  (type vector? v {v[]})
  (type ℕ i j)
  {v ⥆ (matrix-vect-v M)}
  {v[i][j]})

(define (matrix-vect-set! M i j x)
  (type vector? v {v[]})
  (type ℕ i j)
  {v ⥆ (matrix-vect-v M)}
  {v[i][j] ← x})

(overload-square-brackets (ℝ) matrix-vect-ref matrix-vect-set! (matrix-vect? number? number?))

(define (multiply-matrix-vector M v)
  {(lines columns) ⥆ (dim-matrix-vect M)}
  (type ℕ lines columns)
  (type vector? v rows {rows[]})
  (type ℝ {v[]} {rows[][]})
  {rows ⥆ (matrix-vect-v M)}
  (define (element i)
    (type ℕ i j)
    (type ℝ sum)
    {sum ⥆ 0.0}
    (for ({j ⥆ 0} {j < columns} {j ← j + 1})
      {sum ← sum + rows[i][j] * v[j]})
    sum)
  (build-vector lines element))

;; matrix · vector , and #(1.0) + #(0.2 0.3) that gives #(1.0 0.2 0.3)
(overload-operator · (only-in Scheme+/multiply ·) multiply-matrix-vector (matrix-vect? vector?))
(overload-operator + (vector?) vector-append (vector? vector?))

;; ---- activation functions and their derivatives ----

(define (σ z̃) ; sigmoid
  (type ℝ z̃)
  {1.0 / (1.0 + (exp (- z̃)))})

(define (der_σ z z̃)
  (type ℝ z)
  {z · (1.0 - z)})

(define (der_tanh z z̃)
  (type ℝ z)
  {1.0 - z ²})

(define (der_atan z z̃)
  (type ℝ z̃)
  {1.0 / (1.0 + z̃ ²)})

(define (uniform inf sup) ; a random number between inf and sup
  (type ℝ inf sup)
  {inf + (sup - inf) · (random)})

(define (uniform-dummy i j) (uniform -1.0 1.0)) ; for the initial weights

;; ---- the network ----

(define BackPropagationNetwork
  (class object%
    (super-new)

    (type #() nc)
    (type ℕ {nc[]} nbiter)
    (init-field (nc #(2 3 1)) ; the number of neurons of each layer
                (nbiter 10000)
                (ηₛ 1.0) ; the learning rate
                (activation_function_hidden_layer tanh)
                (activation_function_output_layer tanh)
                (activation_function_hidden_layer_derivative der_tanh)
                (activation_function_output_layer_derivative der_tanh))

    ;; for each layer : z̃ the inputs of the neurons , z their outputs , ᐁ the gradients
    (field (z (vector-map (λ (lg) (make-vector lg 0.0)) nc))
           (z̃ (vector-map (λ (lg) (make-vector lg 0.0)) nc))
           (ᐁ (vector-map (λ (lg) (make-vector lg 0.0)) nc))
           ;; M[n] : the weights between the layers n and n + 1 , column 0 is the bias
           (M (build-vector {(vector-length nc) - 1}
                            (λ (n) (create-matrix-vect uniform-dummy {nc[n + 1]} {nc[n] + 1})))))

    ;; forward propagation : gives the output of the network for the input x
    (define/public (forward_propagation x)
      (type vector? x z {z[]} z̃ {z̃[]} M)
      (type matrix-vect? {M[]})
      {z ⥆ (get-field z this)} ; a local variable is faster than a field of the class
      {z̃ ⥆ (get-field z̃ this)}
      {M ⥆ (get-field M this)}
      {last ⥆ vector-length(z) - 1}
      {z[0] ← x}
      (type ℕ i)
      (for ({i ⥆ 0} {i < last} {i ← i + 1})
        {z̃[i + 1] ← M[i] · (#(1.0) + z[i])} ; 1.0 in front , for the bias
        {activation ⥆ (activation_function_hidden_layer if {i + 1 < last}
                       else activation_function_output_layer)}
        {z[i + 1] ← vector-map(activation z̃[i + 1])})
      {z[last]})

    ;; the points (x , output of the network) for n + 1 values of x between inf and sup
    (define/public (DL-data-2D inf sup n)
      (build-list {n + 1}
                  (λ (k)
                    {x ⥆ inf + (sup - inf) · k / n}
                    {output ⥆ (forward_propagation (vector x))}
                    (vector x {output[0]}))))

    ;; learning : at each iteration one example , a pair (input . expected output)
    (define/public (train Lexamples)
      (type vector? Lexamples x y z {z[]} z̃ {z̃[]} M ᐁ {ᐁ[]})
      (type ℝ {y[]} {z[][]} {z̃[][]} {ᐁ[][]} sum)
      (type matrix-vect? {M[]})
      (type ((ℝ) procedure? (ℝ ℝ)) მzⳆმz̃)
      (type ℕ it i j k last ns ns1)
      {z ⥆ (get-field z this)}
      {z̃ ⥆ (get-field z̃ this)}
      {M ⥆ (get-field M this)}
      {ᐁ ⥆ (get-field ᐁ this)}
      {last ⥆ vector-length(z) - 1}
      {მzⳆმz̃ ⥆ activation_function_hidden_layer_derivative}
      {ip ⥆ 0} ; the index of the example

      (for ({it ⥆ 0} {it < nbiter} {it ← it + 1})
        (when {it % (quotient nbiter 5) = 0}
          (printf "it=~a\n" it))
        {x ⥆ (car Lexamples[ip])}
        {y ⥆ (cdr Lexamples[ip])}
        (forward_propagation x)

        ;; the errors of the output layer , then its weights
        {ns ⥆ vector-length(y)}
        (for ({k ⥆ 0} {k < ns} {k ← k + 1})
          {ᐁ[last][k] ← y[k] - z[last][k]})
        {update_weights(M[last - 1] ηₛ z[last - 1] z[last] z̃[last] ᐁ[last]
                                activation_function_output_layer_derivative)}

        ;; the gradients of the hidden layers , from the last to the first
        (for ({i ⥆ last - 1} {i > 0} {i ← i - 1})
          {ns ⥆ vector-length(z[i])}
          {ns1 ⥆ vector-length(z[i + 1])}
          (for ({j ⥆ 0} {j < ns} {j ← j + 1})
            {sum ⥆ 0.0}
            (for ({k ⥆ 0} {k < ns1} {k ← k + 1})
              {sum ← sum + მzⳆმz̃(z[i + 1][k] z̃[i + 1][k]) · M[i][k (j + 1)] · ᐁ[i + 1][k]})
            {ᐁ[i][j] ← sum})
          {update_weights(M[i - 1] ηₛ z[i - 1] z[i] z̃[i] ᐁ[i] მzⳆმz̃)})

        {ip ← (random (vector-length Lexamples))}))

    ;; modify the weights between two layers
    (define (update_weights M_i_o η z_input z_output z̃_output ᐁ_i_o მzⳆმz̃)
      (type matrix-vect? M_i_o)
      (type ℝ η)
      (type #(ℝ) z_input z_output z̃_output ᐁ_i_o)
      (type ((ℝ) procedure? (ℝ ℝ)) მzⳆმz̃)
      (type ℕ i j len_output len_input)
      {len_output ⥆ vector-length(z_output)}
      {len_input ⥆ vector-length(z_input)}
      (for ({j ⥆ 0} {j < len_output} {j ← j + 1})
        (for ({i ⥆ 0} {i < len_input} {i ← i + 1})
          {M_i_o[j (i + 1)] ← M_i_o[j (i + 1)]
                              + η · z_input[i] · მzⳆმz̃(z_output[j] z̃_output[j]) · ᐁ_i_o[j]})
        ;; the bias
        {M_i_o[j 0] ← M_i_o[j 0] + η · მzⳆმz̃(z_output[j] z̃_output[j]) · ᐁ_i_o[j]}))

    (define (rounded v) (vector-map (λ (x) {(round {x · 1000.0}) / 1000.0}) v))

    (define/public (test Lexamples)
      {err ⥆ 0.0}
      (type ℝ err e)
      (for ({ip ⥆ 0} {ip < (vector-length Lexamples)} {ip ← ip + 1})
        {input ⥆ (car Lexamples[ip])}
        {expected ⥆ (cdr Lexamples[ip])}
        {output ⥆ (forward_propagation input)}
        (printf "~a --> ~a : expected ~a\n" (rounded input) (rounded output) (rounded expected))
        {e ⥆ expected[0] - output[0]}
        {err ← err + e ²})
      (printf "Error on examples = ~a\n\n" {err * 0.5}))))

;; ---- learning the curve of a function f between inf and sup ----

(define (examples f inf sup n)
  (build-vector n (λ (i)
                    {x ⥆ (uniform inf sup)}
                    (cons (vector x) (vector (f x))))))

;; the function in blue , the network in red ; plot computes with exact numbers , f with floats
(define (draw net f inf sup)
  (plot (list (axes)
              (function (λ (x) (f (exact->inexact x))) inf sup #:color "royalblue" #:width 3 #:label "function")
              (points (send net DL-data-2D inf sup 60)
                      #:color "firebrick" #:sym 'fullcircle #:label "network"))
        #:width 540 #:height 300 #:y-min -1.2 #:y-max 1.2
        #:legend-anchor 'bottom-right))

;; n iterations with the learning rate η , a test on five new examples , the drawing
(define (learn net f inf sup n η)
  (set-field! nbiter net n)
  (set-field! ηₛ net η)
  (send net train (examples f inf sup 10000))
  (send net test (examples f inf sup 5))
  (draw net f inf sup))

(define (network layers) ; a new network for a curve
  (new BackPropagationNetwork (nc layers)
                              (activation_function_hidden_layer atan)
                              (activation_function_output_layer tanh)
                              (activation_function_hidden_layer_derivative der_atan)
                              (activation_function_output_layer_derivative der_tanh)))

;; ---- a harmonic oscillator , damped : sin(x) · e^(-x / 10) / 1.7 for x between -7 and 11 ----

(define (ho x)
  (type ℝ x)
  {(sin x) · (exp (- x / 10.0)) / 1.7})

{r5 ⥆ (network #(1 200 40 40 1))}

(define (learn-oscillator n η) (learn r5 ho -7.0 11.0 n η))

(for ({step ⥆ 1} {step ≤ 14} {step ← step + 1})
  (printf "################## step ~a of 14 ##################\n" step)
  ((current-print) (learn-oscillator 5000 0.01)))

;; After the last step , you can type this at the prompt , it takes about a minute :
;;   (learn-oscillator 5000 0.001)
;; The network goes on learning , with corrections 10 times smaller : the curve is about 3 times more precise.
