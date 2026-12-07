#!/usr/bin/env bash
# Thin wrapper kept for existing instructions; the installer is install.js (cross-platform).
exec node "$(dirname "$0")/install.js" "$@"
