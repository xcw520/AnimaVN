import sys, json, base64, io, re
import soundfile as sf
from scipy.signal import resample_poly
from faster_whisper import WhisperModel
from pypinyin import lazy_pinyin
from difflib import SequenceMatcher
model = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=6, local_files_only=True)

def check(text, raw):
    a, sr = sf.read(io.BytesIO(raw), dtype='float32', always_2d=True)
    x = resample_poly(a.mean(axis=1), 16000, sr)
    segments, _ = model.transcribe(x, language="zh", beam_size=1, condition_on_previous_text=False)
    heard = ''.join(s.text for s in segments)
    def phones(s):
        return lazy_pinyin(re.sub(r'[^一-鿿]', '', s))
    src, dst = phones(text), phones(heard)
    diff = SequenceMatcher(None, src, dst, autojunk=False)
    worst = 0
    for op, i, j, k, l in diff.get_opcodes():
        if op == 'equal':
            continue
        delta = abs((j-i)-(l-k))
        if delta >= 2 or max(j-i,l-k) >= 4:
            worst = max(worst, delta, min(j-i,l-k))
    return [heard, worst, diff.ratio()]

for line in sys.stdin:
    try:
        text, data = json.loads(line)
        print(json.dumps(check(text, base64.b64decode(data))), flush=True)
    except Exception as exc:
        print(json.dumps({'error': str(exc)}), flush=True)
