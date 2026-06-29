#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHUNKS_DIR="${ROOT_DIR}/assets/audio/chunks"
INPUT_AUDIO="${1:-${DEMO_AUDIO_INPUT:-}}"
CHUNK_SECONDS="${CHUNK_SECONDS:-4}"

mkdir -p "${CHUNKS_DIR}"

if [[ -z "${INPUT_AUDIO}" ]]; then
  printf 'Created %s\n' "${CHUNKS_DIR}"
  printf 'Pass an input audio file or set DEMO_AUDIO_INPUT to split demo chunks.\n'
  exit 0
fi

if ! command -v ffmpeg >/dev/null 2>&1; then
  printf 'ffmpeg is required to prepare audio chunks.\n' >&2
  exit 1
fi

if [[ ! -f "${INPUT_AUDIO}" ]]; then
  printf 'Input audio file not found: %s\n' "${INPUT_AUDIO}" >&2
  exit 1
fi

rm -f "${CHUNKS_DIR}"/[0-9][0-9][0-9].wav

ffmpeg \
  -hide_banner \
  -loglevel error \
  -y \
  -i "${INPUT_AUDIO}" \
  -ac 1 \
  -ar 16000 \
  -f segment \
  -segment_time "${CHUNK_SECONDS}" \
  -segment_start_number 1 \
  -segment_format wav \
  -reset_timestamps 1 \
  "${CHUNKS_DIR}/%03d.wav"

printf 'Prepared audio chunks in %s\n' "${CHUNKS_DIR}"
