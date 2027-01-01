#!/usr/bin/env bash
# Builds ME.tex and puts the PDF where the website serves it.
set -euo pipefail
cd "$(dirname "$0")"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
"${TECTONIC:-tectonic}" --outdir "$out" ME.tex
pages="$(pdfinfo "$out/ME.pdf" | awk '/^Pages/ {print $2}')"
if [ "$pages" != 1 ]; then
  echo "The resume has $pages pages and must fit on one." >&2
  exit 1
fi
cp "$out/ME.pdf" ../public/ME.pdf
cp "$out/ME.pdf" ../public/resume.pdf
echo "Updated public/ME.pdf and public/resume.pdf"
