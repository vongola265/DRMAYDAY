#!/bin/sh
set -eu
if [ -n "${MAYDAY_DATABASE_CA_BASE64:-}" ]; then
    umask 077
    printf '%s' "$MAYDAY_DATABASE_CA_BASE64" | base64 -d > /tmp/drmayday-supabase-ca.pem
fi
exec java -jar /app/app.jar "$@"
