#!/usr/bin/env bash
set -euo pipefail
# Only enable loopback in the transient namespace. Drop privileges before testing.
sudo unshare --net -- sh -ec '
  ip link set lo up
  exec runuser -u "$1" -- bash ci/native.sh "$2"
' sh "$(id -un)" "$1"
