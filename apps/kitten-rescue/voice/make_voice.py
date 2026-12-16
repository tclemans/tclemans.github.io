"""Records Kitten Rescue's lines with the Kokoro text-to-speech model (Apache-2.0) and packs them.

Needs: pip install kokoro-onnx soundfile, ffmpeg, and the two model files from
https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
(kokoro-v1.0.int8.onnx and voices-v1.0.bin).

1. Get the list of lines from the game: open the page and save
     window.__kitten.allLines().map(([t, p]) => [window.__kitten.key(t), t, p])
   as lines.json (a list of [key, text, pack]).
2. python make_voice.py lines.json MODEL.onnx VOICES.bin WORK_DIR SPEED
   SPEED is one of the names in SPEEDS (the grown-up setting "Voice speed").
   Each line is recorded once into WORK_DIR/SPEED (kept between runs, so only new lines
   are recorded), then the clips are joined into one MP3 per pack in SPEED/ here,
   with SPEED/clips.json saying where each clip starts and how long it is.
   Run it once for each speed.
"""
import json, os, re, subprocess, sys, tempfile

VOICE = 'af_heart'
SPEEDS = {'slower': 0.66, 'slow': 0.78, 'normal': 0.92}
HERE = os.path.dirname(os.path.abspath(__file__))
WORDS = ('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen '
         'fifteen sixteen seventeen eighteen nineteen').split()
TENS = {2: 'twenty', 3: 'thirty', 4: 'forty', 5: 'fifty', 6: 'sixty', 7: 'seventy', 8: 'eighty', 9: 'ninety'}

def number(n):
    if n < 20:
        return WORDS[n]
    t, o = divmod(n, 10)
    return TENS[t] + ('-' + WORDS[o] if o else '')

# lines the model says better spelled another way
SAY = {'Hooray!': 'Hurray!'}

def spoken(text):
    """What the model reads: numbers as words, so it never has to guess how to say a digit."""
    text = SAY.get(text, text)
    return re.sub(r'\d+', lambda m: number(int(m.group())), text)

def key(text):  # 32-bit FNV-1a over code points, same as key() in index.html
    h = 0x811c9dc5
    for ch in text:
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xffffffff
    return '%08x' % h

def record(lines, model, voices, work, speed):
    todo = [(k, t) for k, t, _ in lines if not os.path.exists(os.path.join(work, k + '.mp3'))]
    if not todo:
        return
    import soundfile as sf
    from kokoro_onnx import Kokoro
    kk = Kokoro(model, voices)
    for n, (k, text) in enumerate(todo, 1):
        samples, sr = kk.create(spoken(text), voice=VOICE, speed=speed, lang='en-us')
        with tempfile.NamedTemporaryFile(suffix='.wav') as w:
            sf.write(w.name, samples, sr)
            # trim silence at both ends; no ID3 tag or Xing frame, so clips can be joined
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', w.name, '-af',
                'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,apad=pad_dur=0.05',
                '-ac', '1', '-ar', '24000', '-b:a', '40k', '-map_metadata', '-1', '-id3v2_version', '0', '-write_xing', '0',
                os.path.join(work, k + '.mp3')], check=True)
        if n % 50 == 0:
            print(n, 'of', len(todo), 'recorded', flush=True)

def main(lines_path, model, voices, work, speed_name):
    lines = json.load(open(lines_path))
    for k, t, _ in lines:
        assert key(t) == k, (t, k, key(t))
    work, out = os.path.join(work, speed_name), os.path.join(HERE, speed_name)
    os.makedirs(work, exist_ok=True)
    os.makedirs(out, exist_ok=True)
    record(lines, model, voices, work, SPEEDS[speed_name])
    index, packs = {}, {}
    for k, _, p in lines:
        data = open(os.path.join(work, k + '.mp3'), 'rb').read()
        buf = packs.setdefault(p, bytearray())
        index[k] = [p, len(buf), len(data)]
        buf += data
    for p, buf in packs.items():
        open(os.path.join(out, p + '.mp3'), 'wb').write(buf)
        print(p, len(buf) // 1024, 'KB')
    json.dump(index, open(os.path.join(out, 'clips.json'), 'w'), separators=(',', ':'))
    print(len(index), 'clips in', len(packs), 'packs')

if __name__ == '__main__':
    main(*sys.argv[1:6])
