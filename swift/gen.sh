#!/bin/sh
# Regenerates the typed props from the vocabulary manifest.
# HALYARD is the halyard binary, built from the core repository's go/cmd/halyard.
set -e
cd "$(dirname "$0")"
"${HALYARD:-halyard}" gen -swift Sources/HalyardComponents/Vocabulary.gen.swift -swift-name Components ../spec/manifest.json
