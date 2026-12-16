# Kitten Rescue's voice

The game's recorded lines come in three speeds, one folder each (`slower/`, `slow/` and `normal/`),
matching the grown-up setting "Voice speed" (Slow is the default). In each folder they are packed into
`common.mp3`, `fish.mp3` (fish-catch scores) and `p5.mp3` to `p20.mp3` (the math problems, by their biggest number, so a game set to "numbers up to 10"
only loads `p5` and `p10`). `clips.json` maps a hash of each line's text (see `key()` in `../index.html`)
to its pack, byte offset and length. Any line without a clip is read by the device's own voice.

Lines that say the pet kitten's name are recorded for "Whiskers" and the kitten breed names. For any
other name the game plays a recorded line that says "your kitten" instead.

They were recorded with [Kokoro](https://github.com/hexgrad/kokoro) (Apache-2.0), voice `af_heart`,
through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). To record new lines after changing
what the game says, see `make_voice.py` (run it once per speed). It only records lines that don't have a clip yet.
