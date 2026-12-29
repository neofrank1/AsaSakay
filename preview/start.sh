#!/bin/sh
set -eu
export PREVIEW_IP=${1:-127.0.0.1}
node --env-file=.env --input-type=module <<'JS'
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
const ip = process.env.PREVIEW_IP;
const local = Object.values(networkInterfaces()).flat().some((i) => i.address === ip);
if (!local || !isIPv4(ip) || !/^(127\.0\.0\.1$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) {
  throw new Error("Use localhost (127.0.0.1) or this machine's private LAN IPv4 address.");
}
if (process.env.DB_NAME === "asasakay_test") throw new Error("Keep synthetic data out of the phone preview.");
JS

test -s .next/BUILD_ID || { echo "Run npm run build first."; exit 1; }
umask 077
dir="$HOME/.local/state/asasakay/preview"
mkdir -p "$dir"
# Reuse the certificate only for this address and while it remains valid.
if ! openssl x509 -in "$dir/server.crt" -noout -checkend 3600 >/dev/null 2>&1 ||
   ! openssl verify -CAfile "$dir/phone.crt" -verify_ip "$PREVIEW_IP" "$dir/server.crt" >/dev/null 2>&1 ||
   [ ! -s "$dir/server.key" ]; then
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 7 \
    -subj "/CN=AsaSakay temporary phone preview" -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign" -keyout "$tmp/ca.key" -out "$dir/phone.crt"
  openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
    -subj "/CN=$PREVIEW_IP" -keyout "$dir/server.key" -out "$tmp/server.csr"
  printf 'subjectAltName=IP:%s\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\n' "$PREVIEW_IP" > "$tmp/extensions"
  openssl x509 -req -in "$tmp/server.csr" -CA "$dir/phone.crt" -CAkey "$tmp/ca.key" \
    -set_serial 1 -days 7 -extfile "$tmp/extensions" -out "$dir/server.crt"
  rm -f "$tmp/ca.key"
fi
docker compose -f docker-compose.yml -f preview/compose.yml up -d --force-recreate --no-deps commuter phone
url="https://$PREVIEW_IP:3443"
curl --noproxy '*' --cacert "$dir/phone.crt" --retry 12 --retry-all-errors --retry-delay 2 \
  --max-time 15 -fsS "$url/" -o /dev/null
echo "$url/"
echo "Phone trust certificate: $dir/phone.crt"
openssl x509 -in "$dir/phone.crt" -noout -enddate -fingerprint -sha256
