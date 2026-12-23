#!/usr/bin/env bash
set -euo pipefail
bin=$(realpath "$1")
export MOZ_CRASHREPORTER_DISABLE=1
rc=0
run_case(){
  local name=$1
  shift
  if timeout 540 "$@" >"report/$name.log" 2>&1; then
    echo "PASS $name" | tee -a report/results.txt
  else
    echo "FAIL $name" | tee -a report/results.txt
    tail -n 12 "report/$name.log"
    rc=1
  fi
}
run_case integration bash tests/test-ca.sh "$bin"
for suite in languages certificate_matrix secure_mail performance; do
  run_case "$suite" python3 -u "tests/$suite.py" "$bin"
done
exit "$rc"
