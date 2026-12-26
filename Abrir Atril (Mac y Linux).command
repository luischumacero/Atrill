#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v python3 >/dev/null; then echo "Falta Python 3. Instalalo desde https://www.python.org/downloads/ y vuelve a abrir este archivo."; read -r; exit 1; fi
exec python3 servidor.py
