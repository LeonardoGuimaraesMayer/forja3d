"""Texto -> imagem (FLUX) -> modelo 3D texturizado (Hunyuan3D 2.1), via Spaces gratuitos do Hugging Face.
Uso: python gerar.py "prompt" saida_dir
shortcut: Spaces gratuitos têm fila e cota por IP; para muitos usuários trocar por GPU paga (fal.ai/RunPod).
"""
import shutil, sys, os
from gradio_client import Client, handle_file

def texto_para_imagem(prompt: str) -> str:
    c = Client("black-forest-labs/FLUX.1-schnell")
    img, _seed = c.predict(
        prompt=f"{prompt}, single object, full body, centered, plain white background, highly detailed, 3d render",
        seed=0, randomize_seed=True, width=1024, height=1024, num_inference_steps=4,
        api_name="/infer")
    return img

def imagem_para_3d(img: str, detalhe: int = 512) -> tuple[str, str]:
    c = Client("tencent/Hunyuan3D-2.1")
    res = c.predict(image=handle_file(img), steps=30, guidance_scale=5.0, seed=1234,
                    octree_resolution=detalhe, check_box_rembg=True,
                    num_chunks=8000, randomize_seed=True, api_name="/generation_all")
    return res[0], res[1]  # malha sem textura, malha texturizada

if __name__ == "__main__":
    prompt, saida = sys.argv[1], sys.argv[2]
    os.makedirs(saida, exist_ok=True)
    img = texto_para_imagem(prompt)
    shutil.copy(img, os.path.join(saida, "conceito" + os.path.splitext(img)[1]))
    branco, textura = imagem_para_3d(img)
    shutil.copy(branco, os.path.join(saida, "malha_impressao" + os.path.splitext(branco)[1]))
    shutil.copy(textura, os.path.join(saida, "modelo_texturizado" + os.path.splitext(textura)[1]))
    print("ok", os.listdir(saida))

