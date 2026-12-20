# Feasibility test on Kaggle free GPUs (2x T4): Qwen-Image-Edit-2511 (Apache 2.0), GGUF Q4_K_M + Lightning 4-step LoRA.
import os, sys, time, warnings, subprocess, json
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1"); os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True"); warnings.filterwarnings("ignore")
T0 = time.time()
def log(*a): print(f"[{time.time()-T0:6.1f}s]", *a, flush=True)
subprocess.run("nvidia-smi --query-gpu=name,memory.total --format=csv; df -h /kaggle/working /tmp | tail -2; free -g | head -2", shell=True)
if not os.environ.get("SKIP_PIP"): subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-q", "-U", "git+https://github.com/huggingface/diffusers", "transformers>=4.51", "accelerate", "gguf>=0.10", "bitsandbytes", "peft", "huggingface_hub[hf_transfer]"], check=True)
os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
log("installed")
import torch
import diffusers, transformers
diffusers.utils.logging.set_verbosity_error(); transformers.utils.logging.set_verbosity_error()
diffusers.utils.logging.disable_progress_bar(); transformers.utils.logging.disable_progress_bar()
from huggingface_hub import hf_hub_download
from diffusers import QwenImageEditPlusPipeline, QwenImageTransformer2DModel, GGUFQuantizationConfig, FlowMatchEulerDiscreteScheduler
from transformers import Qwen2_5_VLForConditionalGeneration, BitsAndBytesConfig
from diffusers.utils import load_image
import math

DT = {"fp16": torch.float16, "bf16": torch.bfloat16, "fp32": torch.float32}[os.environ.get("DT", "fp32")]
TE_DT = torch.bfloat16 if os.environ.get("TE_DT", "bf16") == "bf16" else torch.float16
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
gguf = hf_hub_download("unsloth/Qwen-Image-Edit-2511-GGUF", "qwen-image-edit-2511-Q4_K_M.gguf")
log("gguf downloaded")
tr = QwenImageTransformer2DModel.from_single_file(gguf, quantization_config=GGUFQuantizationConfig(compute_dtype=DT), torch_dtype=DT, config="Qwen/Qwen-Image-Edit-2511", subfolder="transformer")
log("transformer loaded")
te = Qwen2_5_VLForConditionalGeneration.from_pretrained("Qwen/Qwen-Image-Edit-2511", subfolder="text_encoder", quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=TE_DT), torch_dtype=TE_DT, device_map={"": 1})
log("text encoder loaded")
sched = FlowMatchEulerDiscreteScheduler.from_config({"base_image_seq_len": 256, "base_shift": math.log(3), "invert_sigmas": False, "max_image_seq_len": 8192, "max_shift": math.log(3), "num_train_timesteps": 1000, "shift": 1.0, "shift_terminal": None, "stochastic_sampling": False, "time_shift_type": "exponential", "use_beta_sigmas": False, "use_dynamic_shifting": True, "use_exponential_sigmas": False, "use_karras_sigmas": False})
pipe = QwenImageEditPlusPipeline.from_pretrained("Qwen/Qwen-Image-Edit-2511", transformer=tr, text_encoder=te, scheduler=sched, torch_dtype=DT)
try:
    pipe.load_lora_weights("lightx2v/Qwen-Image-Edit-2511-Lightning", weight_name=os.environ.get("LORA", "Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors"))
    STEPS = 4; log("lightning lora loaded")
except Exception as e:
    STEPS = 20; log("LORA FAILED, using 20 steps:", repr(e)[:400])
# Two free T4s: picture model on GPU 0, text encoder (also our checker) and VAE on GPU 1. Hooks move tensors between them.
from accelerate.hooks import add_hook_to_module, AlignDevicesHook
# The 20B picture model is split over both T4s block by block; hooks move the tensors between GPUs.
_tr = pipe.transformer
_n = len(_tr.transformer_blocks); _k = int(_n * float(os.environ.get("SPLIT", "0.66")))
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
pipe.set_progress_bar_config(disable=True)
# Reference pictures go in at 768x768 area instead of 1024x1024: about 40% fewer tokens, so it fits and runs faster.
import diffusers.pipelines.qwenimage.pipeline_qwenimage_edit_plus as _pep
_pep.VAE_IMAGE_SIZE = int(os.environ.get("COND", "768")) ** 2
# Qwen2.5-VL overflows in fp16, so it runs in bf16; its output is handed to the picture model in the picture model's dtype.
_orig_emb = pipe._get_qwen_prompt_embeds
def _emb(prompt=None, image=None, device=None, dtype=None):
    e, m = _orig_emb(prompt, image, device, torch.float32)
    log("prompt embeds nan:", torch.isnan(e).any().item(), "absmax", round(e.abs().max().item(), 1))
    return e.clamp(-60000, 60000).to(DT), m
pipe._get_qwen_prompt_embeds = _emb
# fp16 guards: T4 has no fast bf16, and Qwen-Image overflows fp16 in places. Clamp every linear/block output so an
# overflow can't turn into inf/NaN, and count where it happened.
HITS = {}
def _guard(name, count):
    def hook(mod, inp, out):
        def fix(t):
            if isinstance(t, torch.Tensor) and t.dtype == torch.float16:
                if count:
                    m = torch.maximum(t.amax().float().abs(), t.amin().float().abs())
                    k = (name, t.device.index)
                    HITS[k] = torch.maximum(HITS[k], m) if k in HITS else m
                return torch.nan_to_num_(t, nan=0.0, posinf=6e4, neginf=-6e4)
            return t
        if isinstance(out, tuple): return tuple(fix(t) for t in out)
        return fix(out)
    return hook
if DT == torch.float16 and os.environ.get("GUARD", "1") == "1":
    for _n, _m in pipe.transformer.named_modules():
        if isinstance(_m, torch.nn.Linear) or _n.count(".") == 1 and _n.startswith("transformer_blocks."):
            _m.register_forward_hook(_guard(_n, not isinstance(_m, torch.nn.Linear)))
    log("fp16 guards on")
_venc = pipe.vae.encode
def _vae_encode(x, *a, **kw):
    r = _venc(x, *a, **kw); m = r.latent_dist.mode()
    log("vae encode nan:", torch.isnan(m).any().item(), "absmax", round(m.abs().max().item(), 2)); return r
pipe.vae.encode = _vae_encode
# The VAE decodes in fp32 (fp16 decode can turn black).
def decode(lat, h, w):
    lat = pipe._unpack_latents(lat, h, w, pipe.vae_scale_factor)
    log("latents nan:", torch.isnan(lat).any().item(), "absmax", round(lat.abs().max().item(), 2))
    pipe.vae.to(torch.float32); lat = lat.to(torch.float32)
    mean = torch.tensor(pipe.vae.config.latents_mean).view(1, -1, 1, 1, 1).to(lat.device, lat.dtype)
    std = 1.0 / torch.tensor(pipe.vae.config.latents_std).view(1, -1, 1, 1, 1).to(lat.device, lat.dtype)
    with torch.no_grad(): img = pipe.vae.decode(lat / std + mean, return_dict=False)[0][:, :, 0]
    pipe.vae.to(DT)
    return pipe.image_processor.postprocess(img, output_type="pil")[0]
log("pipeline ready")

person = load_image(os.environ.get("PERSON", "https://images.pexels.com/photos/35445207/pexels-photo-35445207.jpeg?w=1024"))
saree = load_image(os.environ.get("SAREE", "https://images.pexels.com/photos/10317113/pexels-photo-10317113.jpeg?w=1024"))
prompt = ("Image 1 is a woman. Image 2 is a saree fabric. Dress the woman from image 1 in the saree from image 2, draped in the Nivi style: "
          "neat front pleats tucked at the waist, the pallu goes over her left shoulder and falls down her back. She wears a matching short-sleeved blouse with a high round neckline. "
          "Keep her face, hair, skin tone, body shape, pose and background exactly the same. Keep the saree's exact colours, border and pattern. Fully covered chest, no jewellery added.")
for i in range(2):
    t = time.time()
    lat = pipe(image=[person, saree], prompt=prompt, negative_prompt=" ", true_cfg_scale=1.0, num_inference_steps=STEPS, generator=torch.manual_seed(42 + i), height=1024, width=768, output_type="latent").images
    out = decode(lat, 1024, 768)
    top = sorted(((round(v.item()), k[0]) for k, v in HITS.items()), reverse=True)[:6]
    log("largest block outputs:", top, "fp32 redos:", STATS["fp32_redo"]); STATS["fp32_redo"] = 0; HITS.clear()
    out.save(f"/kaggle/working/out{i}.png"); log(f"image {i} done in {time.time()-t:.1f}s")
    import numpy as np; a = np.asarray(out); log("mean pixel", a.mean(), "nan/black?" , a.mean() < 3)
log("peak vram GB", torch.cuda.max_memory_allocated() / 1e9)
