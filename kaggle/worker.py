# Saree try-on worker for Kaggle's free GPUs (2x T4). Everything here is open and free for business use:
#   Qwen-Image-Edit-2511 (Apache 2.0) as GGUF Q4_K_M + Lightning 4-step LoRA (Apache 2.0) for the pictures,
#   its own text encoder, Qwen2.5-VL-7B (Apache 2.0), reused as the input checker and the output checker,
#   Real-ESRGAN x2 (BSD-3) for the final sharpening.
# The app pushes this script with a JOB dict filled in, then reads progress from the callbacks below.
import os, sys, time, warnings, json, math, io, base64, re, subprocess, traceback, urllib.request
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1"); os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True"); warnings.filterwarnings("ignore")

JOB = json.loads(os.environ.get("SAREE_JOB") or open(os.environ.get("SAREE_JOB_FILE", "job.json")).read())
T0 = time.time()
def log(*a): print(f"[{time.time()-T0:6.1f}s]", *a, flush=True)

# ---------- callbacks to the app (per-job token, no long-lived secret) ----------
def post(kind, payload):
    if not JOB.get("callback"):
        if kind == "view":  # notebook test: keep the picture on disk
            open(f"view_{payload['view']}.jpg", "wb").write(base64.b64decode(payload["image"].split(",", 1)[1]))
        return
    body = json.dumps({"job": JOB["id"], "token": JOB["token"], "kind": kind, **payload}).encode()
    for attempt in range(3):
        try:
            req = urllib.request.Request(JOB["callback"], data=body, headers={"Content-Type": "application/json"}, method="POST")
            urllib.request.urlopen(req, timeout=60).read()
            return
        except Exception as e:
            log("callback failed", kind, repr(e)[:200]); time.sleep(3)

def progress(stage, pct, note=""):
    log("PROGRESS", stage, pct, note)
    post("progress", {"stage": stage, "pct": pct, "note": note})

progress("starting", 2, "Starting the free GPU")

# ---------- install + load ----------
if not os.environ.get("SKIP_PIP"): subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-q", "-U", "git+https://github.com/huggingface/diffusers",
                "transformers>=4.51", "accelerate", "gguf>=0.10", "bitsandbytes", "peft", "spandrel", "qwen-vl-utils"], check=True)
progress("loading", 10, "Loading the picture model")
import torch, numpy as np
import diffusers, transformers
diffusers.utils.logging.set_verbosity_error(); transformers.utils.logging.set_verbosity_error()
diffusers.utils.logging.disable_progress_bar(); transformers.utils.logging.disable_progress_bar()
from PIL import Image, ImageFilter
from huggingface_hub import hf_hub_download
from diffusers import QwenImageEditPlusPipeline, QwenImageTransformer2DModel, GGUFQuantizationConfig, FlowMatchEulerDiscreteScheduler
from transformers import Qwen2_5_VLForConditionalGeneration, BitsAndBytesConfig, AutoProcessor

if torch.cuda.device_count() < 2:
    post("failed", {"problem": "The free picture service started without its two GPUs. Please try again in a minute."}); sys.exit(0)
DT = {"fp16": torch.float16, "bf16": torch.bfloat16, "fp32": torch.float32}[JOB.get("dtype", "fp32")]
TE_DT = torch.bfloat16 if JOB.get("te_dtype", "bf16") == "bf16" else torch.float16
log("dtype", DT, "text encoder", TE_DT)
# T4 has no fast bf16 attention kernel: run big bf16 attention through the fp16 memory-efficient kernel instead.
import torch.nn.functional as F
_sdpa = F.scaled_dot_product_attention
def _sdpa_t4(*a, **kw):
    names = ("query", "key", "value"); a = list(a)
    qkv = [a[i] if i < len(a) else kw.get(n) for i, n in enumerate(names)]
    q, k = qkv[0], qkv[1]
    if q is not None and q.dtype == torch.bfloat16 and q.is_cuda and q.shape[-2] * k.shape[-2] > 4_000_000:
        m = kw.get("attn_mask")
        if m is not None and m.dtype == torch.bfloat16: kw["attn_mask"] = m.half()
        for i, n in enumerate(names):
            if i < len(a): a[i] = a[i].half()
            else: kw[n] = kw[n].half()
        return _sdpa(*a, **kw).to(torch.bfloat16)
    return _sdpa(*a, **kw)
F.scaled_dot_product_attention = _sdpa_t4
# Qwen-Image's activations don't fit fp16, and T4 has no fast bf16. So the picture model keeps fp32 everywhere except
# inside its matrix multiplies and attention, which run in fp16 on the tensor cores; any multiply that overflows is
# redone in fp32.
STATS = {"fp32_redo": 0}
if DT == torch.float32 and os.environ.get("FAST", "1") == "1":
    from diffusers.quantizers.gguf import utils as _gu
    def _fast_linear(self, x):
        w = _gu.dequantize_gguf_tensor(self.weight).to(torch.float16)
        b = self.bias.to(torch.float16) if self.bias is not None else None
        y = F.linear(x.to(torch.float16), w, b)
        if not torch.isfinite(y).all():
            STATS["fp32_redo"] += 1
            y = F.linear(x.float(), w.float(), None if b is None else b.float())
        return y.float()
    _gu.GGUFLinear.forward = _fast_linear
    _orig_t4 = _sdpa_t4
    def _sdpa_fast(*a, **kw):
        names = ("query", "key", "value"); a = list(a)
        q = a[0] if a else kw.get("query")
        if q is not None and q.dtype == torch.float32 and q.is_cuda and q.shape[-2] > 512:
            a2, kw2 = list(a), dict(kw)
            for i, n in enumerate(names):
                if i < len(a2): a2[i] = a2[i].half()
                else: kw2[n] = kw2[n].half()
            m = kw2.get("attn_mask")
            if m is not None and m.is_floating_point(): kw2["attn_mask"] = m.half()
            y = _sdpa(*a2, **kw2)
            if torch.isfinite(y).all(): return y.float()
            STATS["fp32_redo"] += 1
        return _orig_t4(*a, **kw)
    F.scaled_dot_product_attention = _sdpa_fast
REPO = "Qwen/Qwen-Image-Edit-2511"
gguf = hf_hub_download("unsloth/Qwen-Image-Edit-2511-GGUF", JOB.get("gguf", "qwen-image-edit-2511-Q4_K_M.gguf"))
transformer = QwenImageTransformer2DModel.from_single_file(gguf, quantization_config=GGUFQuantizationConfig(compute_dtype=DT), torch_dtype=DT, config=REPO, subfolder="transformer")
text_encoder = Qwen2_5_VLForConditionalGeneration.from_pretrained(REPO, subfolder="text_encoder", torch_dtype=TE_DT,
    quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=TE_DT), device_map={"": 1})
sched = FlowMatchEulerDiscreteScheduler.from_config({"base_image_seq_len": 256, "base_shift": math.log(3), "invert_sigmas": False, "max_image_seq_len": 8192,
    "max_shift": math.log(3), "num_train_timesteps": 1000, "shift": 1.0, "shift_terminal": None, "stochastic_sampling": False, "time_shift_type": "exponential",
    "use_beta_sigmas": False, "use_dynamic_shifting": True, "use_exponential_sigmas": False, "use_karras_sigmas": False})
pipe = QwenImageEditPlusPipeline.from_pretrained(REPO, transformer=transformer, text_encoder=text_encoder, scheduler=sched, torch_dtype=DT)
STEPS = int(JOB.get("steps", 4))
pipe.load_lora_weights("lightx2v/Qwen-Image-Edit-2511-Lightning", weight_name=JOB.get("lora", "Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors"))
# Two free T4s: picture model on GPU 0, text encoder (also our checker) and VAE on GPU 1. Hooks move tensors between them.
from accelerate.hooks import add_hook_to_module, AlignDevicesHook
# The 20B picture model is split over both T4s block by block; hooks move the tensors between GPUs.
_tr = pipe.transformer
_n = len(_tr.transformer_blocks); _k = int(_n * float(JOB.get("split", 0.66)))
for _name, _child in _tr.named_children():
    if _name == "transformer_blocks":
        for _i, _blk in enumerate(_child):
            _d = "cuda:0" if _i < _k else "cuda:1"
            _blk.to(_d); add_hook_to_module(_blk, AlignDevicesHook(execution_device=_d))
    else:
        _child.to("cuda:0"); add_hook_to_module(_child, AlignDevicesHook(execution_device="cuda:0"))
add_hook_to_module(_tr, AlignDevicesHook(execution_device="cuda:0", io_same_device=True))
pipe.vae.to("cuda:0"); pipe.vae.enable_tiling()
add_hook_to_module(pipe.vae, AlignDevicesHook(execution_device="cuda:0", io_same_device=True))
add_hook_to_module(pipe.text_encoder, AlignDevicesHook(execution_device="cuda:1", io_same_device=True))
# The checker reuses the same Qwen2.5-VL weights (it is the pipeline's text encoder) with the instruct chat template.
proc = AutoProcessor.from_pretrained("Qwen/Qwen2.5-VL-7B-Instruct", min_pixels=192 * 28 * 28, max_pixels=448 * 28 * 28)
pipe.set_progress_bar_config(disable=True)
# Reference pictures go in at 768x768 area instead of 1024x1024: about 40% fewer tokens, so it fits and runs faster.
import diffusers.pipelines.qwenimage.pipeline_qwenimage_edit_plus as _pep
_pep.VAE_IMAGE_SIZE = int(JOB.get("cond", 768)) ** 2
# Her photo goes in bigger than the saree (her face needs the detail), within the same memory.
SIZES = []
_calc_dims = _pep.calculate_dimensions
def _sized(area, ratio):
    if area == _pep.VAE_IMAGE_SIZE and SIZES:
        area = SIZES.pop(0)
    return _calc_dims(area, ratio)
_pep.calculate_dimensions = _sized
# Qwen2.5-VL overflows in fp16, so it runs in bf16; its output is handed to the picture model in the picture model's dtype.
_orig_emb = pipe._get_qwen_prompt_embeds
def _emb(prompt=None, image=None, device=None, dtype=None):
    e, m = _orig_emb(prompt, image, device, torch.float32)
    return e.clamp(-60000, 60000).to(DT), m
pipe._get_qwen_prompt_embeds = _emb
# The VAE decodes in fp32 (fp16 decode can turn black).
def decode(lat, h, w):
    lat = pipe._unpack_latents(lat, h, w, pipe.vae_scale_factor)
    pipe.vae.to(torch.float32); lat = lat.to(torch.float32)
    mean = torch.tensor(pipe.vae.config.latents_mean).view(1, -1, 1, 1, 1).to(lat.device, lat.dtype)
    std = 1.0 / torch.tensor(pipe.vae.config.latents_std).view(1, -1, 1, 1, 1).to(lat.device, lat.dtype)
    with torch.no_grad(): img = pipe.vae.decode(lat / std + mean, return_dict=False)[0][:, :, 0]
    pipe.vae.to(DT)
    return pipe.image_processor.postprocess(img, output_type="pil")[0]
log("models ready")

def fetch(url):
    if url.startswith("data:"):
        return Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB")
    import requests
    r = requests.get(url, timeout=60); r.raise_for_status()
    return Image.open(io.BytesIO(r.content)).convert("RGB")

def to_b64(img, q=90):
    b = io.BytesIO(); img.save(b, "JPEG", quality=q); return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()

# ---------- vision checker (Qwen2.5-VL) ----------
@torch.no_grad()
def ask(images, question, max_new=500):
    te = pipe.text_encoder
    content = [{"type": "image", "image": im} for im in images] + [{"type": "text", "text": question}]
    msgs = [{"role": "user", "content": content}]
    text = proc.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)
    inputs = proc(text=[text], images=images, return_tensors="pt").to("cuda:1")
    out = te.generate(**inputs, max_new_tokens=max_new, do_sample=False)
    ans = proc.batch_decode(out[:, inputs["input_ids"].shape[1]:], skip_special_tokens=True)[0]
    torch.cuda.empty_cache()
    m = re.search(r"\{.*\}", ans, re.S)
    try:
        return json.loads(m.group(0)) if m else {"_raw": ans}
    except Exception:
        return {"_raw": ans}

INPUT_CHECK = """You check photos for a saree try-on app before anything is made.
Image 1 is the customer, cut from a photo of her standing. Image 2 is a close crop of the saree she holds open beside her: it may show only part of the saree, very close up, and that is fine.
Return only JSON, keep "problem" under 15 words:
{"one_woman": bool, "full_body_head_to_feet": bool, "face_clear_and_sharp": bool, "good_light": bool, "saree_fabric_visible": bool, "saree_sharp": bool, "problem": "short sentence for the customer, or empty"}
one_woman: exactly one woman in image 1. full_body_head_to_feet: false only if her head or most of her legs are cut off.
saree_fabric_visible: true if image 2 is mostly saree cloth (any part of it); false if it is mostly background, a face, or another object."""

def check_input(body, saree):
    r = ask([body, saree], INPUT_CHECK, 300)
    # Only clear problems stop the customer; the rest is logged.
    keys = JOB.get("input_keys", ["one_woman", "face_clear_and_sharp", "saree_fabric_visible"])
    bad = [k for k in keys if r.get(k) is False]
    return (len(bad) == 0 and "_raw" not in r), bad, r

READ = """You are a textile expert for South Indian sarees. Describe ONLY the saree in this photo, precisely, for a tailor who cannot see it.
Return only JSON: {"body_colour": "", "body_pattern": "", "border_colour": "", "border_width": "thin|medium|wide", "border_motifs": "", "zari": "gold|silver|copper|none", "pallu_colour": "", "pallu_motifs": "", "fabric": "silk|cotton|art silk|georgette|other", "sheen": "matte|soft|high"}"""

OUTPUT_CHECK = """You check pictures for a family saree shop. Image 1: the customer's photo. Image 2: the real saree cloth. Image 3: the NEW picture ({view} view){extra}.
The drape should be {drape_name}: {drape_short}. The blouse should be {blouse}, high round neck, {sleeves} sleeves.
Look at image 3 carefully. From this list, name only the problems you can clearly see. If you are not sure, leave it out.
- cleavage_or_bare_skin: any skin showing at the chest, stomach, waist or back, even a thin strip between blouse and saree, or see-through cloth over skin
- added_jewellery: jewellery, flowers, bindi or accessories that are not in image 1
- different_face: her face or skin tone clearly differs from {who}
- saree_colour_wrong: the saree's main colour or border colour clearly differs from image 2
- saree_pattern_wrong: the saree's motifs clearly differ from image 2
- wrong_drape: clearly a different drape style
- blouse_wrong: blouse colour or neckline clearly wrong
- bad_body: extra or missing fingers, arms or feet, or a twisted body
- not_real: looks painted, plastic, blurry or broken
Return only JSON: {{"problems": [], "score": 0, "fix": ""}}
score is overall quality 0-10. fix is under 25 words, or empty."""

# A 7B checker misjudges colours and faces often, so only modesty and added jewellery block a picture; the rest decide retries.
HARD = {"cleavage_or_bare_skin", "added_jewellery"}
SOFT = {"different_face", "saree_colour_wrong", "saree_pattern_wrong", "wrong_drape", "blouse_wrong", "bad_body", "not_real"}

def check_output(body, saree, img, view, front=None):
    from drapes import DRAPES, colour_name
    d = DRAPES[JOB["drape"]]
    q = OUTPUT_CHECK.format(view=view, extra=", Image 4: the approved front view" if front else "", drape_name=d["name"], drape_short=d["short"],
                            blouse="solid " + colour_name(JOB), sleeves=JOB.get("sleeves", "elbow"), who="image 4" if front else "image 1")
    torch.cuda.empty_cache()
    imgs = [body, saree, img] if not front else [front, saree, img]
    if front:
        q = q.replace("Image 1: the customer's photo", "Image 1: the approved front view").replace(", Image 4: the approved front view", "").replace("image 4", "image 1")
    try:
        r = ask(imgs, q, 160)
    except torch.OutOfMemoryError:
        torch.cuda.empty_cache(); log("checker ran out of memory; picture kept unchecked")
        return False, 0, "", {"unchecked": True}
    log("checker said", str(r)[:300])
    if "_raw" in r:
        return False, 0, "", r
    probs = {str(p).strip().lower() for p in (r.get("problems") or []) if isinstance(p, str)}
    hard, soft = probs & HARD, probs & SOFT
    try: score = float(r.get("score") or 0)
    except Exception: score = 0.0
    score = score - 3 * len(hard) - len(soft)
    ok = not hard and len(soft) <= 1
    r["modesty_fail"] = "cleavage_or_bare_skin" in probs
    # Turn the problems into fixed, known-good instructions rather than the checker's own words.
    FIX = {"cleavage_or_bare_skin": "Cover all skin at the chest, stomach and waist: make the blouse longer and spread the pallu wider.",
           "added_jewellery": "Remove every jewellery item or accessory that is not in her photo.",
           "different_face": "Keep her face exactly as in her photo.",
           "saree_colour_wrong": "Copy the saree colours exactly from the saree picture.",
           "saree_pattern_wrong": "Copy the saree motifs and border exactly from the saree picture.",
           "wrong_drape": "Follow the drape description exactly.",
           "blouse_wrong": f"The blouse must be solid {colour_name(JOB)} with a high round neck.",
           "bad_body": "Natural hands, arms and body.", "not_real": "Photorealistic, sharp, natural light."}
    return ok, score, " ".join(FIX[p] for p in sorted(probs) if p in FIX), r

# ---------- prompts ----------
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from drapes import DRAPES, build_prompt

def make(images, prompt, seed, h, w):
    SIZES[:] = [int(JOB.get("cond_her", 1024)) ** 2] + [int(JOB.get("cond_other", 640)) ** 2] * (len(images) - 1)
    lat = pipe(image=images, prompt=prompt, negative_prompt=" ", true_cfg_scale=1.0, num_inference_steps=STEPS,
               generator=torch.manual_seed(seed), height=h, width=w, output_type="latent").images
    out = decode(lat, h, w)
    a = np.asarray(out)
    if a.mean() < 3 or np.isnan(a).any():
        raise RuntimeError("black or broken image (number overflow on this GPU)")
    return out

def upscale(img):
    if not JOB.get("upscale", True):
        return img
    try:
        import spandrel
        global _up
        if "_up" not in globals():
            p = hf_hub_download("ai-forever/Real-ESRGAN", "RealESRGAN_x2.pth")
            _up = spandrel.ModelLoader().load_from_file(p).to("cuda:0").eval().half()
        torch.cuda.empty_cache(); t = torch.from_numpy(np.asarray(img)).permute(2, 0, 1)[None].float().div(255).half().to("cuda:0")
        with torch.no_grad():
            o = _up(t)
        o = (o[0].clamp(0, 1).permute(1, 2, 0).float().cpu().numpy() * 255).round().astype("uint8")
        torch.cuda.empty_cache()
        return Image.fromarray(o)
    except Exception as e:
        log("upscale skipped", repr(e)[:200]); return img

def main():
    body, saree = fetch(JOB["body"]), fetch(JOB["saree"])
    refs = {k: [fetch(u) for u in v] for k, v in (JOB.get("refs") or {}).items()}
    progress("checking_input", 22, "Checking your photo")
    ok, bad, raw = check_input(body, saree)
    log("input check", ok, bad, raw)
    if not ok and JOB.get("strict_input", True):
        plain = {"one_woman": "Only one person should be in the photo.", "face_clear_and_sharp": "Her face needs to be clear and in focus.",
                 "saree_fabric_visible": "Hold the saree open inside the box so the cloth fills it."}
        post("rejected", {"problem": " ".join(plain.get(k, "") for k in bad).strip() or str(raw.get("problem") or "Please retake the photo."), "checks": raw})
        return
    facts = ask([saree], READ, 300)
    log("saree facts", facts)
    W, H = int(JOB.get("width", 768)), int(JOB.get("height", 1024))
    cands, tries = int(JOB.get("candidates", 1)), int(JOB.get("tries", 2))
    front = None
    views = JOB.get("views", ["front", "back", "side"])
    for vi, view in enumerate(views):
        base = 30 + vi * 22
        best, fix = None, ""
        for t in range(tries if view == "front" else int(JOB.get("tries_other", 1))):
            for c in range(cands):
                progress(view, base + int((t * cands + c) / (tries * cands) * 18), f"Making the {view} view")
                prompt = build_prompt(JOB, facts, view, fix)
                imgs = ([body, saree] if view == "front" else [front, saree]) + refs.get(view, [])[:1]
                try:
                    img = make(imgs, prompt, 1000 * t + 17 * c + vi, H, W)
                except torch.OutOfMemoryError:
                    torch.cuda.empty_cache(); log(view, "ran out of GPU memory; trying again"); continue
                ok, score, why, raw = check_output(body, saree, img, view, front if view != "front" else None)
                log(view, "try", t, "cand", c, "ok", ok, "score", score, why[:200])
                if not JOB.get("callback"): img.save(f"cand_{view}_{t}_{c}.jpg", quality=90)
                if best is None or (ok and not best[0]) or (ok == best[0] and score > best[1]):
                    best = (ok, score, img, raw)
                if not ok:
                    fix = why
            if best and best[0]:
                break
        # Never show a picture the checker flagged for modesty. Otherwise show the best one, marked if it did not pass.
        if best is None:
            if view == "front":
                post("failed", {"problem": "The free GPU ran out of memory. Please try again."}); return
            continue
        if best[3].get("modesty_fail"):
            if view == "front":
                post("failed", {"problem": "The picture didn't pass the modesty check. Please try again.", "checks": best[3]})
                return
            continue
        img = upscale(best[2])
        if view == "front":
            front = best[2]
        post("view", {"view": view, "image": to_b64(img), "passed": bool(best[0]), "checks": best[3]})
    progress("done", 100, "Done")
    post("done", {})

try:
    main()
except Exception as e:
    traceback.print_exc()
    post("failed", {"problem": "Something went wrong while making the pictures. Please try again.", "detail": repr(e)[:300]})
