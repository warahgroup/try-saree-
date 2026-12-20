# Feasibility test on Kaggle free GPUs (2x T4): Qwen-Image-Edit-2511 (Apache 2.0), GGUF Q4_K_M + Lightning 4-step LoRA.
import os, sys, time, subprocess, json
T0 = time.time()
def log(*a): print(f"[{time.time()-T0:6.1f}s]", *a, flush=True)
subprocess.run("nvidia-smi --query-gpu=name,memory.total --format=csv; df -h /kaggle/working /tmp | tail -2; free -g | head -2", shell=True)
if not os.environ.get("SKIP_PIP"): subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-U", "git+https://github.com/huggingface/diffusers", "transformers>=4.51", "accelerate", "gguf>=0.10", "bitsandbytes", "peft", "huggingface_hub[hf_transfer]"], check=True)
os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
log("installed")
import torch
from huggingface_hub import hf_hub_download
from diffusers import QwenImageEditPlusPipeline, QwenImageTransformer2DModel, GGUFQuantizationConfig, FlowMatchEulerDiscreteScheduler
from transformers import Qwen2_5_VLForConditionalGeneration, BitsAndBytesConfig
from diffusers.utils import load_image
import math

DT = torch.float16 if os.environ.get("DT", "fp16") == "fp16" else torch.bfloat16
log("dtype", DT, "bf16 supported:", torch.cuda.is_bf16_supported())
gguf = hf_hub_download("unsloth/Qwen-Image-Edit-2511-GGUF", "qwen-image-edit-2511-Q4_K_M.gguf")
log("gguf downloaded")
tr = QwenImageTransformer2DModel.from_single_file(gguf, quantization_config=GGUFQuantizationConfig(compute_dtype=DT), torch_dtype=DT, config="Qwen/Qwen-Image-Edit-2511", subfolder="transformer")
log("transformer loaded")
te = Qwen2_5_VLForConditionalGeneration.from_pretrained("Qwen/Qwen-Image-Edit-2511", subfolder="text_encoder", quantization_config=BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=DT), torch_dtype=DT, device_map={"": 1})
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
from accelerate import dispatch_model
_tr = pipe.transformer
_dm = {name: 0 for name, _ in _tr.named_children() if name != "transformer_blocks"}
_n = len(_tr.transformer_blocks); _k = int(_n * float(os.environ.get("SPLIT", "0.58")))
_dm.update({f"transformer_blocks.{i}": (0 if i < _k else 1) for i in range(_n)})
dispatch_model(_tr, device_map=_dm, main_device=0)   # the 20B picture model is split over both T4s
pipe.vae.to("cuda:1")
add_hook_to_module(pipe.vae, AlignDevicesHook(execution_device="cuda:1", io_same_device=True))
add_hook_to_module(pipe.text_encoder, AlignDevicesHook(execution_device="cuda:1", io_same_device=True))
log("pipeline ready")

person = load_image(os.environ.get("PERSON", "https://images.pexels.com/photos/35445207/pexels-photo-35445207.jpeg?w=1024"))
saree = load_image(os.environ.get("SAREE", "https://images.pexels.com/photos/10317113/pexels-photo-10317113.jpeg?w=1024"))
prompt = ("Image 1 is a woman. Image 2 is a saree fabric. Dress the woman from image 1 in the saree from image 2, draped in the Nivi style: "
          "neat front pleats tucked at the waist, the pallu goes over her left shoulder and falls down her back. She wears a matching short-sleeved blouse with a high round neckline. "
          "Keep her face, hair, skin tone, body shape, pose and background exactly the same. Keep the saree's exact colours, border and pattern. Fully covered chest, no jewellery added.")
for i in range(2):
    t = time.time()
    out = pipe(image=[person, saree], prompt=prompt, negative_prompt=" ", true_cfg_scale=1.0, num_inference_steps=STEPS, generator=torch.manual_seed(42 + i), height=1024, width=768).images[0]
    out.save(f"/kaggle/working/out{i}.png"); log(f"image {i} done in {time.time()-t:.1f}s")
    import numpy as np; a = np.asarray(out); log("mean pixel", a.mean(), "nan/black?" , a.mean() < 3)
log("peak vram GB", torch.cuda.max_memory_allocated() / 1e9)
