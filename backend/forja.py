"""Forja3D - orquestrador local: texto, imagem ou modelo 3D -> malha de QUADS pronta para impressão e jogos.

Uso:
  python forja.py entrada [--saida pasta] [--faces 60000] [--textura 2048]

entrada:
  - modelo (.glb .gltf .obj .fbx .stl .ply): pula a IA e vai direto para o Blender;
  - imagem (.png .jpg .jpeg .webp): IA (motores Hugging Face) -> Blender;
  - texto entre aspas: FLUX (texto -> imagem) -> IA (imagem -> 3D) -> Blender.
HF_TOKEN no ambiente é usado nas chamadas HF. BLENDER no ambiente aponta o blender.exe.
"""
import argparse, os, re, shutil, subprocess, sys, time, unicodedata
from gradio_client import Client, handle_file

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUADS = os.path.join(RAIZ, "blender", "quads.py")
BLENDERS = [
    r"C:\Users\leona\Jogos\ferramentas\blender-4.5.16-windows-x64\blender.exe",
    r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe",
]
MODELOS = {".glb", ".gltf", ".obj", ".fbx", ".stl", ".ply"}
IMAGENS = {".png", ".jpg", ".jpeg", ".webp"}


def cliente(space):
    return Client(space, token=os.environ.get("HF_TOKEN") or None, verbose=False)


def texto_para_imagem(prompt):
    c = cliente("black-forest-labs/FLUX.1-schnell")
    img, _seed = c.predict(
        prompt=f"{prompt}, single object, full body, centered, plain white background, highly detailed, 3d render",
        seed=0, randomize_seed=True, width=1024, height=1024, num_inference_steps=4, api_name="/infer")
    return img


def hunyuan(space):
    def f(img):
        d = cliente(space).predict(image=handle_file(img), steps=30, guidance_scale=5.0, seed=1234,
            octree_resolution=384, check_box_rembg=True, num_chunks=8000, randomize_seed=True, api_name="/generation_all")
        return d[1] or d[0]
    return f


def trellis2(img):
    c = cliente("microsoft/TRELLIS.2")
    try: c.predict(api_name="/start_session")
    except Exception: pass
    prep = c.predict(input=handle_file(img), api_name="/preprocess_image")
    return c.predict(image=prep, seed=1, resolution="1024", decimation_target=180000, texture_size=2048, api_name="/generate_glb")


def trellis(img):
    c = cliente("trellis-community/TRELLIS")
    try: c.predict(api_name="/start_session")
    except Exception: pass
    prep = c.predict(image=handle_file(img), api_name="/preprocess_image")
    d = c.predict(image=prep, multiimages=[], seed=1, ss_guidance_strength=7.5, ss_sampling_steps=12, slat_guidance_strength=3.0,
                  slat_sampling_steps=12, multiimage_algo="stochastic", mesh_simplify=0.95, texture_size=2048, api_name="/generate_and_extract_glb")
    return d[1]


# Ordem de preferência: o primeiro que devolver arquivo vence
MOTORES = [("trellis2", trellis2), ("hunyuan21", hunyuan("tencent/Hunyuan3D-2.1")),
           ("hunyuan2", hunyuan("tencent/Hunyuan3D-2")), ("trellis", trellis)]


def caminho(x):
    if isinstance(x, (list, tuple)):
        for y in x:
            p = caminho(y)
            if p: return p
    if isinstance(x, dict): x = x.get("value") or x.get("path")
    return x if isinstance(x, str) and os.path.exists(x) else None


def imagem_para_3d(img):
    """Uma passada pelos motores. Cota esgotada ou erro vira linha no relatório; não fica em loop."""
    erros = []
    for nome, f in MOTORES:
        try:
            p = caminho(f(img))
            if p:
                print(f"motor {nome} ok", flush=True)
                return nome, p
            erros.append(f"{nome}: sem arquivo na resposta")
        except Exception as e:
            erros.append(f"{nome}: {str(e)[:150]}")
        print(erros[-1], flush=True)
    raise RuntimeError("nenhum motor de IA devolveu modelo:\n" + "\n".join(erros))


def achar_blender():
    b = os.environ.get("BLENDER") or next((p for p in BLENDERS if os.path.exists(p)), None)
    if not b: sys.exit("Blender não encontrado: defina a variável BLENDER com o caminho do blender.exe")
    return b


def esperar_blender():
    """PC fraco: nunca dois Blender ao mesmo tempo."""
    while True:
        out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq blender.exe", "/NH"], capture_output=True, text=True).stdout
        if "blender.exe" not in out.lower(): return
        print("outro blender.exe rodando; esperando terminar...", flush=True)
        time.sleep(30)


def blender_quads(entrada, pasta, faces, textura):
    esperar_blender()
    subprocess.run([achar_blender(), "-b", "-P", QUADS, "--", entrada, pasta, str(faces), str(textura)], check=True)


def slug(t):
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "_", t.lower()).strip("_")[:40] or "modelo"


def main():
    ap = argparse.ArgumentParser(description="Forja3D: texto/imagem/modelo -> malha de quads (Blender).")
    ap.add_argument("entrada")
    ap.add_argument("--saida", default=os.path.join(RAIZ, "saida"))
    ap.add_argument("--faces", type=int, default=60000)
    ap.add_argument("--textura", type=int, default=2048)
    a = ap.parse_args()

    if os.path.isfile(a.entrada):
        ext = os.path.splitext(a.entrada)[1].lower()
        nome = os.path.splitext(os.path.basename(a.entrada))[0]
        pasta = os.path.join(a.saida, nome)
        os.makedirs(pasta, exist_ok=True)
        if ext in MODELOS:
            blender_quads(os.path.abspath(a.entrada), pasta, a.faces, a.textura)
            return print("PRONTO", pasta)
        if ext not in IMAGENS:
            sys.exit(f"formato não suportado: {ext}")
        img = os.path.abspath(a.entrada)
    else:
        nome = slug(a.entrada)
        pasta = os.path.join(a.saida, nome)
        os.makedirs(pasta, exist_ok=True)
        img = texto_para_imagem(a.entrada)

    shutil.copy(img, os.path.join(pasta, "conceito" + os.path.splitext(img)[1]))
    motor, bruto = imagem_para_3d(img)
    modelo = os.path.join(pasta, f"ia_{motor}{os.path.splitext(bruto)[1]}")
    shutil.copy(bruto, modelo)
    blender_quads(modelo, pasta, a.faces, a.textura)
    print("PRONTO", pasta)


if __name__ == "__main__":
    main()
