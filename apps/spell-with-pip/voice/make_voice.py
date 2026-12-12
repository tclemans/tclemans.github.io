"""Records Pip's lines as MP3 clips with the Kokoro text-to-speech model (Apache-2.0).

Needs: pip install kokoro-onnx soundfile, ffmpeg, and the two model files from
https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
(kokoro-v1.0.int8.onnx and voices-v1.0.bin).

Get the list of lines from the game: open the page and save
  window.__pip.allLines().map(t => [window.__pip.key(t), t])
as lines.json (a list of [key, text]). Then:
  python make_voice.py lines.json MODEL.onnx VOICES.bin
Only lines without a clip are recorded, so adding words only records the new ones.
"""
import json, os, subprocess, sys, tempfile
import soundfile as sf
from kokoro_onnx import Kokoro

VOICE, SPEED = 'af_heart', 0.92
HERE = os.path.dirname(os.path.abspath(__file__))

def key(text):  # 32-bit FNV-1a over code points, same as key() in index.html
    h = 0x811c9dc5
    for ch in text:
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xffffffff
    return '%08x' % h

def main(lines_path, model, voices):
    lines = json.load(open(lines_path))
    k = Kokoro(model, voices)
    done = 0
    for kk, text in lines:
        assert key(text) == kk, (text, kk, key(text))
        out = os.path.join(HERE, kk + '.mp3')
        if os.path.exists(out):
            continue
        samples, sr = k.create(text, voice=VOICE, speed=SPEED, lang='en-us')
        with tempfile.NamedTemporaryFile(suffix='.wav') as w:
            sf.write(w.name, samples, sr)
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', w.name, '-af',
                'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,apad=pad_dur=0.05',
                '-ac', '1', '-ar', '24000', '-b:a', '40k', out], check=True)
        done += 1
        if done % 50 == 0:
            print(done, 'recorded', flush=True)
    keys = sorted({kk for kk, _ in lines})
    json.dump(keys, open(os.path.join(HERE, 'clips.json'), 'w'), separators=(',', ':'))
    print('recorded', done, 'new clips;', len(keys), 'in clips.json')

if __name__ == '__main__':
    main(*sys.argv[1:4])
