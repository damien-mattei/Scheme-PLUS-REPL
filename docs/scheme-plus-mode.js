/* CodeMirror 5 mode for Scheme+ : Scheme tokens, infix operators, superscripts. */
(function () {
  "use strict";

  const keywords = new Set((
    "define define+ def def+ defun rec+ lambda lambda+ λ let let* letrec let-values define-values define-syntax " +
    "define-struct struct class new send if then else cond case when unless match and or begin set! require provide module " +
    "module+ for for* for/list for/fold for/vector for-each-in while do repeat break continue return return-rec quote declare " +
    "declare-literal type overload-operator overload-procedure overload-square-brackets overload-unary-operator " +
    "overload-existing-operator define-overload-operator ANNOTATION-ON ANNOTATION-OFF LOOPS-ON LOOPS-OFF"
  ).split(" "));
  const operators = new Set(
    "+ - * / = < > <= >= := =: :=> <- -> ← → <+ +> ⥆ ⥅ :+ +: <v v> ⇜ ⇝ ≠ <> ≤ ≥ ** % << >> & ∣ ^ · × ~ √ ∛ && ∣∣ ! :".split(" "));
  const delimiter = /[\s()[\]{}"';`,]/;

  CodeMirror.defineMode("scheme-plus", () => ({
    startState: () => ({ block: 0, string: false, open: [] }),
    copyState: (s) => ({ block: s.block, string: s.string, open: s.open.slice() }),

    token(stream, state) {
      if (state.block) {
        while (!stream.eol()) {
          if (stream.match("|#")) { if (--state.block === 0) break; }
          else if (stream.match("#|")) state.block++;
          else stream.next();
        }
        return "comment";
      }
      if (state.string) {
        for (let c; (c = stream.next()); ) {
          if (c === "\\") stream.next();
          else if (c === '"') { state.string = false; break; }
        }
        return "string";
      }
      if (stream.eatSpace()) return null;
      if (stream.match("#|")) { state.block = 1; return "comment"; }
      if (stream.match("#;")) return "comment";
      if (stream.match(/^#(lang|reader)\b/)) { stream.skipToEnd(); return "meta"; }
      if (stream.match(/^#\\(\w+|.)/u)) return "atom";

      const column = stream.column();
      const c = stream.next();
      if (c === ";") { stream.skipToEnd(); return "comment"; }
      if (c === '"') { state.string = true; return this.token(stream, state) || "string"; }
      if ("([{".includes(c)) { state.open.push(column); return "bracket"; }
      if (")]}".includes(c)) { state.open.pop(); return "bracket"; }
      if ("'`,".includes(c)) return null;
      stream.eatWhile((ch) => !delimiter.test(ch));
      const word = stream.current();
      if (/^[⁰¹²³⁴-⁹⁺⁻·⁽⁾ᵃ-ᵿⁱⁿˣʸ]+$/.test(word) && word !== "·") return "number";
      if (operators.has(word)) return "operator";
      if (/^(#[xbo])?[+-]?(\d|\.\d)[\w.+\-/]*$/.test(word)) return "number";
      if (/^#(t|f|true|false)$/.test(word)) return "atom";
      return keywords.has(word) ? "keyword" : "variable";
    },

    indent: (state) => (state.open.length ? state.open[state.open.length - 1] + 2 : 0),
    lineComment: ";;",
    blockCommentStart: "#|",
    blockCommentEnd: "|#",
    closeBrackets: '()[]{}""',
  }));
})();
