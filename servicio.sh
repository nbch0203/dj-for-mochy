#!/bin/sh
# Mantiene el DJ (y su MCP) en marcha sin Docker: Termux, udocker... Si se cae, vuelve a los 10 s.
cd "$(dirname "$0")" || exit 1
trap 'kill "$hijo" 2>/dev/null; exit 0' INT TERM
while :; do
  node --env-file=.env dj.js &
  hijo=$!
  wait "$hijo"
  echo "El DJ se ha parado; vuelve en 10 s" >&2
  sleep 10 &
  hijo=$!
  wait "$hijo"
done
