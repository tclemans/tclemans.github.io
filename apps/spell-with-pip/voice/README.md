# Pip's voice

Pip's 658 recorded lines are packed into `common.mp3` and one file per level (`l0.mp3` to `l4.mp3`).
`clips.json` maps a hash of each line's text (see `key()` in `../index.html`) to its pack, byte offset
and length. Any line without a clip is read by the device's own voice.

They were recorded with [Kokoro](https://github.com/hexgrad/kokoro) (Apache-2.0), voice `af_heart`,
through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). To record new lines after adding
words or changing what Pip says, see `make_voice.py`. It only records lines that don't have a clip yet.
