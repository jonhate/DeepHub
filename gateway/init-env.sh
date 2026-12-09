#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
if [[ -e .env ]]; then echo '.env already exists; refusing to replace secrets' >&2; exit 1; fi
if [[ $# != 2 || ! "$1" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ || ! "$2" =~ ^calciumion/new-api(:v[0-9][A-Za-z0-9._-]*|@sha256:[a-f0-9]{64})$ ]]; then
  echo "Usage: bash init-env.sh https://YOUR-GATEWAY-HOST calciumion/new-api:REVIEWED_VERSION" >&2
  exit 2
fi
set -o noclobber
{
  printf 'DH_GATEWAY_ORIGIN=%s\nNEW_API_IMAGE=%s\nDH_GATEWAY_PORT=3300\n' "$1" "$2"
  for key in DB_PASSWORD REDIS_PASSWORD SESSION_SECRET; do
    printf '%s=%s\n' "$key" "$(openssl rand -hex 32)"
  done
} > .env
echo 'Created private .env; no services started.'
