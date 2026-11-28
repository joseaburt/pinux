#!/bin/sh
export HTTPS_PROXY="$(printf %s "$HTTPS_PROXY" | sed 's/localhost/127.0.0.1/')" HTTP_PROXY="$(printf %s "$HTTP_PROXY" | sed 's/localhost/127.0.0.1/')" ALL_PROXY="$(printf %s "$ALL_PROXY" | sed 's/localhost/127.0.0.1/')"
export https_proxy="$HTTPS_PROXY" http_proxy="$HTTP_PROXY" all_proxy="$ALL_PROXY" CODEX_CA_CERTIFICATE=/etc/ssl/cert.pem
exec /Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex "$@"
