#!/bin/sh
set -eu

DATA_DIR="${DIARY_DATA_DIR:-/data}"
BACKUP_DIR="${DIARY_BACKUP_DIR:-$DATA_DIR/backups}"

mkdir -p "$DATA_DIR" "$BACKUP_DIR"
chown -R node:node "$DATA_DIR"

exec gosu node "$@"
