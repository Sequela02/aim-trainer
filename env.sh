# Source before `node build.mjs`: puts Accord and its solvers on the path.
# ACCORD_REPO is a built checkout of https://github.com/sequelcore/accord whose
# solvers scripts/install-solvers.sh installed.
if [ -z "$ACCORD_REPO" ]; then
  echo "env.sh: set ACCORD_REPO to a built checkout of sequelcore/accord" >&2
  return 1 2>/dev/null || exit 1
fi
export PATH="$ACCORD_REPO/target/debug:$PATH"
for f in "$ACCORD_REPO"/target/solvers/z3-*/*/bin/z3 "$ACCORD_REPO"/target/solvers/z3-*/*/bin/z3.exe; do [ -f "$f" ] && export ACCORD_Z3="$f"; done
for f in "$ACCORD_REPO"/target/solvers/cvc5-*/*/bin/cvc5 "$ACCORD_REPO"/target/solvers/cvc5-*/*/bin/cvc5.exe; do [ -f "$f" ] && export ACCORD_CVC5="$f"; done
