// Motores de IA gratuitos. Cada etapa tenta vários provedores em ordem; se um falhar (fila, cota, fora do ar), vai para o próximo.
import { Client, handle_file } from "https://cdn.jsdelivr.net/npm/@gradio/client@2/dist/index.min.js";

const conectar = (space, token) => Client.connect(space, token ? { hf_token: token } : {});
async function chamar(app, rota, dados) {
  try { return (await app.predict(rota, dados)).data; }
  catch (e) { throw new Error(e?.message || e?.title || String(e)); } // gradio rejeita com objeto de status
}
// Acha a primeira URL de arquivo 3D numa resposta do gradio (FileData, Model3D, Download...).
export function acharUrl3D(x) {
  if (!x) return null;
  if (typeof x === "string") return /\.(glb|gltf|obj|ply)(\?|$)/i.test(x) ? x : null;
  if (Array.isArray(x)) { for (const y of x) { const u = acharUrl3D(y); if (u) return u; } return null; }
  if (typeof x === "object") {
    if (x.url && /\.(glb|gltf|obj|ply)(\?|$)/i.test(x.path || x.orig_name || x.url)) return x.url;
    for (const k of ["value", "url", "path"]) { const u = acharUrl3D(x[k]); if (u) return u; }
  }
  return null;
}
// Acha a primeira imagem numa resposta do gradio (Image ou Gallery).
const acharImagem = (x) => {
  if (!x || typeof x !== "object") return null;
  if (Array.isArray(x)) { for (const y of x) { const u = acharImagem(y); if (u) return u; } return null; }
  return x.url || acharImagem(x.image ?? x.value);
};
const baixarBlob = async (u) => {
  if (!u) throw new Error("resposta sem arquivo");
  const r = await fetch(u); if (!r.ok) throw new Error(`download ${r.status}`); return r.blob();
};

/* ---------------- texto -> imagem (ordem: qualidade) ---------------- */
// Pollinations ficou de fora: exige Turnstile (verificação anti-robô) para chamadas do navegador.
const sufixo = ", single object, entire object visible, centered, plain white background, studio lighting, highly detailed, 3d model render";
const flux = (space, extra) => async (prompt, token) => {
  const app = await conectar(space, token);
  const [img] = await chamar(app, "/infer", { prompt: prompt + sufixo, seed: 0, randomize_seed: true, width: 1024, height: 1024, ...extra });
  return baixarBlob(img.url);
};
export const MOTORES_IMAGEM = [
  { nome: "Z-Image-Turbo (Alibaba)", rodar: async (prompt, token) => {
    const app = await conectar("Tongyi-MAI/Z-Image-Turbo", token);
    const [galeria] = await chamar(app, "/generate", { prompt: prompt + sufixo, resolution: "1024x1024 ( 1:1 )", seed: 42, steps: 8, shift: 3.0, random_seed: true });
    return baixarBlob(acharImagem(galeria));
  } },
  { nome: "FLUX.1-dev", rodar: flux("black-forest-labs/FLUX.1-dev", { guidance_scale: 3.5, num_inference_steps: 28 }) },
  { nome: "FLUX.1-schnell", rodar: flux("black-forest-labs/FLUX.1-schnell", { num_inference_steps: 4 }) },
  { nome: "FLUX.1-merged", rodar: flux("multimodalart/FLUX.1-merged", { guidance_scale: 3.5, num_inference_steps: 8 }) },
];

/* ---------------- imagem -> 3D (ordem: qualidade) ---------------- */
// detalhe: 256 | 384 | 512. textura: bool. Retorna Blob GLB.
// TRELLIS.2 aceita decimation_target entre 100000 e 500000.
const FACES = { 256: 100000, 384: 200000, 512: 400000 };
const semente = () => (Math.random() * 1e6) | 0;

const hunyuan = (space) => async (img, o, token) => {
  const app = await conectar(space, token);
  const d = await chamar(app, o.textura ? "/generation_all" : "/shape_generation", {
    image: handle_file(img), steps: o.passos, guidance_scale: 5.0, seed: 1234, octree_resolution: o.detalhe,
    check_box_rembg: true, num_chunks: 8000, randomize_seed: true,
  });
  return baixarBlob(acharUrl3D(o.textura ? [d[1], d[0]] : d[0]));
};

export const MOTORES_3D = [
  // resolution "1024" exige conta PRO no ZeroGPU (duração 360s); grátis usa "512".
  { id: "trellis2", nome: "TRELLIS.2 (Microsoft)", rodar: async (img, o, token) => {
    const app = await conectar("microsoft/TRELLIS.2", token);
    await chamar(app, "/start_session", {}).catch(() => {});
    const [prep] = await chamar(app, "/preprocess_image", { input: handle_file(img) });
    const d = await chamar(app, "/generate_glb", {
      image: prep, seed: semente(), resolution: "512",
      decimation_target: FACES[o.detalhe], texture_size: o.textura ? 2048 : 1024,
    });
    return baixarBlob(acharUrl3D(d));
  } },
  { id: "hy21", nome: "Hunyuan3D 2.1 (Tencent)", rodar: hunyuan("tencent/Hunyuan3D-2.1") },
  { id: "hy2", nome: "Hunyuan3D 2.0 (Tencent)", rodar: hunyuan("tencent/Hunyuan3D-2") },
  // Só malha (sem textura): o gen_shape não gera textura, então o botão de textura não se aplica.
  { id: "frogleo", nome: "Image-to-3D (frogleo)", rodar: async (img, o, token) => {
    const app = await conectar("frogleo/Image-to-3D", token);
    const d = await chamar(app, "/gen_shape", {
      image: handle_file(img), steps: o.passos, guidance_scale: 5.5, seed: 1234, octree_resolution: o.detalhe,
      num_chunks: 8000, target_face_num: 10000, randomize_seed: true,
    });
    return baixarBlob(new URL(d[2], "https://frogleo-image-to-3d.hf.space").href); // d[2]: caminho /static/...glb
  } },
  { id: "trellis", nome: "TRELLIS (comunidade)", rodar: async (img, o, token) => {
    const app = await conectar("trellis-community/TRELLIS", token);
    await chamar(app, "/start_session", {}).catch(() => {});
    const [prep] = await chamar(app, "/preprocess_image", { image: handle_file(img) });
    const d = await chamar(app, "/generate_and_extract_glb", {
      image: prep, multiimages: [], seed: semente(), ss_guidance_strength: 7.5, ss_sampling_steps: 12,
      slat_guidance_strength: 3.0, slat_sampling_steps: 12, multiimage_algo: "stochastic",
      mesh_simplify: o.detalhe >= 512 ? 0.9 : 0.95, texture_size: o.textura ? 2048 : 1024,
    });
    return baixarBlob(acharUrl3D([d[1], d[2], d[0]]));
  } },
  // Não validado: o Space devolveu AppError genérico em ~4s nos testes (causa não visível). Fica por último.
  { id: "sf3d", nome: "Stable Fast 3D (rápido)", rodar: async (img, o, token) => {
    const app = await conectar("stabilityai/stable-fast-3d", token);
    const d = await chamar(app, "/run_button", { input_image: handle_file(img), foreground_ratio: 0.85, remesh_option: "None", vertex_count: -1, texture_size: 1024 });
    return baixarBlob(acharUrl3D(d));
  } },
];

// Servidor próprio (Colab/Kaggle rodando o app Hunyuan3D-2): mesma API do Space oficial.
export const motorProprio = (url) => ({ id: "proprio", nome: "Servidor próprio", rodar: hunyuan(url.replace(/\/+$/, "")) });

/** Tenta cada motor em ordem; avisa(nomeDoMotor, tentativa) a cada troca. Retorna {blob, motor}. */
export async function emCadeia(motores, args, avisa) {
  const erros = [];
  for (const m of motores) {
    avisa?.(m.nome, erros.length);
    try { return { blob: await m.rodar(...args), motor: m.nome }; }
    catch (e) { erros.push(`${m.nome}: ${e.message}`); console.warn("[forja3d]", m.nome, e); }
  }
  const err = new Error(erros.join("\n"));
  err.cota = erros.some((x) => /quota|limit|ZeroGPU/i.test(x));
  throw err;
}
