#lang racket/base
;; (require plot) in the browser : there is no racket/gui there , so plot and plot3d give a bitmap ,
;; that the page shows , and plot-snip , plot-frame , plot3d-snip and plot3d-frame do not exist.

(require plot/no-gui)

(provide (all-from-out plot/no-gui)
         (rename-out [plot-bitmap plot]
                     [plot3d-bitmap plot3d]))
