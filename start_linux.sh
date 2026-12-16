#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ]; then
  echo "Run ./install_linux.sh first."
  exit 1
fi
exec .venv/bin/python panagenda.py --open-browser "$@"
