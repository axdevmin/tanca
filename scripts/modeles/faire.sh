#!/bin/sh
# Refait les pions de tous les modes (Blender : brew install --cask blender).
cd "$(dirname "$0")"
for f in ${@:-classique remparts hanami energies traversee constellations}; do
  "${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}" -b --factory-startup --python-exit-code 1 -P "$f.py" | grep -E "sommets|Ko$|Error|line" &
done
wait
