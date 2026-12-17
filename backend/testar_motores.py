"""Tenta gerar um modelo 3D com cada motor gratuito até um funcionar (espera a cota de GPU voltar).
Uso: python testar_motores.py imagem.jpg pasta_saida [minutos_entre_tentativas] [max_horas]
"""
import os, shutil, sys, time
from gradio_client import Client, handle_file

def hunyuan(space):
    def f(img):
        d = Client(space, verbose=False).predict(image=handle_file(img), steps=30, guidance_scale=5.0, seed=1234,
            octree_resolution=384, check_box_rembg=True, num_chunks=8000, randomize_seed=True, api_name="/generation_all")
        return d[1] or d[0]
    return f

def trellis2(img):
    c = Client("microsoft/TRELLIS.2", verbose=False)
    try: c.predict(api_name="/start_session")
    except Exception: pass
    prep = c.predict(input=handle_file(img), api_name="/preprocess_image")
    return c.predict(image=prep, seed=1, resolution="1024", decimation_target=180000, texture_size=2048, api_name="/generate_glb")

def trellis(img):
    c = Client("trellis-community/TRELLIS", verbose=False)
    try: c.predict(api_name="/start_session")
    except Exception: pass
    prep = c.predict(image=handle_file(img), api_name="/preprocess_image")
    d = c.predict(image=prep, multiimages=[], seed=1, ss_guidance_strength=7.5, ss_sampling_steps=12, slat_guidance_strength=3.0,
                  slat_sampling_steps=12, multiimage_algo="stochastic", mesh_simplify=0.95, texture_size=2048, api_name="/generate_and_extract_glb")
    return d[1]

MOTORES = [("trellis2", trellis2), ("hunyuan21", hunyuan("tencent/Hunyuan3D-2.1")), ("hunyuan2", hunyuan("tencent/Hunyuan3D-2")), ("trellis", trellis)]

def caminho(x):
    if isinstance(x, (list, tuple)):
        for y in x:
            p = caminho(y)
            if p: return p
    if isinstance(x, dict): x = x.get("value") or x.get("path")
    return x if isinstance(x, str) and os.path.exists(x) else None

if __name__ == "__main__":
    img, saida = sys.argv[1], sys.argv[2]
    pausa, horas = float(sys.argv[3]) if len(sys.argv) > 3 else 15, float(sys.argv[4]) if len(sys.argv) > 4 else 8
    os.makedirs(saida, exist_ok=True)
    fim = time.time() + horas * 3600
    while time.time() < fim:
        for nome, f in MOTORES:
            try:
                p = caminho(f(img))
                if p:
                    destino = os.path.join(saida, f"{nome}{os.path.splitext(p)[1]}")
                    shutil.copy(p, destino)
                    print("SUCESSO", nome, destino, os.path.getsize(destino), flush=True)
                    sys.exit(0)
                print(time.strftime("%H:%M"), nome, "sem arquivo na resposta", flush=True)
            except Exception as e:
                print(time.strftime("%H:%M"), nome, str(e)[:150], flush=True)
        time.sleep(pausa * 60)
    sys.exit(1)
