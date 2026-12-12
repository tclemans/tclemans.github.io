"""Records Pip's lines with the Kokoro text-to-speech model (Apache-2.0) and packs them.

Needs: pip install kokoro-onnx soundfile, ffmpeg, and the two model files from
https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
(kokoro-v1.0.int8.onnx and voices-v1.0.bin).

1. Get the list of lines from the game: open the page and save
     window.__pip.allLines().map(([t, p]) => [window.__pip.key(t), t, p])
   as lines.json (a list of [key, text, pack]).
2. python make_voice.py lines.json MODEL.onnx VOICES.bin WORK_DIR
   Each line is recorded once into WORK_DIR (kept between runs, so only new lines
   are recorded), then the clips are joined into common.mp3 and l0.mp3 to l4.mp3
   here, with clips.json saying where each clip starts and how long it is.
"""
import json, os, re, subprocess, sys, tempfile
import numpy as np
import soundfile as sf

VOICE, SPEED = 'af_heart', 0.92
HERE = os.path.dirname(os.path.abspath(__file__))

def key(text):  # 32-bit FNV-1a over code points, same as key() in index.html
    h = 0x811c9dc5
    for ch in text:
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xffffffff
    return '%08x' % h

def speech_spans(s, sr):
    """(start, end) sample spans of speech, split at pauses of 80 ms or more."""
    f = int(sr * .01)
    e = np.array([np.sqrt(np.mean(s[i * f:(i + 1) * f] ** 2)) for i in range(len(s) // f)])
    on = e > e.max() * 10 ** (-35 / 20)
    spans, i = [], 0
    while i < len(on):
        if on[i]:
            j = i
            while j < len(on) and on[j:j + 8].any():
                j += 1
            spans.append((i * f, j * f))
            i = j
        else:
            i += 1
    return spans

def lone_letter(kk, letter):
    """The model mangles a letter said on its own, so it says "Okay... B." and we keep the "B"."""
    for carrier in ('Okay... {}.', 'Here it is: {}.', 'Say it with me... {}.'):
        s, sr = kk.create(carrier.format(letter), voice=VOICE, speed=SPEED, lang='en-us')
        spans = speech_spans(s, sr)
        if len(spans) == 2:
            a, b = spans[1]
            a = max(0, a - int(sr * .03)); b = min(len(s), b + int(sr * .06))
            out = s[a:b].copy()
            fade = int(sr * .008)
            out[:fade] *= np.linspace(0, 1, fade); out[-fade:] *= np.linspace(1, 0, fade)
            return out, sr
    raise RuntimeError('could not cut out the letter ' + letter)

def record(lines, model, voices, work):
    todo = [(k, t) for k, t, _ in lines if not os.path.exists(os.path.join(work, k + '.mp3'))]
    if not todo:
        return
    from kokoro_onnx import Kokoro
    kk = Kokoro(model, voices)
    for n, (k, text) in enumerate(todo, 1):
        if re.fullmatch('[A-Z]', text):
            samples, sr = lone_letter(kk, text)
        else:
            samples, sr = kk.create(text, voice=VOICE, speed=SPEED, lang='en-us')
        with tempfile.NamedTemporaryFile(suffix='.wav') as w:
            sf.write(w.name, samples, sr)
            # trim silence at both ends; no ID3 tag or Xing frame, so clips can be joined
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', w.name, '-af',
                'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,apad=pad_dur=0.05',
                '-ac', '1', '-ar', '24000', '-b:a', '40k', '-map_metadata', '-1', '-id3v2_version', '0', '-write_xing', '0',
                os.path.join(work, k + '.mp3')], check=True)
        if n % 50 == 0:
            print(n, 'of', len(todo), 'recorded', flush=True)

def main(lines_path, model, voices, work):
    lines = json.load(open(lines_path))
    for k, t, _ in lines:
        assert key(t) == k, (t, k, key(t))
    os.makedirs(work, exist_ok=True)
    record(lines, model, voices, work)
    index, packs = {}, {}
    for k, _, p in lines:
        data = open(os.path.join(work, k + '.mp3'), 'rb').read()
        buf = packs.setdefault(p, bytearray())
        index[k] = [p, len(buf), len(data)]
        buf += data
    for p, buf in packs.items():
        open(os.path.join(HERE, p + '.mp3'), 'wb').write(buf)
        print(p, len(buf) // 1024, 'KB')
    json.dump(index, open(os.path.join(HERE, 'clips.json'), 'w'), separators=(',', ':'))
    print(len(index), 'clips in', len(packs), 'packs')

if __name__ == '__main__':
    main(*sys.argv[1:5])
