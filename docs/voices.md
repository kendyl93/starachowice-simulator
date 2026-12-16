# NPC voices

macOS on Apple Silicon. Needs node, ffmpeg and python3.12.

## One-time setup

1. `python3.12 -m venv .venv-voices`
2. `.venv-voices/bin/pip install chatterbox-tts mlx-whisper pyarrow==14.0.2 "setuptools<81"`
   (pyarrow stays below 15 because Chatterbox pins numpy 1.x; setuptools<81 because the watermarker imports pkg_resources.)
3. The first render downloads the Chatterbox and Whisper models (a few GB, Hugging Face cache) and Polish MLS shards into `scripts/voices/.cache` (gitignored).

## New or edited lines

1. Edit the text: a resident's `lines`/`shouts`/`shop` in `src/actors.ts`, `exchanges`/`annoyed` in `src/pedestrians.ts`, `chat`/`scooterChat` in `src/speech.ts`. Write numbers as words.
2. Acronyms or odd words: add a spoken form to `SAY` in `scripts/voices/render.py`.
3. Render: `.venv-voices/bin/python scripts/voices/render.py`. Renders missing clips only and deletes clips of removed lines.
4. Faster: run `--shard 0/2` and `--shard 1/2` in parallel. Sharded and `--voice N` runs skip the cleanup; a plain run afterwards does it.
5. About 2 clips a minute. A shared line is rendered in all 8 resident voices: one new shared line = 8 clips.
6. Lines printed with `CHECK: heard "…"`: Whisper heard something else. Listen; numbers and English words are often false alarms.
7. Redo a clip: delete `src/voices/<voice>-<hash>.mp3`, render again with `--seed 1` (2, 3…): the same seed gives the same take. Lines too short to say cleanly (like "Ej!") can get a spoken form in `WHOLE`.
8. Commit `src/voices/*.mp3`, then `node scripts/offline.mjs` and commit `Lubianka.html`.

## New voice or a resident's voice changed

1. `CAST` in `render.py` follows the order of `people` in `src/actors.ts`: (name, MLS shard, LibriVox speaker id, exaggeration). Shards: `dev`, `test`, `1_hours`.
2. Swap the speaker id, delete `src/voices/<N>-*.mp3`, render with `--voice N`.
3. `WET` = voices with the lisp and hoarse rasp (Kamil, 8).
4. New resident: add to `people` and to `CAST` at the same index.
5. Should they say shared lines too? Add them to `SHARED_VOICES` in `render.py` and to the same-sex `partner` table in `src/voices.ts`.
