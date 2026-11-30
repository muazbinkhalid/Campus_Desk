"""Voice-input evaluation: word error rate of server transcription and silence rejection.

Synthesizes speech with macOS `say` (three accents), posts it to the running app's
/api/transcribe route, and computes WER against the script.
Usage: python3 report/eval/voice_eval.py   (web app on :3100)
"""

import json
import re
import subprocess
import tempfile
import time
import urllib.request
import uuid
import wave
from pathlib import Path

URL = "http://localhost:3100/api/transcribe"
VOICES = {"Samantha": "en-US", "Daniel": "en-GB", "Rishi": "en-IN"}
SCRIPTS = [
    "I need a quiet room for two people tomorrow at ten for one hour",
    "Group room with a display screen for six people in Meridian Hall on Friday",
    "Step free room in Halden Library for three people on Wednesday at eleven",
    "Can we get a room with a whiteboard for five people next to North Commons",
    "Actually make it four people instead and keep the same time",
]
NUM = {"0": "zero", "1": "one", "2": "two", "3": "three", "4": "four", "5": "five", "6": "six", "7": "seven", "8": "eight",
       "9": "nine", "10": "ten", "11": "eleven", "12": "twelve"}


def norm(text: str) -> list[str]:
    text = text.lower().replace("-", " ")
    text = re.sub(r"(\d+)\s*(am|pm|a\.m\.|p\.m\.)", r"\1", text)
    words = re.findall(r"[a-z0-9']+", text)
    return [NUM.get(w, w) for w in words]


def wer(ref: list[str], hyp: list[str]) -> tuple[int, int]:
    d = [[0] * (len(hyp) + 1) for _ in range(len(ref) + 1)]
    for i in range(len(ref) + 1):
        d[i][0] = i
    for j in range(len(hyp) + 1):
        d[0][j] = j
    for i in range(1, len(ref) + 1):
        for j in range(1, len(hyp) + 1):
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (ref[i - 1] != hyp[j - 1]))
    return d[-1][-1], len(ref)


def post(path: Path, mime: str):
    boundary = uuid.uuid4().hex
    body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"{path.name}\"\r\n"
            f"Content-Type: {mime}\r\n\r\n").encode() + path.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
    req = urllib.request.Request(URL, data=body, method="POST", headers={"content-type": f"multipart/form-data; boundary={boundary}"})
    t = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read()), (time.perf_counter() - t) * 1000
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read()), (time.perf_counter() - t) * 1000


def main():
    tmp = Path(tempfile.mkdtemp())
    out = {"model": "whisper-large-v3-turbo (Groq)", "samples": [], "silence": []}
    for voice, accent in VOICES.items():
        for i, script in enumerate(SCRIPTS):
            aiff, m4a = tmp / f"{voice}{i}.aiff", tmp / f"{voice}{i}.m4a"
            subprocess.run(["say", "-v", voice, "-o", str(aiff), script], check=True)
            subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", str(aiff), str(m4a)], check=True)
            status, body, ms = post(m4a, "audio/mp4")
            hyp = body.get("text", "")
            errs, n = wer(norm(script), norm(hyp))
            out["samples"].append({"voice": voice, "accent": accent, "script": script, "heard": hyp, "status": status,
                                   "errors": errs, "words": n, "ms": round(ms)})
            print(f"{voice:8} {status} {errs}/{n} {round(ms)}ms :: {hyp}")
    for seconds in (1, 3, 6):
        path = tmp / f"silence{seconds}.wav"
        with wave.open(str(path), "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes(b"\x00\x00" * 16000 * seconds)
        status, body, ms = post(path, "audio/wav")
        out["silence"].append({"seconds": seconds, "status": status, "response": body})
        print(f"silence {seconds}s -> {status} {body}")
    Path(__file__).with_name("results_voice.json").write_text(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
