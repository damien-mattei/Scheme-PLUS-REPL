#!/bin/bash
# build.sh RACKET WORK : regenerates docs/layer/plot.json and plot.data.gz , the libraries plot and math for the browser.
#   RACKET  an installation of Racket 9.3 or near , with plot , math and typed-racket (it is copied , not modified)
#   WORK    a new directory , 2 GB
# Only needed when the runtime changes in sources.lock.json , not after a release of Scheme+. About 10 minutes.
#
# plot and math are written in Typed Racket , too slow to compile in the browser. So :
#   1. a copy of Racket receives the files of collects/ of the runtime , where they differ
#   2. it expands the modules , in machine-independent form (expand.rkt)
#   3. the version written in the files is changed to the one of the runtime (version.py)
#   4. the WebAssembly Racket itself does the last step , for its virtual machine (recompile.mjs , recompile.rkt)
# Needs python3 , node , and playwright as scripts/build-layer.mjs.
set -e
H=$(cd "$(dirname "$0")" && pwd); D=$H/../../docs; RK=$(realpath "$1"); mkdir "$2"; cd "$2"; W=$PWD; J=${JOBS:-8}
export PLTADDONDIR=$W/addon
cp -r "$RK" rk; chmod -R u+w rk
python3 -I "$H/collects.py" "$D" rk .
R=$W/rk/bin/racket
# the contracts first , with the compilation manager that does not need them
"$R" -l racket/base -l compiler/private/cm-minimal -e '
(define compile (make-caching-managed-compile-zo))
(for ([file (list "raco/main.rkt" "racket/contract.rkt" "setup/parallel-build.rkt" "setup/parallel-do.rkt")])
  (compile (path->complete-path (build-path "rk/collects" file))))'
"$R" -l- raco make -j "$J" $("$R" -l racket/base -e '
(displayln (collection-file-path "no-gui.rkt" "plot"))
(displayln (collection-file-path "main.rkt" "math"))')
"$R" "$H/modules.rkt" plot/no-gui math
printf '%s\t%s\n' "$(realpath "$H/../../layer/plot/main.rkt")" plot/main.rkt >> needed.txt
mkdir parts; shuf needed.txt | split -n r/$((J * 5)) - parts/p
ls parts/* | xargs -P "$J" -I{} sh -c "'$R' '$H/expand.rkt' independent < {} > {}.log 2> {}.err"
if grep -h FAILED parts/*.log; then exit 1; fi
[ "$(cat parts/*.log | wc -l)" = "$(wc -l < needed.txt)" ]
python3 -I "$H/version.py" independent versioned "$(cat version.txt)"
node "$H/recompile.mjs" "$W" "$J"
