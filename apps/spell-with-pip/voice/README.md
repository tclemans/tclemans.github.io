# Pip's voice

Each `*.mp3` here is one line Pip says, named by a hash of its text (see `key()` in `../index.html`).
`clips.json` lists the clips that exist. Any line without a clip is read by the device's own voice.

They were recorded with [Kokoro](https://github.com/hexgrad/kokoro) (Apache-2.0), voice `af_heart`,
through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). To record new lines after adding
words or changing what Pip says, see `make_voice.py`. It only records lines that don't have a clip yet.
