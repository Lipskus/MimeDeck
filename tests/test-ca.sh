#!/usr/bin/env bash
set -euo pipefail
umask 077
bin="$(realpath "${1:?Podaj ścieżkę do Thunderbirda}")"
cd "$(dirname "$0")"
mkdir -p catest/{recipients,authorities}
bash fixtures/make.sh
(cd catest; bash mk.sh)
for script in ca.py caauto.py source.py https_source.py dav.py compose.py expiry.py; do
  (
    p=$(mktemp -d)
    printf '%s\n' 'user_pref("marionette.port", 28289);' 'user_pref("mailnews.start_page.enabled", false);' 'user_pref("app.update.auto", false);' > "$p/user.js"
    MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 "$bin" --headless --no-remote --profile "$p" --marionette --remote-allow-system-access >"$p/test.log" 2>&1 &
    pid=$!
    trap 'kill "$pid" || true; wait "$pid" || true; rm -rf -- "$p"' EXIT
    python3 "$script"
  )
done
