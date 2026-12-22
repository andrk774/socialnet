#!/usr/bin/env bash
# Exercise the real local OCR, speech recognition and caption translation paths.
# Never use an inherited database URL: the HTTP tests reset their test schema.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
: "${SOCIAL_TRANSLATION_DIR:?Set SOCIAL_TRANSLATION_DIR to the installed EN-RU pack}"
: "${SOCIAL_SUMMARY_WHISPER_MODEL:?Set SOCIAL_SUMMARY_WHISPER_MODEL to a local Whisper model}"
for cmd in ffmpeg tesseract whisper-cli node go initdb pg_ctl; do
  command -v "$cmd" >/dev/null || { echo "Missing $cmd" >&2; exit 1; }
done
export SOCIAL_TRANSLATION_DIR="$(realpath "$SOCIAL_TRANSLATION_DIR")"
export SOCIAL_SUMMARY_WHISPER_MODEL="$(realpath "$SOCIAL_SUMMARY_WHISPER_MODEL")"
test -s "$SOCIAL_SUMMARY_WHISPER_MODEL"
manifest=$PWD/internal/httpapi/translation.sha256
(cd "$SOCIAL_TRANSLATION_DIR" && sha256sum -c "$manifest")
langs=$(tesseract --list-langs)
for language in rus eng; do
  grep -qx "$language" <<<"$langs" || { echo "Missing Tesseract language $language" >&2; exit 1; }
done
tmp=$(mktemp -d "${TMPDIR:-/tmp}/sn-media.XXXXXXXX")
cleanup(){
  if [[ -f "$tmp/pg/postmaster.pid" ]]; then
    pg_ctl -D "$tmp/pg" -m fast -w stop || return 1
  fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
if [[ -n ${SOCIAL_TEST_SUMMARY_MP4:-} ]]; then
  SOCIAL_TEST_SUMMARY_MP4=$(realpath "$SOCIAL_TEST_SUMMARY_MP4")
else
  : "${SOCIAL_ASSISTANT_FIXTURES:?Set SOCIAL_ASSISTANT_FIXTURES or SOCIAL_TEST_SUMMARY_MP4}"
  # The generic sample.mp4 has a blank image and cannot test the OCR assertions.
  SOCIAL_TEST_SUMMARY_MP4="$tmp/mixed.mp4"
  ffmpeg -nostdin -v error -loop 1 -framerate 5 -i "$SOCIAL_ASSISTANT_FIXTURES/photo.png" \
    -i "$SOCIAL_ASSISTANT_FIXTURES/jfk.wav" -map 0:v:0 -map 1:a:0 -t 11 \
    -vf scale=1280:640 -pix_fmt yuv420p -c:v libx264 -threads 2 -c:a aac "$SOCIAL_TEST_SUMMARY_MP4"
fi
test -s "$SOCIAL_TEST_SUMMARY_MP4"
export SOCIAL_TEST_SUMMARY_MP4 TEST_LOCAL_CAPTIONS=1
initdb --auth-local=trust --auth-host=reject --username=qa --locale=C -E UTF8 -D "$tmp/pg" >"$tmp/init.log"
pg_ctl -D "$tmp/pg" -l "$tmp/pg.log" -o "-c listen_addresses='' -k $tmp -c shared_buffers=24MB" -w start
export TEST_DATABASE_URL="postgres://qa@/postgres?host=$tmp&sslmode=disable"
tests=(TranslationAsset RealCaptionTranslation SummaryMediaLocalFixture VideoSummaryLocalMedia)
pattern=$(IFS='|'; echo "${tests[*]}")
go test -count=1 -p 2 -v -timeout 6m ./internal/av ./internal/httpapi \
  -run "^Test($pattern)$" | tee "$tmp/results"
for name in "${tests[@]}"; do
  grep -q "^--- PASS: Test$name " "$tmp/results" || { echo "Not run: $name" >&2; exit 1; }
done
