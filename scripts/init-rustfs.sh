#!/bin/sh
set -eu
umask 077

if [ "$RUSTFS_ACCESS_KEY" = "$MERCHEE_S3_ACCESS_KEY" ]; then
  echo "RustFS app and admin access keys must differ." >&2
  exit 1
fi

tmp=$(mktemp -d)
export XDG_CONFIG_HOME="$tmp/config"
policy=merchee-payment-proofs
probe="healthchecks/$(cat /proc/sys/kernel/random/uuid)"
cleanup() {
  rm -rf "$tmp"
}
trap cleanup EXIT

rc alias set --bucket-lookup path admin "$MERCHEE_S3_ENDPOINT" "$RUSTFS_ACCESS_KEY" "$RUSTFS_SECRET_KEY"
rc mb --ignore-existing "admin/$MERCHEE_S3_BUCKET"
rc anonymous set private "admin/$MERCHEE_S3_BUCKET"

jq -n --arg bucket "arn:aws:s3:::$MERCHEE_S3_BUCKET" '{
  Version: "2012-10-17",
  Statement: [
    {Effect: "Allow", Action: ["s3:ListBucket", "s3:GetBucketLocation"], Resource: [$bucket]},
    {Effect: "Allow", Action: ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
     Resource: [($bucket + "/proofs/*"), ($bucket + "/healthchecks/*")]}
  ]
}' > "$tmp/policy.json"
rc admin policy create admin "$policy" "$tmp/policy.json"
if ! rc admin user info admin "$MERCHEE_S3_ACCESS_KEY" >/dev/null 2>&1; then
  rc admin user add admin "$MERCHEE_S3_ACCESS_KEY" "$MERCHEE_S3_SECRET_KEY"
fi
rc admin policy attach admin "$policy" --user "$MERCHEE_S3_ACCESS_KEY"
rc alias set --bucket-lookup path app "$MERCHEE_S3_ENDPOINT" "$MERCHEE_S3_ACCESS_KEY" "$MERCHEE_S3_SECRET_KEY"

object="app/$MERCHEE_S3_BUCKET/$probe"
printf '%s\n' "$probe" > "$tmp/probe"
rc cp "$tmp/probe" "$object"
rc cp "$object" "$tmp/readback"
cmp "$tmp/probe" "$tmp/readback"
status=$(curl --silent --show-error --max-time 10 --output /dev/null --write-out '%{http_code}' \
  "$MERCHEE_S3_ENDPOINT/$MERCHEE_S3_BUCKET/$probe")
rc rm "$object"
case "$status" in
  403|404) ;;
  *) echo "RustFS anonymous probe returned HTTP $status." >&2; exit 1 ;;
esac
echo "RustFS bucket and application credentials verified."
