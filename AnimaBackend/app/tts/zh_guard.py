"""Local Mandarin dialogue check. Only change the performance on a clear mismatch."""
import asyncio
import base64
import io
import json
import logging
import os
import re
import subprocess
import wave
from dataclasses import replace
from pathlib import Path

from app.tts.cache import UnverifiedAudio

log = logging.getLogger(__name__)
python = Path(os.getenv("ANIMA_ASR_PYTHON", str(Path(__file__).resolve().parents[4] / "dania/venv/Scripts/python.exe")))
_worker = None
_lock = asyncio.Lock()


async def score(text, data):
    global _worker
    async with _lock:
        if _worker is None or _worker.returncode is not None:
            _worker = await asyncio.create_subprocess_exec(
                str(python), "-I", "-X", "utf8", "-u", str(Path(__file__).with_name("zh_asr_worker.py")),
                stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        try:
            async with asyncio.timeout(15):
                _worker.stdin.write(json.dumps([text, base64.b64encode(data).decode()]).encode() + b"\n")
                await _worker.stdin.drain()
                result = json.loads(await _worker.stdout.readline())
                if isinstance(result, dict):
                    raise ValueError(result["error"])
                return result[1:]
        except BaseException:
            proc, _worker = _worker, None
            if proc.returncode is None:
                proc.kill()
            await proc.wait()
            raise


def parts(text):
    chunks = []
    start = 0
    for m in re.finditer(r"…+|\.{3,}|——+", text):
        left, right = text[start:m.start()].strip(), text[m.end():].strip()
        if min(len(re.findall("[一-鿿]", s)) for s in (left, right)) < 3:
            continue
        pause = 0.34 if "—" in m.group() else (0.6 if left.endswith(("？","！","?","!")) else 0.5)
        chunks.append((left, pause))
        start = m.end()
        if len(chunks) == 2:
            break
    chunks.append((text[start:], 0))
    # Keep very short fragments in context instead of synthesizing a single syllable.
    return [(re.sub(r"…+|\.{3,}|——+", "，", s).strip("， "), gap) for s, gap in chunks]


def join(clips):
    import numpy as np
    result = io.BytesIO()
    last_tail = 0
    with wave.open(result, "wb") as out:
        for i, (data, gap) in enumerate(clips):
            with wave.open(io.BytesIO(data)) as w:
                fmt = w.getparams()[:3]
                if fmt[:2] != (1, 2):
                    raise ValueError("expected mono PCM16")
                if not i:
                    out.setparams(w.getparams())
                    rate = fmt[2]
                elif fmt[2] != rate:
                    raise ValueError("sample rate changed")
                pcm = w.readframes(w.getnframes())
            x = np.frombuffer(pcm, dtype="<i2")
            active = np.flatnonzero(np.abs(x.astype(np.int32)) > 100)
            if not active.size:
                raise ValueError("silent clip")
            if i:
                out.writeframesraw(bytes(2 * max(0, target - last_tail - int(active[0]))))
            out.writeframesraw(pcm)
            target = round(gap * rate)
            last_tail = len(x) - int(active[-1]) - 1
    return result.getvalue()


async def verify(text, voice, original, synth):
    if (voice.text_lang != "zh" or not python.is_file() or os.getenv("ANIMA_ZH_CHECK") == "0"
            or len(re.findall("[一-鿿]", text)) < 4 or not original[0].startswith(b"RIFF")):
        return original
    try:
        bad, similarity = await score(text, original[0])
        log.info("Mandarin ASR discrepancy=%s similarity=%.2f", bad, similarity)
        if not bad:
            return original
        retry = replace(voice, params={**voice.params, "text_split_method": "cut0"})
        clips = []
        for s, gap in parts(text):
            audio, _ = await synth(s, retry)
            clips.append((audio, gap))
        candidate = join(clips) if len(clips) > 1 else clips[0][0]
        bad2, similarity2 = await score(text, candidate)
        log.info("Mandarin retry discrepancy=%s similarity=%.2f", bad2, similarity2)
        if not bad2 and similarity2 > similarity:
            return candidate, "audio/wav"
        if similarity2 > similarity and bad2 <= bad:
            return UnverifiedAudio(candidate), "audio/wav"
    except Exception:
        log.warning("Mandarin check unavailable, playing original", exc_info=True)
    return UnverifiedAudio(original[0]), original[1]


async def shutdown():
    global _worker
    async with _lock:
        proc, _worker = _worker, None
        if proc is not None and proc.returncode is None:
            proc.stdin.close()
            try:
                await asyncio.wait_for(proc.wait(), 3)
            except TimeoutError:
                proc.kill()
                await proc.wait()
