#!/bin/bash
set -euo pipefail

public_port="${PORT:-8080}"
case "$public_port" in
    ''|*[!0-9]*) echo 'PORT must be numeric.' >&2; exit 1 ;;
esac
if [ "$public_port" -eq 8081 ]; then
    echo 'PORT 8081 is reserved for the loopback origin.' >&2
    exit 1
fi
sed "s/__PUBLIC_PORT__/$public_port/g" /app/nginx.conf.template > /tmp/visordatos-nginx.conf
nginx -t -c /tmp/visordatos-nginx.conf

export ASPNETCORE_URLS=http://127.0.0.1:8081
dotnet /app/VisorDatosSIG.Web.dll &
web_pid=$!
nginx -c /tmp/visordatos-nginx.conf -g 'daemon off;' &
proxy_pid=$!
cleanup() { kill "$web_pid" "$proxy_pid" 2>/dev/null || true; }
trap cleanup EXIT INT TERM
wait -n "$web_pid" "$proxy_pid"
