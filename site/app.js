import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { OBJExporter } from "three/addons/exporters/OBJExporter.js";
import { amostrarCores, reduzirCores, malhaPrevia, geometriasImpressao, suavizar, gerar3MF, analisar } from "./impressao.js";
import { Client, handle_file } from "https://cdn.jsdelivr.net/npm/@gradio/client@2/dist/index.min.js";
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

// chave pública (anon); a segurança está nas políticas RLS do banco
const sb = createClient("https://fsfzkkxxxpqkmbabdjgu.supabase.co", "sb_publishable_PLWK5yVFYGlyfPLQG7pibg_2aGv8lH8");
const SPACE_IMG = "black-forest-labs/FLUX.1-schnell";
const SPACE_3D = "tencent/Hunyuan3D-2.1";
const DETALHES = [[256, "Rápido (256)"], [384, "Alto (384)"], [512, "Ultra (512)"]];

const $ = (s) => document.querySelector(s);
const st = { modo: "texto", arquivo: null, glbBlob: null, imgBlob: null, prompt: "", objeto: null, girar: true, user: null };

/* ---------- interface ---------- */
document.querySelectorAll(".aba").forEach((b) => b.onclick = () => {
  document.querySelectorAll(".aba").forEach((x) => x.classList.toggle("ativa", x === b));
  $("#aba-criar").hidden = b.dataset.aba !== "criar";
  $("#aba-galeria").hidden = b.dataset.aba !== "galeria";
  if (b.dataset.aba === "galeria") carregarGaleria(); else redimensionar();
});
document.querySelectorAll(".modo-btn").forEach((b) => b.onclick = () => {
  st.modo = b.dataset.modo;
  document.querySelectorAll(".modo-btn").forEach((x) => x.classList.toggle("ativo", x === b));
  $("#campo-texto").hidden = st.modo !== "texto";
  $("#campo-imagem").hidden = st.modo !== "imagem";
});
document.querySelectorAll(".sugestoes button").forEach((b) => b.onclick = () => $("#prompt").value = b.dataset.p);
$("#detalhe").oninput = (e) => $("#detalhe-v").textContent = DETALHES[e.target.value][1];
$("#passos").oninput = (e) => $("#passos-v").textContent = e.target.value;
$("#hf").value = localStorage.getItem("hf_token") || "";
$("#hf").onchange = (e) => localStorage.setItem("hf_token", e.target.value.trim());

const soltar = $("#soltar");
function usarArquivo(f) {
  if (!f || !f.type.startsWith("image/")) return;
  st.arquivo = f;
  $("#previa").src = URL.createObjectURL(f); $("#previa").hidden = false; $("#soltar-txt").hidden = true;
}
$("#arquivo").onchange = (e) => usarArquivo(e.target.files[0]);
soltar.ondragover = (e) => { e.preventDefault(); soltar.classList.add("sobre"); };
soltar.ondragleave = () => soltar.classList.remove("sobre");
soltar.ondrop = (e) => { e.preventDefault(); soltar.classList.remove("sobre"); usarArquivo(e.dataTransfer.files[0]); };

function status(txt, classe = "", carregando = false) {
  $("#status").innerHTML = `<span class="${classe}">${txt}</span>` + (carregando ? '<div class="barra"><i></i></div>' : "");
}

/* ---------- geração (Spaces gratuitos do Hugging Face) ---------- */
async function rodar(space, rota, dados, rotulo) {
  const token = localStorage.getItem("hf_token") || undefined;
  const app = await Client.connect(space, token ? { hf_token: token } : {});
  status(`${rotulo}…`, "", true);
  try {
    return (await app.predict(rota, dados)).data;
  } catch (e) {
    throw new Error(e?.message || e?.title || String(e)); // gradio rejeita com objeto de status, não Error
  }
}

$("#gerar").onclick = async () => {
  const botao = $("#gerar");
  let imagem;
  if (st.modo === "texto") {
    st.prompt = $("#prompt").value.trim();
    if (!st.prompt) return status("Escreva o que quer gerar.", "erro");
  } else if (!st.arquivo) return status("Escolha uma imagem.", "erro");

  botao.disabled = true; document.body.classList.add("gerando");
  try {
    if (st.modo === "texto") {
      const [img] = await rodar(SPACE_IMG, "/infer", {
        prompt: `${st.prompt}, single object, entire object visible, centered, plain white background, studio lighting, highly detailed, 3d model render`,
        seed: 0, randomize_seed: true, width: 1024, height: 1024, num_inference_steps: 4,
      }, "1/2 · criando imagem conceito");
      st.imgBlob = await (await fetch(img.url)).blob();
    } else {
      st.imgBlob = st.arquivo; st.prompt = st.arquivo.name;
    }
    imagem = handle_file(st.imgBlob);
    $("#conceito").src = URL.createObjectURL(st.imgBlob); $("#conceito").hidden = false;

    const comTextura = $("#textura").checked;
    const saida = await rodar(SPACE_3D, comTextura ? "/generation_all" : "/shape_generation", {
      image: imagem, steps: +$("#passos").value, guidance_scale: 5.0, seed: 1234,
      octree_resolution: DETALHES[$("#detalhe").value][0], check_box_rembg: true,
      num_chunks: 8000, randomize_seed: true,
    }, `2/2 · esculpindo em 3D${comTextura ? " + pintando textura" : ""}`);
    const arq = comTextura ? (saida[1] || saida[0]) : saida[0];
    st.glbBlob = await (await fetch(arq.url)).blob();
    await mostrarModelo(st.glbBlob);
    status("Pronto! Gire com o mouse, exporte ou salve.", "ok");
  } catch (e) {
    const cota = /quota|limit/i.test(e.message);
    status(cota ? "Cota grátis de GPU esgotada. Espere um pouco ou coloque um token Hugging Face em Avançado." : `Erro: ${e.message}`, "erro");
  } finally {
    botao.disabled = false; document.body.classList.remove("gerando");
  }
};

/* ---------- visualizador ---------- */
const canvas = $("#cena");
const render = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
render.setPixelRatio(Math.min(devicePixelRatio, 2));
render.toneMapping = THREE.ACESFilmicToneMapping;
const cena = new THREE.Scene();
cena.environment = new THREE.PMREMGenerator(render).fromScene(new RoomEnvironment(), 0.04).texture;
const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
cam.position.set(2.2, 1.4, 2.2);
const ctl = new OrbitControls(cam, canvas); ctl.enableDamping = true;
const luz = new THREE.DirectionalLight(0xffffff, 1.5); luz.position.set(3, 5, 2); cena.add(luz);
const chao = new THREE.GridHelper(4, 40, 0x33373f, 0x1e2127); cena.add(chao);

const argila = new THREE.MeshStandardMaterial({ color: 0xc9c2b6, roughness: 0.75 });
const arame = new THREE.MeshBasicMaterial({ color: 0xff9a52, wireframe: true });
const coresMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });

function redimensionar() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  if (!w || !h) return;
  render.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
}
addEventListener("resize", redimensionar); redimensionar();
render.setAnimationLoop(() => {
  if (st.objeto && st.girar) st.objeto.rotation.y += 0.004;
  ctl.update(); render.render(cena, cam);
});

async function mostrarModelo(blob) {
  const gltf = await new GLTFLoader().parseAsync(await blob.arrayBuffer(), "");
  if (st.objeto) cena.remove(st.objeto);
  st.cores = null; $("#paleta").innerHTML = ""; $("#ficha").hidden = true;
  const obj = gltf.scene;
  // normaliza: altura 1, centrado, apoiado no chão
  const caixa = new THREE.Box3().setFromObject(obj), tam = caixa.getSize(new THREE.Vector3());
  const k = 1 / Math.max(tam.y, 1e-6);
  obj.scale.setScalar(k);
  const c = caixa.getCenter(new THREE.Vector3());
  obj.position.set(-c.x * k, -caixa.min.y * k, -c.z * k);
  const grupo = new THREE.Group(); grupo.add(obj);
  let tris = 0;
  obj.traverse((m) => { if (m.isMesh) { m.userData.original = m.material; tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; } });
  cena.add(grupo); st.objeto = grupo;
  ctl.target.set(0, 0.5, 0); cam.position.set(1.8, 1.2, 1.8);
  $("#info").textContent = `${Math.round(tris).toLocaleString("pt-BR")} triângulos · proporção ${(tam.x / tam.y).toFixed(2)} × 1 × ${(tam.z / tam.y).toFixed(2)}`;
  $("#vazio").hidden = true; $("#ferramentas").hidden = false; $("#impressao").hidden = false;
  aplicarVisual("textura"); redimensionar();
}

function aplicarVisual(modo) {
  document.querySelectorAll("[data-vis]").forEach((b) => b.classList.toggle("ativo", b.dataset.vis === modo));
  if (modo === "cores" && !st.cores) calcularCores();
  st.objeto?.traverse((m) => {
    if (!m.isMesh) return;
    m.userData.geoOriginal ??= m.geometry;
    m.geometry = modo === "cores" ? m.userData.previaCores : m.userData.geoOriginal;
    m.material = modo === "argila" ? argila : modo === "arame" ? arame : modo === "cores" ? coresMat : m.userData.original;
  });
}
document.querySelectorAll("[data-vis]").forEach((b) => b.onclick = () => aplicarVisual(b.dataset.vis));
$("#girar").onclick = (e) => { st.girar = !st.girar; e.target.classList.toggle("ativo", st.girar); };

/* ---------- exportação ---------- */
function baixar(blob, nome) {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: nome });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const nomeBase = () => (st.prompt || "modelo").toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-|-$/g, "") || "modelo";

// Geometria pronta para imprimir: mm, Z para cima, base plana, suavizada se marcado.
function geomsImpressao() {
  const g = geometriasImpressao(st.objeto, Math.max(1, +$("#altura").value || 50));
  return $("#suavizar").checked ? suavizar(g, 4) : g;
}
function grupoThree(geoms) {
  const grupo = new THREE.Group();
  for (const g of geoms) {
    const b = new THREE.BufferGeometry();
    b.setAttribute("position", new THREE.BufferAttribute(g.pos, 3)); b.setIndex(new THREE.BufferAttribute(g.idx, 1));
    grupo.add(new THREE.Mesh(b));
  }
  return grupo;
}
async function exportar(botao, fn) {
  botao.disabled = true; status("Preparando arquivo de impressão…", "", true);
  await new Promise((r) => setTimeout(r, 30)); // deixa a tela atualizar antes do trabalho pesado
  try { fn(); status("Arquivo pronto! Abra no Bambu Studio / OrcaSlicer.", "ok"); } catch (e) { status(`Erro: ${e.message}`, "erro"); }
  botao.disabled = false;
}
$("#baixar-stl").onclick = (e) => exportar(e.target, () => {
  const g = geomsImpressao(); fichaImpressao(g);
  baixar(new Blob([new STLExporter().parse(grupoThree(g), { binary: true })]), `${nomeBase()}.stl`);
});
$("#baixar-obj").onclick = (e) => exportar(e.target, () => baixar(new Blob([new OBJExporter().parse(grupoThree(geomsImpressao()))]), `${nomeBase()}.obj`));
$("#baixar-glb").onclick = () => st.glbBlob && baixar(st.glbBlob, `${nomeBase()}.glb`);
$("#baixar-3mf").onclick = (e) => exportar(e.target, () => {
  if (!st.cores) calcularCores();
  const g = geomsImpressao(); fichaImpressao(g);
  baixar(new Blob([gerar3MF(g, st.cores.rotulos, st.cores.paleta, nomeBase())], { type: "model/3mf" }), `${nomeBase()}_${st.cores.paleta.length}cores.3mf`);
});

/* ---------- cores para AMS / pintura ---------- */
function calcularCores() {
  const n = +$("#ncores").value;
  st.cores = reduzirCores(amostrarCores(st.objeto), n);
  let i = 0;
  st.objeto.traverse((m) => {
    if (!m.isMesh) return;
    m.userData.previaCores = new THREE.Mesh(malhaPrevia(m, st.cores.rotulos[i++], st.cores.paleta)).geometry;
  });
  const hex = (p) => "#" + p.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
  const total = st.cores.contagem.reduce((a, b) => a + b, 0);
  $("#paleta").innerHTML = st.cores.paleta.map((p, k) =>
    `<span title="Filamento ${k + 1}: ${hex(p)} (${Math.round(100 * st.cores.contagem[k] / total)}%)"><i style="background:${hex(p)}"></i>${k + 1}</span>`).join("");
}
$("#ncores").oninput = (e) => { $("#ncores-v").textContent = e.target.value; st.cores = null; };
$("#ncores").onchange = () => { if (st.objeto) { calcularCores(); aplicarVisual("cores"); } };

function fichaImpressao(geoms) {
  const a = analisar(geoms), cm3 = a.volume / 1000;
  const gramas = (f) => (cm3 * f * 1.24).toFixed(1); // PLA 1,24 g/cm³
  $("#ficha").hidden = false;
  $("#ficha-dados").innerHTML =
    `Volume sólido: ${cm3.toFixed(1)} cm³ · PLA estimado: ~${gramas(0.35)} g (15% infill, 2 paredes) a ${gramas(1)} g (maciço)<br>` +
    (a.fechada ? "Malha fechada ✓ (pronta para fatiar)" : `Malha com ${a.bordasAbertas} bordas abertas: Bambu/Orca corrige sozinho ao importar (aceite "consertar modelo").`);
}

/* ---------- conta e galeria (Supabase) ---------- */
async function atualizarConta() {
  const { data } = await sb.auth.getUser(); st.user = data.user;
  $("#conta").innerHTML = st.user ? `${st.user.email} <button id="sair">Sair</button>` : `<button id="entrar">Entrar</button>`;
  $("#sair")?.addEventListener("click", async () => { await sb.auth.signOut(); atualizarConta(); });
  $("#entrar")?.addEventListener("click", () => $("#login").showModal());
}
sb.auth.onAuthStateChange(() => atualizarConta());
atualizarConta();

$("#form-login").onsubmit = async (e) => {
  if (e.submitter?.value !== "ok") return;
  const { error } = await sb.auth.signInWithOtp({ email: $("#email").value, options: { emailRedirectTo: location.href.split("#")[0] } });
  status(error ? `Erro no login: ${error.message}` : "Link enviado! Abra seu e-mail.", error ? "erro" : "ok");
};

$("#salvar").onclick = async () => {
  if (!st.user) return $("#login").showModal();
  if (!st.glbBlob) return;
  const b = $("#salvar"); b.disabled = true; status("Salvando na galeria…", "", true);
  try {
    const id = crypto.randomUUID(), pasta = `${st.user.id}/${id}`;
    const glb = await sb.storage.from("modelos").upload(`${pasta}.glb`, st.glbBlob, { contentType: "model/gltf-binary" });
    if (glb.error) throw glb.error;
    const img = await sb.storage.from("modelos").upload(`${pasta}.webp`, st.imgBlob, { contentType: st.imgBlob.type || "image/webp" });
    if (img.error) throw img.error;
    const { error } = await sb.from("modelos").insert({
      id, titulo: st.prompt.slice(0, 200) || "modelo", prompt: st.prompt.slice(0, 2000),
      glb_path: `${pasta}.glb`, imagem_path: `${pasta}.webp`, detalhe: DETALHES[$("#detalhe").value][0],
    });
    if (error) throw error;
    status("Salvo na galeria!", "ok");
  } catch (e) { status(`Erro ao salvar: ${e.message}`, "erro"); }
  b.disabled = false;
};

const urlPublica = (p) => sb.storage.from("modelos").getPublicUrl(p).data.publicUrl;
async function carregarGaleria() {
  const grade = $("#grade");
  grade.innerHTML = "<p>Carregando…</p>";
  const { data, error } = await sb.from("modelos").select("*").order("criado_em", { ascending: false }).limit(60);
  if (error) return grade.innerHTML = `<p>Erro: ${error.message}</p>`;
  if (!data.length) return grade.innerHTML = "<p>Nenhum modelo ainda. Crie o primeiro!</p>";
  grade.innerHTML = "";
  for (const m of data) {
    const c = document.createElement("button"); c.className = "cartao";
    c.innerHTML = `<img loading="lazy" alt=""><p></p>`;
    c.querySelector("img").src = urlPublica(m.imagem_path);
    c.querySelector("p").textContent = m.titulo; // textContent: título vem de usuários
    c.onclick = async () => {
      document.querySelector('[data-aba="criar"]').click();
      status("Abrindo modelo…", "", true);
      st.glbBlob = await (await fetch(urlPublica(m.glb_path))).blob();
      st.imgBlob = await (await fetch(urlPublica(m.imagem_path))).blob();
      st.prompt = m.titulo; $("#conceito").src = urlPublica(m.imagem_path); $("#conceito").hidden = false;
      await mostrarModelo(st.glbBlob); status(m.titulo, "ok");
    };
    grade.append(c);
  }
}

// ?glb=URL abre um modelo direto (teste e links de compartilhamento)
const glbParam = new URLSearchParams(location.search).get("glb");
if (glbParam) fetch(glbParam).then((r) => r.blob()).then(async (b) => { st.glbBlob = b; st.imgBlob = null; st.prompt = "modelo"; await mostrarModelo(b); });
