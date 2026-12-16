"""One local model per process. All model paths come from the operator."""
import hashlib
import json
import os
from pathlib import Path
import runpy
import sys
import traceback

stage, folder, *args = sys.argv[1:]
root = Path(folder).resolve()
app = Path(__file__).resolve().parents[1]
cfg = {}
for name in ("image", "voice", "sync", "scale", "reference"):
    settings = app / "runtime" / name / "settings.json"
    if settings.exists():
        cfg.update(json.loads(settings.read_text(encoding="utf-8-sig")))
for key, name in (("lora", "style.safetensors"), ("upscaler", "span.onnx")):
    asset = app / "runtime" / "assets" / name
    if asset.is_file():
        cfg[key] = str(asset)
custom = app / "pipeline.local.json"
if custom.exists():
    cfg.update(json.loads(custom.read_text(encoding="utf-8-sig")))
data = json.loads((root / "input.json").read_text(encoding="utf-8"))
board, plan = data["board"], data["plan"]


def image():
    import torch
    from diffusers import StableDiffusionXLPipeline
    source = Path(cfg["sdxl"])
    if source.is_file() and source.suffix.lower() != ".safetensors":
        raise ValueError("Use a local SDXL Diffusers folder or safetensors checkpoint")
    load = StableDiffusionXLPipeline.from_single_file if source.is_file() else StableDiffusionXLPipeline.from_pretrained
    options = {"variant": "fp16"} if (source / "unet/diffusion_pytorch_model.fp16.safetensors").exists() else {}
    model = load(str(source), torch_dtype=torch.float16, local_files_only=True, **options)
    if cfg.get("lora"):
        model.load_lora_weights(cfg["lora"], local_files_only=True)
    if "--compact" in args:
        model.enable_attention_slicing("max")
        # Keep pixel and latent tile strides aligned at the VAE scale.
        model.vae.tile_sample_min_size = 256
        model.vae.tile_latent_min_size = 256 // model.vae_scale_factor
    model.enable_sequential_cpu_offload()
    model.enable_vae_tiling()
    result = model(prompt="3D Donghua, " + board["prompts"][0], width=plan["width"], height=plan["height"],
                   generator=torch.Generator().manual_seed(board["seed"]), num_inference_steps=25)
    result.images[0].save(root / "scene.png")


def read_line(path, key, available):
    import numpy as np
    try:
        with path.open("rb") as stream:
            if stream.read(32) != key:
                return None
            digest = stream.read(32)
            pcm = stream.read(available * 4 + 1)
        if not pcm or len(pcm) % 4 or hashlib.sha256(pcm).digest() != digest:
            return None
        samples = np.frombuffer(pcm, dtype="<f4")
        if np.isfinite(samples).all() and np.any(np.abs(samples) > 0.003):
            return samples
    except OSError:
        pass
    return None


def save_line(path, key, samples):
    temp = path.with_suffix(".tmp")
    pcm = memoryview(samples.astype("<f4", copy=False)).cast("B")
    with temp.open("wb") as stream:
        stream.write(key)
        stream.write(hashlib.sha256(pcm).digest())
        stream.write(pcm)
        stream.flush()
        os.fsync(stream.fileno())
    temp.replace(path)


def voice():
    os.chdir(cfg["cosyRepo"])
    sys.path[:0] = [os.getcwd(), str(Path.cwd() / "third_party/Matcha-TTS")]
    import torch
    import soundfile as sf
    from cosyvoice.cli.cosyvoice import AutoModel
    compact = "--compact" in args
    model = AutoModel(model_dir=cfg["cosyModel"], fp16=True)
    lines = json.loads((root / "dialogue.json").read_text(encoding="utf-8"))
    rate = model.sample_rate
    voices = {v["slot"]: (v["voiceText"], str(root / f"reference-{v['slot']}.wav"))
              for v in data.get("voices", [])}
    speakers = board.get("speakers", [0] * len(lines))
    tones = {"calm": "平静", "joy": "开心", "sad": "悲伤", "angry": "愤怒", "tense": "紧张"}
    directions = board.get("dialogue", [{}] * len(lines))
    from collections import Counter
    usage = Counter(speakers)
    cache = root / "voice-parts"
    cache.mkdir(exist_ok=True)
    references = {}
    weights = Path(cfg["cosyModel"])
    model_id = [str(weights.resolve()), sorted((f.name, f.stat().st_size, f.stat().st_mtime_ns)
                for f in weights.iterdir() if f.is_file() and f.suffix in (".pt", ".onnx", ".yaml", ".safetensors"))]
    cached_slot = None
    cues = []
    with sf.SoundFile(root / "voice.wav", "w", samplerate=rate, channels=1, subtype="PCM_16") as wav:
        for line, shot, slot, direction in zip(lines, board["schedule"]["shots"], speakers, directions, strict=True):
            text, reference = voices[slot] if voices else (cfg["voiceText"], cfg["voiceWav"])
            count = round((shot["start"] + shot["frames"]) * rate / 24) - wav.tell()
            tone = tones.get(direction.get("delivery"))
            available = min(count, board["schedule"]["seconds"] * rate - wav.tell())
            if available <= 0:
                raise ValueError("Invalid voice shot duration")
            if slot not in references:
                with open(reference, "rb") as ref:
                    digest = hashlib.sha256()
                    for chunk in iter(lambda: ref.read(65536), b""):
                        digest.update(chunk)
                    references[slot] = digest.hexdigest()
            part_path = cache / f"{len(cues)}.pcm"
            identity = [1, model_id, rate, available, slot, text, references[slot], line["zh"], tone]
            signature = hashlib.sha256(json.dumps(identity).encode()).digest()
            restored = read_line(part_path, signature, available)
            cached = restored is not None
            if cached:
                speech = torch.from_numpy(restored.copy())
                del restored
            else:
                if tone:
                    instruction = f"You are a helpful assistant. 请用{tone}的语气说这句话。<|endofprompt|>"
                    samples = model.inference_instruct2(line["zh"], instruction, reference, stream=compact)
                else:
                    prompt = "You are a helpful assistant.<|endofprompt|>" + text
                    kwargs = {}
                    if hasattr(model, "add_zero_shot_spk") and usage[slot] > 1:
                        # Reuse a single conditioning entry. Never write embeddings to the model folder.
                        key = "aigen_session_voice"
                        if cached_slot != slot:
                            model.add_zero_shot_spk(prompt, reference, key)
                            cached_slot = slot
                        kwargs["zero_shot_spk_id"] = key
                    samples = model.inference_zero_shot(line["zh"], prompt, reference, stream=compact, **kwargs)
                limit = int(available * 1.3)
                # One CPU buffer per line. Do not retain the generator's GPU tensors.
                buffer = torch.empty(limit, dtype=torch.float32)
                used = 0
                for sample in samples:
                    part = sample["tts_speech"].detach().flatten()
                    stop = used + part.numel()
                    if stop > limit:
                        raise ValueError("Speech exceeds shot duration by more than 30%")
                    buffer[used:stop].copy_(part)
                    used = stop
                    del sample, part
                speech = buffer[:used]
                if used > available:
                    import torchaudio
                    speech = torchaudio.functional.phase_vocoder(torch.stft(speech, 512, return_complex=True),
                             len(speech) / available, torch.linspace(0, torch.pi * 128, 257)[:, None])
                    speech = torch.istft(speech, 512, length=available)
                del buffer
            if not torch.isfinite(speech).all():
                raise ValueError("Invalid voice samples")
            start = wav.tell()
            active = torch.nonzero(speech.abs() > 0.003).flatten()
            if not active.numel():
                raise ValueError("Voice synthesis returned silence")
            if not cached:
                save_line(part_path, signature, speech.contiguous().numpy())
            cues.append(dict(start=round((start + int(active[0])) * 1000 / rate),
                             end=round((start + int(active[-1]) + 1) * 1000 / rate),
                             zh=line["zh"], th=line["th"]))
            wav.write(speech.numpy())
            padding = count - len(speech)
            if padding:
                wav.write(torch.zeros(padding).numpy())
            del speech, active


    (root / "cues.json").write_text(json.dumps(cues, ensure_ascii=False), encoding="utf-8")


def sync():
    os.chdir(cfg["syncRepo"])
    sys.path.insert(0, os.getcwd())
    # Only this subprocess sees the adapter. Keep the checkpoint's temporal
    # window, seed, guidance and resolution intact on a low-memory retry.
    if "--compact" in args:
        from latentsync.pipelines import lipsync_pipeline
        class SlicedPipeline(lipsync_pipeline.LipsyncPipeline):
            def __call__(self, *pos, **kw):
                self.enable_vae_slicing()
                return super().__call__(*pos, **kw)
        lipsync_pipeline.LipsyncPipeline = SlicedPipeline
    # The pinned CLI builds an unquoted FFmpeg command. Only pass generated
    # relative media paths, including when the Windows profile has spaces.
    import tempfile
    import shutil
    with tempfile.TemporaryDirectory(dir=".", prefix="aigen_") as temp:
        work = Path(temp).name
        video, audio, output = (os.path.join(work, name) for name in ("in.mp4", "in.wav", "out.mp4"))
        shutil.copyfile(root / "sync-in.mp4", video)
        shutil.copyfile(root / "line.wav", audio)
        sys.argv = ["scripts.inference", "--unet_config_path", cfg["syncConfig"],
                    "--inference_ckpt_path", cfg["syncCheckpoint"], "--video_path", video,
                    "--audio_path", audio, "--video_out_path", output,
                    "--temp_dir", os.path.join(work, "frames"), "--seed", str(board["seed"])]
        runpy.run_module("scripts.inference", run_name="__main__")
        shutil.move(output, root / "sync-out.mp4")


def scale():
    import av
    import cv2
    import numpy as np
    import onnxruntime as ort
    cv2.setNumThreads(1)
    opts = ort.SessionOptions()
    opts.inter_op_num_threads = 1
    opts.add_session_config_entry("session.intra_op.allow_spinning", "0")
    opts.intra_op_num_threads = 2
    model = ort.InferenceSession(cfg["upscaler"], opts, providers=["CPUExecutionProvider"])
    key = model.get_inputs()[0].name
    width, height = map(int, args)
    # Decode the verified shots in sequence without writing an episode-sized copy.
    with av.open(str(root / "sync.ffconcat"), format="concat", options={"safe": "1"}) as src, \
            av.open(str(root / "scaled-next.mp4"), "w") as dst:
        src.streams.video[0].thread_count = 2
        stream = dst.add_stream("libx264", rate=24)
        stream.width, stream.height, stream.pix_fmt = width, height, "yuv420p"
        stream.options = {"preset": "veryfast", "crf": "15", "tune": "zerolatency"}
        stream.thread_count = 2
        result = np.empty((height,width,3), dtype=np.uint8)
        # One contiguous NCHW buffer also serves smaller edge tiles.
        scratch = np.empty(3 * 160 * 160, dtype=np.float32)
        padded = None
        for frame in src.decode(video=0):
            rgb = frame.to_ndarray(format="rgb24")
            h, w = rgb.shape[:2]
            if padded is None or padded.shape[:2] != (h + 32, w + 32):
                padded = np.empty((h + 32, w + 32, 3), dtype=np.uint8)
            # BORDER_REFLECT_101 excludes the edge pixel, like numpy reflect.
            cv2.copyMakeBorder(rgb, 16, 16, 16, 16, cv2.BORDER_REFLECT_101, dst=padded)
            del rgb
            for y in range(0,h,128):
                for x in range(0,w,128):
                    tile = padded[y:y+160,x:x+160]
                    data = scratch[:tile.size].reshape(1, 3, *tile.shape[:2])
                    np.divide(tile.transpose(2,0,1), np.float32(255), out=data[0], dtype=np.float32)
                    out = model.run(None, {key:data})[0][0]
                    factor = out.shape[1] // tile.shape[0]
                    if factor not in (2,4) or out.shape != (3,tile.shape[0]*factor,tile.shape[1]*factor):
                        raise ValueError("Expected RGB x2/x4 ONNX model")
                    margin = 16 * factor
                    crop = out[:,margin:-margin,margin:-margin].transpose(1,2,0)
                    a,b = round(x*width/w),round(min(w,x+128)*width/w)
                    c,d = round(y*height/h),round(min(h,y+128)*height/h)
                    resized = cv2.resize(crop,(b-a,d-c),interpolation=cv2.INTER_AREA)
                    del crop, out, tile
                    resized *= 255
                    np.clip(resized, 0, 255, out=resized)
                    result[c:d,a:b] = resized
                    del resized
            for packet in stream.encode(av.VideoFrame.from_ndarray(result, format="rgb24")):
                dst.mux(packet)
        for packet in stream.encode():
            dst.mux(packet)


try:
    {"image":image, "voice":voice, "sync":sync, "scale":scale}[stage]()
except Exception:
    with (root / "stage-error.log").open("w",encoding="utf8") as log:
        traceback.print_exc(file=log)
    raise
