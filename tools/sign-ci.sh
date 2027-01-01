#!/usr/bin/env bash
# Signs the firmware that CI built for a tag. Run it on the computer with the signing keys.
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage:
  tools/sign-ci.sh <tag> [--zips [dir]] [--key <file>]

Options:
  <tag>          firmware tag with a suffix, such as firmware-v0.0.2-dev
  --zips [dir]   use the zips you downloaded in the browser (default dir: .ci)
                 without it, the builds are downloaded with the GitHub CLI (gh)
  --key <file>   signing key, if it is not in keys/; repeat it for a second file

Examples:
  tools/sign-ci.sh firmware-v0.0.2-dev
  tools/sign-ci.sh firmware-v0.0.2-dev --zips
  tools/sign-ci.sh firmware-v0.0.2-dev --zips ~/Downloads --key /Volumes/USB/private.json

Keep the options in this order.
USAGE
}
die() { echo "$*" >&2; exit 1; }

cd "$(dirname "$0")/.."
tag="${1:-}"
case "$tag" in
  -h|--help) usage; exit 0 ;;
  firmware-v*-*) ;;
  *) usage >&2; exit 1 ;;
esac
shift
zips=""
if [ "${1:-}" = --zips ]; then
  shift; zips=.ci
  if [ $# -gt 0 ] && [[ "$1" != --* ]]; then zips="$1"; shift; fi
fi
version="${tag#firmware-v}"
commit="$(git rev-parse --verify "refs/tags/$tag^{commit}")"
short="${commit:0:7}"
upstream="$(git show "$commit:firmware/household/UPSTREAM" | sed -n 's/^MESHTASTIC_COMMIT=//p')"
ci=".ci/$tag"                      # unpacked builds
out="site/releases/ci-$short"      # signed releases
[ ! -e "$out" ] || die "$out exists."

# 1. Get the builds of this tag
rm -rf "$ci"
mkdir -p "$ci"
if [ -n "$zips" ]; then
  for zip in "$zips"/holdline-*.zip; do
    [ -e "$zip" ] || die "No holdline-*.zip in $zips."
    unzip -q "$zip" -d "$ci/$(basename "$zip" .zip)"
  done
else
  command -v gh >/dev/null || die "gh is not installed. Install it, or download the zips in the browser and use --zips."
  run="$(gh run list --workflow firmware.yml --branch "$tag" --commit "$commit" --status success --limit 1 --json databaseId --jq '.[0].databaseId // empty')"
  [ -n "$run" ] || die "No successful Firmware run for $tag."
  gh run download "$run" --dir "$ci"
fi

# 2. Check that they are what the tag says
count=0
for dir in "$ci"/holdline-*; do
  info="$dir/build-info.txt"
  sha="$(shasum -a 512 "$dir/firmware.bin" | cut -d' ' -f1)"
  factory="$(shasum -a 512 "$dir/firmware.factory.bin" | cut -d' ' -f1)"
  for line in "board=${dir##*/holdline-}" "version=$version" "holdline_commit=$commit" "sha512=$sha" "factory_sha512=$factory"; do
    grep -qxF "$line" "$info" || die "$dir: expected $line"
  done
  echo "${dir##*/holdline-}"
  echo "  firmware.bin          $sha"
  echo "  firmware.factory.bin  $factory"
  count=$((count + 1))
done
read -r -p "Sign these $count builds as $version? Type yes: " answer
[ "$answer" = yes ] || die "Nothing signed."

# 3. Sign (in reverse, because the last one signed is the first one on the website)
for dir in $(ls -dr "$ci"/holdline-*); do
  board="${dir##*/holdline-}"
  node tools/sign.mjs sign "$dir/firmware.bin" "$out/$board" \
    --factory "$dir/firmware.factory.bin" \
    --version "$version" --board "$board" --commit "$upstream" \
    --note "TEST release: CI build of Holdline commit $short (development root keys, not tested on hardware). Not for deployment." \
    --note-cs "TESTOVACÍ vydání: sestavení z CI pro commit Holdline $short (vývojové kořenové klíče, netestováno na hardwaru). Není určeno k nasazení." \
    --note-pl "Wydanie TESTOWE: kompilacja z CI dla commita Holdline $short (deweloperskie klucze główne, nietestowane na sprzęcie). Nie do wdrożenia." \
    "$@"
  cp "$dir/build-info.txt" "$out/$board/"
done
if grep -q "\"path\": \"${out#site/}/" site/releases.json; then
  echo "Done. Commit $out and site/releases.json."
else
  echo "One signature is still missing: see cosign in the README."
fi
