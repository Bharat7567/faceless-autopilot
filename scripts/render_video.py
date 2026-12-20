#!/usr/bin/env python3
"""
render_video.py — turns a generated Gemini script into an MP4.

Pipeline:
  1. edge-tts generates a US English voiceover for each scene narration.
  2. Pollinations.ai supplies a free cinematic image per scene prompt.
  3. ffmpeg combines each image (with a subtle zoompan motion) + its voiceover
     into a clip, concatenates all clips, and burns in captions.

Usage:
  python3 scripts/render_video.py \
      --script /tmp/script.json \
      --output /tmp/video.mp4 \
      --format shorts|long
"""

import argparse
import json
import re
import shlex
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

VOICE = "en-US-JennyNeural"
FPS = 30

# 9:16 Shorts / Reels
SHORTS_W, SHORTS_H = 720, 1280
# 16:9 Long-form
LONG_W, LONG_H = 1280, 720


def log(msg: str) -> None:
    print(f"[render_video] {msg}", flush=True)


def run(cmd: list[str]) -> None:
    log("$ " + " ".join(shlex.quote(c) for c in cmd))
    subprocess.run(cmd, check=True, capture_output=True, text=True)


def require_binaries() -> None:
    for binary in ("ffmpeg", "ffprobe"):
        if shutil.which(binary) is None:
            sys.exit(f"[render_video] ERROR: '{binary}' not found. Install ffmpeg.")


def load_script(path: str) -> dict:
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def synthesize_tts(text: str, out_path: str, voice: str) -> None:
    import edge_tts
    import asyncio

    async def _run() -> None:
        communicate = edge_tts.Communicate(text, voice)
        await communicate.save(out_path)

    asyncio.run(_run())
    if not Path(out_path).exists():
        sys.exit("[render_video] ERROR: edge-tts produced no audio output.")


def _retry_after(body: str) -> int:
    """Extract the 'Retry after Ns' hint from a pollinations error body."""
    try:
        data = json.loads(body)
        msg = str(data.get("error", {}).get("message", ""))
    except Exception:
        msg = body
    m = re.search(r"Retry after (\d+)s", msg)
    if m:
        return int(m.group(1))
    return 30


def download_image(prompt: str, out_path: str, width: int, height: int, seed: int) -> None:
    encoded = urllib.parse.quote(prompt)
    url = (
        f"https://image.pollinations.ai/prompt/{encoded}"
        f"?width={width}&height={height}&nologo=true&seed={seed}"
    )
    max_attempts = 4
    for attempt in range(1, max_attempts + 1):
        log(f"downloading image (seed={seed}, attempt {attempt}/{max_attempts})")
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        try:
            with urllib.request.urlopen(req, timeout=120) as resp, open(out_path, "wb") as f:
                shutil.copyfileobj(resp, f)
            if Path(out_path).stat().st_size >= 1000:
                log("pollinations image OK")
                return
            raise RuntimeError("image too small / not an image")
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", errors="replace")
            wait = _retry_after(body)
            log(f"pollinations HTTP {e.code}: {body[:120]} | retrying in {wait}s")
            time.sleep(wait)
        except Exception as exc:
            log(f"pollinations error: {exc} | retrying")
            time.sleep(15)

    # Fallback: deterministic placeholder so rendering can still complete.
    log("WARNING: pollinations unavailable; falling back to placeholder image")
    fb_url = f"https://picsum.photos/seed/scene{seed}/{width}/{height}"
    req = urllib.request.Request(fb_url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as resp, open(out_path, "wb") as f:
        shutil.copyfileobj(resp, f)


def probe_duration(path: str) -> float:
    out = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            path,
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    return float(out.stdout.strip())


def make_clip(
    image: str,
    audio: str,
    out: str,
    width: int,
    height: int,
) -> None:
    duration = probe_duration(audio)
    scale = f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height}"
    zoompan = (
        f"zoompan=z='min(zoom+0.0012,1.15)'"
        f":d={int(duration * FPS)}"
        f":x='iw/2-(iw/zoom/2)'"
        f":y='ih/2-(ih/zoom/2)'"
        f":s={width}x{height}:fps={FPS}"
    )
    run(
        [
            "ffmpeg", "-y",
            "-loop", "1", "-i", image,
            "-i", audio,
            "-filter_complex", f"[0:v]{scale},{zoompan}[v]",
            "-map", "[v]", "-map", "1:a",
            "-t", str(duration),
            "-r", str(FPS),
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
            "-c:a", "aac", "-b:a", "128k",
            "-pix_fmt", "yuv420p",
            out,
        ]
    )


def build_srt(scenes: list[dict], durations: list[float], out: str) -> None:
    def ts(seconds: float) -> str:
        ms = int(round(seconds * 1000))
        h, rem = divmod(ms, 3600000)
        m, rem = divmod(rem, 60000)
        s, ms = divmod(rem, 1000)
        return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

    lines = []
    cursor = 0.0
    for i, (scene, dur) in enumerate(zip(scenes, durations), start=1):
        start = cursor
        end = cursor + dur
        text = scene.get("narration", "").strip()
        if text:
            lines.append(f"{i}")
            lines.append(f"{ts(start)} --> {ts(end)}")
            lines.append(text)
            lines.append("")
        cursor = end

    with open(out, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


def main() -> None:
    parser = argparse.ArgumentParser(description="Render a faceless video from a script.")
    parser.add_argument("--script", required=True, help="Path to script JSON")
    parser.add_argument("--output", required=True, help="Output MP4 path")
    parser.add_argument("--format", choices=["shorts", "long"], default="shorts")
    parser.add_argument("--voice", default=VOICE)
    args = parser.parse_args()

    require_binaries()

    script = load_script(args.script)
    scenes = script.get("scenes", [])
    if not scenes:
        sys.exit("[render_video] ERROR: script has no scenes.")

    width, height = (SHORTS_W, SHORTS_H) if args.format == "shorts" else (LONG_W, LONG_H)

    workdir = Path(args.output).parent
    workdir.mkdir(parents=True, exist_ok=True)
    stem = Path(args.output).stem

    clips = []
    durations = []
    audio_paths = []
    image_paths = []

    for i, scene in enumerate(scenes):
        audio_path = str(workdir / f"{stem}_scene{i}_audio.mp3")
        image_path = str(workdir / f"{stem}_scene{i}_img.jpg")
        clip_path = str(workdir / f"{stem}_scene{i}_clip.mp4")

        narration = scene.get("narration", "").strip()
        if not narration:
            sys.exit(f"[render_video] ERROR: scene {i} has empty narration.")
        prompt = scene.get("prompt", "").strip()
        if not prompt:
            sys.exit(f"[render_video] ERROR: scene {i} has empty prompt.")

        log(f"scene {i}: synthesizing voiceover")
        synthesize_tts(narration, audio_path, args.voice)
        durations.append(probe_duration(audio_path))

        log(f"scene {i}: downloading image")
        download_image(prompt, image_path, width, height, seed=i + 1)

        log(f"scene {i}: making clip")
        make_clip(image_path, audio_path, clip_path, width, height)

        clips.append(clip_path)
        audio_paths.append(audio_path)
        image_paths.append(image_path)

    # Concat clips.
    concat_list = str(workdir / f"{stem}_concat.txt")
    with open(concat_list, "w", encoding="utf-8") as f:
        for c in clips:
            f.write(f"file '{c}'\n")
    concat_out = str(workdir / f"{stem}_concat.mp4")
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", concat_list, "-c", "copy", concat_out])

    # Burn captions.
    srt_path = str(workdir / f"{stem}_captions.srt")
    build_srt(scenes, durations, srt_path)
    final_out = args.output
    run(
        [
            "ffmpeg", "-y",
            "-i", concat_out,
            "-vf", f"subtitles={shlex.quote(srt_path)}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
            "-c:a", "copy",
            "-pix_fmt", "yuv420p",
            final_out,
        ]
    )

    # Cleanup intermediates.
    for p in clips + audio_paths + image_paths + [concat_list, concat_out, srt_path]:
        try:
            Path(p).unlink()
        except OSError:
            pass

    log(f"done -> {final_out}")


if __name__ == "__main__":
    main()
