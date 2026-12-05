#!/bin/bash
set -euo pipefail
umask 077
exec 9>/run/otklik-deploy.lock
flock -w 300 9
IFS= read -r sha
IFS= read -r sequence
IFS= read -r actor
IFS= read -r token
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$sequence" =~ ^[1-9][0-9]{0,9}$ && "$actor" =~ ^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$ && -n "$token" ]]
dir=/etc/otklik
repo=ghcr.io/soltanovv/vacancies
if [[ -f "$dir/release" ]]; then
  previous=$(awk -F= '$1=="SEQUENCE"{print $2}' "$dir/release")
  if (( sequence < previous )); then echo 'Superseded by a newer release'; exit 0; fi
fi
temp=$(mktemp -d /run/otklik-release.XXXXXXXX)
trap 'rm -f -- "$temp/auth.json" "$temp/old"; rmdir -- "$temp"' EXIT
printf '%s' "$token" | podman login --authfile "$temp/auth.json" -u "$actor" --password-stdin ghcr.io >/dev/null
unset token
podman pull --authfile "$temp/auth.json" "$repo:$sha" >/dev/null
image=$(podman image inspect "$repo:$sha" --format '{{.Id}}')
revision=$(podman image inspect "$image" --format '{{index .Labels "org.opencontainers.image.revision"}}')
[[ "$revision" == "$sha" ]]
if [[ -f "$dir/release" ]]; then cp "$dir/release" "$temp/old"; fi
printf 'IMAGE=%s\nRELEASE_SHA=%s\nSEQUENCE=%s\nAPP_UID=%s\nAPP_GID=%s\n' "$image" "$sha" "$sequence" "$(id -u otklik-app)" "$(id -g otklik-app)" > "$dir/release.new"
mv -f "$dir/release.new" "$dir/release"
if systemctl restart otklik.service; then
  for i in {1..35}; do
    if [[ "$(curl -fsS --max-time 2 http://127.0.0.1:3086/healthz 2>/dev/null || true)" == "$sha" ]]; then
      echo "Healthy release $sha"
      exit 0
    fi
    sleep 1
  done
fi
if [[ -f "$temp/old" ]]; then
  install -m 600 "$temp/old" "$dir/release"
  systemctl restart otklik.service
else
  systemctl stop otklik.service
  rm -f -- "$dir/release"
fi
echo 'Release failed health check' >&2
exit 1
