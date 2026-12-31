#!/bin/sh
# Builds the plugins with these ids: mise run build:plugin <id>...
set -e

for id in "$@"; do
  vp -C "plugins/$id" build --config ../../tools/build/plugin.config.ts
done
