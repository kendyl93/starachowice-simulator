# Renders every game line with Chatterbox Multilingual (MIT) into src/voices/.
#
#   python3.12 -m venv .venv-voices
#   .venv-voices/bin/pip install chatterbox-tts mlx-whisper pyarrow==14.0.2 "setuptools<81"
#   .venv-voices/bin/python scripts/voices/render.py [--shard 0/2] [--voice 8] [--seed 1]
#
# Each voice clones a public-domain LibriVox reader from Multilingual
# LibriSpeech (CC BY 4.0). Only missing clips are rendered; Whisper listens to
# each take and a garbled one is retried with a new seed. Clips whose line no
# longer exists are deleted. Needs node and ffmpeg on PATH.
import argparse, collections, difflib, io, json, os, re, subprocess, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'scripts/voices/.cache'
OUT = ROOT / 'src/voices'
MLS = 'https://huggingface.co/datasets/facebook/multilingual_librispeech/resolve/main/polish/'

# Voice n is resident n in src/actors.ts; pedestrians borrow the voice of the
# resident whose body they wear. Kamil only voices his own lines, with a wet
# lisp and a hoarse rasp (WET). Piotr is a young lad's own voice: he is not in SHARED_VOICES.
CAST = [
    ('Pani Krysia', 'dev', '8502', 0.55),
    ('Pan Mirek', 'dev', '7775', 0.5),
    ('Wędkarz Zbyszek', 'test', '8758', 0.45),
    ('Ola', 'dev', '11295', 0.55),
    ('Pan Heniek', 'dev', '5090', 0.5),
    ('Pani Basia', 'test', '9860', 0.55),
    ('Bartek', 'test', '9098', 0.55),
    ('Pani Jadzia', 'test', '1889', 0.5),
    ('Kamil', '1_hours', '3553', 0.8),
    ('Piotr', '1_hours', '3283', 0.9),
]
SHARED_VOICES = range(8)
WET = {8}
# Quick, excitable delivery: a lower cfg_weight speeds the pacing up (Piotr).
LIVELY = {9}
# Whole lines too short for the model to say cleanly on their own.
WHOLE = {'Ej!': 'Eeej!'}
# Spoken the way a local would say it; the clip still keys on the written line.
SAY = {'TST': 'te es te', 'MAN': 'Man', 'GPS': 'gie pe es', 'Heroes': 'Hirołs', 'Jebus Cross': 'Dżebus Kros', 'Galaktyka 2': 'Galaktyka dwa', 'combo': 'kombo', 'HotA': 'Hota', 'iiidź': 'ii, idź'}


def fnv(text):
    h = 0x811C9DC5
    for b in text.encode():
        h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
    return f'{h:08x}'


def spoken(text, voice=0):
    text = WHOLE.get(text, text)
    for k, v in SAY.items():
        text = text.replace(k, v)
    return lisp(text) if voice in WET else text


def lisp(text):
    """Seplenienie: every hissing consonant goes soft and wet."""
    for a, b in [('sz', 'ś'), ('Sz', 'Ś'), ('cz', 'ć'), ('Cz', 'Ć'), ('rz', 'ź'), ('ż', 'ź'), ('Ż', 'Ź'), ('dz', 'dź')]:
        text = text.replace(a, b)
    for a, b, keep in [('s', 'ś', 'i'), ('z', 'ź', 'i'), ('c', 'ć', 'hi')]:
        text = re.sub(f'{a}(?![{keep}])', b, text)
        text = re.sub(f'{a.upper()}(?![{keep}])', b.upper(), text)
    return text


def rasp(wav, rate):
    """Hoarse: irregular vocal-fold flutter, breath riding the voice, mild overdrive."""
    import numpy as np, scipy.signal as sg, torch
    y = wav.squeeze().numpy().astype(np.float64)
    band = lambda lo, hi, x: sg.filtfilt(*sg.butter(2, [lo / (rate / 2), hi / (rate / 2)], 'band'), x)
    env = sg.filtfilt(*sg.butter(2, 30 / (rate / 2)), np.abs(sg.hilbert(y)))
    noise = np.random.default_rng(3).standard_normal((2, len(y)))
    flutter = band(25, 70, noise[0])
    y = y * (1 + 0.35 * flutter / (np.abs(flutter).max() + 1e-9))
    breath = band(1800, 7000, noise[1])
    y = y + 0.22 * breath * env / (breath.std() * 3)
    y = np.tanh(y * 3.5) / np.tanh(3.5)
    return torch.tensor(y / np.abs(y).max() * 0.9, dtype=torch.float32).unsqueeze(0)


def plain(text):
    return re.sub(r'[^\w ]', '', text.lower().replace('-', ' ')).split()


def score(heard, text, voice):
    return max(difflib.SequenceMatcher(None, plain(heard), plain(t)).ratio() for t in (text, spoken(text), spoken(text, voice)))


def reference(shard, speaker):
    """About 14 s of one reader: their longest utterances, back to back."""
    import numpy as np, soundfile as sf, pyarrow.parquet as pq
    path = CACHE / f'ref-{speaker}.wav'
    if path.exists():
        return path
    CACHE.mkdir(parents=True, exist_ok=True)
    parquet = CACHE / f'{shard}.parquet'
    if not parquet.exists():
        urllib.request.urlretrieve(MLS + f'{shard}-00000-of-00001.parquet', parquet)
    rows = [r for r in pq.read_table(parquet).to_pylist() if r['speaker_id'] == speaker]
    rows.sort(key=lambda r: -r['audio_duration'])
    pieces, rate = [], 16000
    for r in rows[:6]:
        y, rate = sf.read(io.BytesIO(r['audio']['bytes']))
        pieces.append(y if y.ndim == 1 else y.mean(1))
        if sum(map(len, pieces)) > rate * 12:
            break
    sf.write(path, np.concatenate(pieces)[: rate * 14], rate)
    return path


def jobs():
    lines = json.loads(subprocess.check_output(['node', 'scripts/voices/lines.mjs'], cwd=ROOT))
    out = collections.OrderedDict()
    for voice, resident in enumerate(lines['residents']):
        assert resident['name'] == CAST[voice][0], f'cast out of order at {resident["name"]}'
        for text in resident['lines']:
            out[f'{voice}-{fnv(text)}'] = (voice, text)
    for voice in SHARED_VOICES:
        for text in lines['shared']:
            out.setdefault(f'{voice}-{fnv(text)}', (voice, text))
    return out


def encode(wav, mp3):
    trim = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-af', f'{trim},loudnorm=I=-17:TP=-2:LRA=11,apad=pad_dur=0.08',
                    '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '40k', mp3], check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shard', default='0/1')
    ap.add_argument('--voice', type=int, help='only this voice')
    ap.add_argument('--seed', type=int, default=0, help='another set of takes, for re-rendering a bad clip')
    args = ap.parse_args()
    k, n = map(int, args.shard.split('/'))
    todo = jobs()
    OUT.mkdir(exist_ok=True)
    if args.voice is not None:
        todo = collections.OrderedDict((key, job) for key, job in todo.items() if job[0] == args.voice)
    elif n == 1:
        for stale in set(p.stem for p in OUT.glob('*.mp3')) - set(todo):
            (OUT / f'{stale}.mp3').unlink()
            print('removed', stale)
    missing = [key for key in todo if not (OUT / f'{key}.mp3').exists()][k::n]
    print(f'{len(todo)} clips, {len(missing)} to render in this shard', flush=True)
    if not missing:
        return
    import torch, torchaudio, mlx_whisper
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS
    model = ChatterboxMultilingualTTS.from_pretrained(device='mps' if torch.backends.mps.is_available() else 'cpu')
    refs = {v: str(reference(shard, spk)) for v, (_, shard, spk, _) in enumerate(CAST)}
    for i, key in enumerate(missing):
        voice, text = todo[key]
        emphatic = text.rstrip().endswith('!') and len(text) < 40
        best = None
        for attempt in range(4):
            torch.manual_seed(7 + attempt * 101 + args.seed * 1000)
            wav = model.generate(spoken(text, voice), language_id='pl', audio_prompt_path=refs[voice],
                                 exaggeration=min(0.9, CAST[voice][3] + (0.15 if emphatic else 0)),
                                 cfg_weight=0.4 if voice in WET else 0.3 if voice in LIVELY else 0.5)
            tmp = CACHE / f'{key}.wav'
            torchaudio.save(str(tmp), wav, model.sr)
            heard = mlx_whisper.transcribe(str(tmp), path_or_hf_repo='mlx-community/whisper-large-v3-turbo', language='pl')['text']
            s = score(heard, text, voice)
            # Overlong takes ramble or repeat; Polish runs about 14 characters a second.
            if wav.shape[-1] / model.sr > 2.5 + len(text) / 8:
                s -= 0.3
            if not best or s > best[0]:
                best = (s, tmp.read_bytes(), heard)
            if s >= 0.85:
                break
        tmp.write_bytes(best[1])
        if voice in WET:
            torchaudio.save(str(tmp), rasp(torchaudio.load(str(tmp))[0], model.sr), model.sr)
        encode(str(tmp), str(OUT / f'{key}.mp3'))
        tmp.unlink()
        flag = '' if best[0] >= 0.8 else f'  CHECK: heard "{best[2].strip()}"'
        print(f'{i + 1}/{len(missing)} [{voice}] {best[0]:.2f} x{attempt + 1} {text[:60]}{flag}', flush=True)


if __name__ == '__main__':
    main()
