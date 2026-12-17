import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { OBJExporter } from "three/addons/exporters/OBJExporter.js";
import { amostrarCores, reduzirCores, malhaPrevia, geometriasImpressao, suavizar, gerar3MF, analisar } from "./impressao.js";
import { MOTORES_IMAGEM, MOTORES_3D, motorProprio, emCadeia } from "./motores.js";
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

// chave pública (anon); a segurança está nas políticas RLS do banco
const sb = createClient("https://fsfzkkxxxpqkmbabdjgu.supabase.co", "sb_publishable_PLWK5yVFYGlyfPLQG7pibg_2aGv8lH8");
const DETALHES = [[256, "Rápido (256)"], [384, "Alto (384)"], [512, "Ultra (512)"]];

const $ = (s) => document.querySelector(s);
const st = { modo: "texto", arquivo: null, glbBlob: null, imgBlob: null, prompt: "", objeto: null, girar: true, user: null };

/* ---------- interface ---------- */
document.querySelectorAll("[data-aba]").forEach((b) => b.onclick = () => {
  document.querySelectorAll("[data-aba]").forEach((x) => { x.classList.toggle("ativa", x === b); x.setAttribute("aria-pressed", x === b); });
  $("#aba-criar").hidden = b.dataset.aba !== "criar";
  $("#aba-galeria").hidden = b.dataset.aba !== "galeria";
  if (b.dataset.aba === "galeria") carregarGaleria(); else redimensionar();
});
document.querySelectorAll(".modo-btn").forEach((b) => b.onclick = () => {
  st.modo = b.dataset.modo;
  document.querySelectorAll(".modo-btn").forEach((x) => { x.classList.toggle("ativo", x === b); x.setAttribute("aria-pressed", x === b); });
  $("#campo-texto").hidden = st.modo !== "texto";
  $("#campo-imagem").hidden = st.modo !== "imagem";
});
document.querySelectorAll(".sugestoes button").forEach((b) => b.onclick = () => $("#prompt").value = b.dataset.p);
$("#detalhe").oninput = (e) => $("#detalhe-v").textContent = DETALHES[e.target.value][1];
$("#passos").oninput = (e) => $("#passos-v").textContent = e.target.value;
$("#hf").value = localStorage.getItem("hf_token") || "";
$("#hf").onchange = (e) => localStorage.setItem("hf_token", e.target.value.trim());
$("#servidor").value = localStorage.getItem("servidor_proprio") || "";
$("#servidor").onchange = (e) => { const v = e.target.value.trim(); v ? localStorage.setItem("servidor_proprio", v) : localStorage.removeItem("servidor_proprio"); };
$("#motor").innerHTML = `<option value="auto">Automático (tenta todos)</option>` + MOTORES_3D.map((m) => `<option value="${m.id}">${m.nome}</option>`).join("");

const soltar = $("#soltar");
const EXT_3D = ["glb", "gltf", "obj", "stl", "ply", "fbx"];
function usarArquivo(f) {
  if (!f) return;
  const ext = f.name.split(".").pop().toLowerCase();
  if (EXT_3D.includes(ext)) return importar3D(f, ext);
  if (!f.type.startsWith("image/")) return status(`Formato não suportado: .${ext}. Use imagem ou ${EXT_3D.join(", ")}.`, "erro");
  document.querySelector('[data-aba="criar"]').click();
  document.querySelector('[data-modo="imagem"]').click();
  st.arquivo = f;
  $("#previa").src = URL.createObjectURL(f); $("#previa").hidden = false; $("#soltar-txt").hidden = true;
  status("Imagem pronta. Clique em Forjar modelo.", "ok");
}
$("#arquivo").onchange = (e) => usarArquivo(e.target.files[0]);
$("#arquivo3d").onchange = (e) => usarArquivo(e.target.files[0]);
$("#abrir3d").onclick = () => $("#arquivo3d").click();
// área de soltar também abre o seletor com Enter ou Espaço (teclado)
$("#soltar").onclick = () => $("#arquivo").click();
$("#soltar").onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#arquivo").click(); } };
// soltar arquivo em qualquer lugar da página
addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("arrastando"); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("arrastando"); });
addEventListener("drop", (e) => { e.preventDefault(); document.body.classList.remove("arrastando"); usarArquivo(e.dataTransfer.files[0]); });

// Modelo 3D pronto (de outro programa): vira GLB e passa pelo mesmo preparo de impressão.
async function importar3D(f, ext) {
  document.querySelector('[data-aba="criar"]').click();
  status(`Importando ${f.name}…`, "", true);
  try {
    const buf = await f.arrayBuffer(), txt = () => new TextDecoder().decode(buf);
    const argilaImp = () => new THREE.MeshStandardMaterial({ color: 0xc9c2b6, roughness: 0.7 });
    let obj;
    if (ext === "glb" || ext === "gltf") obj = (await new GLTFLoader().parseAsync(buf, "")).scene;
    else if (ext === "obj") obj = new (await import("three/addons/loaders/OBJLoader.js")).OBJLoader().parse(txt());
    else if (ext === "fbx") obj = new (await import("three/addons/loaders/FBXLoader.js")).FBXLoader().parse(buf, "");
    else {
      const L = ext === "stl" ? (await import("three/addons/loaders/STLLoader.js")).STLLoader : (await import("three/addons/loaders/PLYLoader.js")).PLYLoader;
      const g = new L().parse(buf);
      if (!g.attributes.normal) g.computeVertexNormals();
      const m = g.attributes.color ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }) : argilaImp();
      obj = new THREE.Mesh(g, m);
      if (ext === "stl") obj.rotation.x = -Math.PI / 2; // STL vem com Z para cima
    }
    let malhas = 0; obj.traverse((m) => { if (m.isMesh) malhas++; });
    if (!malhas) throw new Error("arquivo sem malha 3D");
    st.prompt = f.name.replace(/\.[^.]+$/, ""); st.imgBlob = null; $("#conceito").hidden = true;
    const tmp = new THREE.Group(); tmp.add(obj); tmp.updateMatrixWorld(true);
    const { GLTFExporter } = await import("three/addons/exporters/GLTFExporter.js");
    st.glbBlob = ext === "glb" ? f : new Blob([await new GLTFExporter().parseAsync(tmp, { binary: true })], { type: "model/gltf-binary" });
    await mostrarObjeto(tmp);
    status(`${f.name} importado. Ajuste cores e altura e baixe o pacote.`, "ok");
  } catch (e) { status(`Não consegui abrir ${f.name}: ${e.message}`, "erro"); }
}

// textContent: mensagens vêm de erros de rede e de serviços remotos, nunca viram HTML
function status(txt, classe = "", carregando = false) {
  const el = $("#status"), s = Object.assign(document.createElement("span"), { className: classe, textContent: txt });
  if (classe === "erro") s.setAttribute("role", "alert");
  el.replaceChildren(s);
  if (carregando) el.insertAdjacentHTML("beforeend", '<div class="barra"><i></i></div>');
}

/* ---------- geração: cadeia de motores gratuitos (motores.js) ---------- */
function motores3D() {
  const escolha = $("#motor").value, proprio = localStorage.getItem("servidor_proprio");
  let lista = escolha === "auto" ? MOTORES_3D : MOTORES_3D.filter((m) => m.id === escolha);
  if (proprio) lista = [motorProprio(proprio), ...lista]; // GPU própria primeiro: sem fila e sem cota
  return lista;
}

$("#gerar").onclick = async () => {
  const botao = $("#gerar"), token = localStorage.getItem("hf_token") || undefined;
  if (st.modo === "texto") {
    st.prompt = $("#prompt").value.trim();
    if (!st.prompt) return status("Escreva o que quer gerar.", "erro");
  } else if (!st.arquivo) return status("Escolha uma imagem.", "erro");

  botao.disabled = true; document.body.classList.add("gerando");
  try {
    if (st.modo === "texto") {
      st.imgBlob = (await emCadeia(MOTORES_IMAGEM, [st.prompt, token],
        (nome, n) => status(`1/2 · criando imagem conceito (${nome})${n ? " · tentando outro motor" : ""}…`, "", true))).blob;
    } else {
      st.imgBlob = st.arquivo; st.prompt = st.arquivo.name.replace(/\.[^.]+$/, "");
    }
    $("#conceito").src = URL.createObjectURL(st.imgBlob); $("#conceito").hidden = false;

    const o = { detalhe: DETALHES[$("#detalhe").value][0], textura: $("#textura").checked, passos: +$("#passos").value };
    const r = await emCadeia(motores3D(), [st.imgBlob, o, token],
      (nome, n) => status(`2/2 · esculpindo em 3D com ${nome}${n ? ` (motor ${n + 1})` : ""}… pode levar 1–3 min`, "", true));
    st.glbBlob = r.blob;
    await mostrarModelo(st.glbBlob);
    status(`Pronto com ${r.motor}! Gire com o mouse, ajuste cores e baixe o pacote.`, "ok");
  } catch (e) {
    console.warn(e.message);
    status(e.cota
      ? "Cota grátis de GPU esgotada em todos os motores. Coloque seu token Hugging Face (grátis) em Avançado, use um servidor próprio, ou tente mais tarde."
      : `Nenhum motor conseguiu:\n${e.message.slice(0, 600)}`, "erro");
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
  const { clientWidth: w, clientHeight: h } = canvas; // tamanho da própria tela (no celular o palco tem outros blocos)
  if (!w || !h) return;
  render.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
}
addEventListener("resize", redimensionar); redimensionar();
render.setAnimationLoop(() => {
  if (st.objeto && st.girar) st.objeto.rotation.y += 0.004;
  ctl.update(); render.render(cena, cam);
});

async function mostrarModelo(blob) {
  return mostrarObjeto((await new GLTFLoader().parseAsync(await blob.arrayBuffer(), "")).scene);
}
async function mostrarObjeto(obj) {
  if (st.objeto) cena.remove(st.objeto);
  st.cores = null; $("#paleta").innerHTML = ""; $("#ficha").hidden = true;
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
  document.querySelectorAll("[data-vis]").forEach((b) => { b.classList.toggle("ativo", b.dataset.vis === modo); b.setAttribute("aria-pressed", b.dataset.vis === modo); });
  if (modo === "cores" && !st.cores) calcularCores();
  st.objeto?.traverse((m) => {
    if (!m.isMesh) return;
    m.userData.geoOriginal ??= m.geometry;
    m.geometry = modo === "cores" ? m.userData.previaCores : m.userData.geoOriginal;
    m.material = modo === "argila" ? argila : modo === "arame" ? arame : modo === "cores" ? coresMat : m.userData.original;
  });
}
document.querySelectorAll("[data-vis]").forEach((b) => b.onclick = () => aplicarVisual(b.dataset.vis));
$("#girar").onclick = (e) => { st.girar = !st.girar; e.currentTarget.classList.toggle("ativo", st.girar); e.currentTarget.setAttribute("aria-pressed", st.girar); };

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
  try { await fn(); status("Arquivo pronto! Abra no Bambu Studio / OrcaSlicer.", "ok"); } catch (e) { status(`Erro: ${e.message}`, "erro"); }
  botao.disabled = false;
}
$("#baixar-stl").onclick = (e) => exportar(e.target, () => {
  const g = geomsImpressao(); fichaImpressao(g);
  baixar(new Blob([new STLExporter().parse(grupoThree(g), { binary: true })]), `${nomeBase()}.stl`);
});
$("#baixar-obj").onclick = (e) => exportar(e.target, () => baixar(new Blob([new OBJExporter().parse(grupoThree(geomsImpressao()))]), `${nomeBase()}.obj`));
$("#baixar-glb").onclick = () => st.glbBlob ? baixar(st.glbBlob, `${nomeBase()}.glb`) : status("Gere ou abra um modelo antes de baixar.", "erro");
$("#baixar-3mf").onclick = (e) => exportar(e.target, () => {
  if (!st.cores) calcularCores();
  const g = geomsImpressao(); fichaImpressao(g);
  baixar(new Blob([gerar3MF(g, st.cores.rotulos, st.cores.paleta, nomeBase())], { type: "model/3mf" }), `${nomeBase()}_${st.cores.paleta.length}cores.3mf`);
});

// Pacote completo: tudo que precisa para jogo e impressão num ZIP só.
// faces para quads: limitado a 50 mil–200 mil (o Blender não aguenta mais no PC de 8 GB)
function facesQuads() {
  const f = Math.min(200000, Math.max(50000, Math.round(+$("#faces").value) || 60000));
  $("#faces").value = f;
  return f;
}

$("#baixar-zip").onclick = (e) => exportar(e.target, async () => {
  if (!st.glbBlob) throw new Error("gere ou abra um modelo antes");
  const { zipSync, strToU8 } = await import("https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js");
  if (!st.cores) calcularCores();
  const g = geomsImpressao(), nome = nomeBase(), alt = +$("#altura").value || 50, faces = facesQuads();
  fichaImpressao(g);
  const grupo = grupoThree(g);
  const hex = (p) => "#" + p.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
  const a = analisar(g);
  const arquivos = {
    [`${nome}_${st.cores.paleta.length}cores.3mf`]: gerar3MF(g, st.cores.rotulos, st.cores.paleta, nome),
    [`${nome}.stl`]: new Uint8Array(new STLExporter().parse(grupo, { binary: true }).buffer),
    [`${nome}.obj`]: strToU8(new OBJExporter().parse(grupo)),
    [`${nome}_jogo.glb`]: new Uint8Array(await st.glbBlob.arrayBuffer()),
    "LEIA-ME.txt": strToU8(
`FORJA3D - ${nome}
Altura: ${alt} mm | Volume sólido: ${(a.volume / 1000).toFixed(1)} cm³ | Malha ${a.fechada ? "fechada" : "com bordas abertas (o fatiador conserta)"}

ARQUIVOS
- ${nome}_${st.cores.paleta.length}cores.3mf -> Bambu Studio / OrcaSlicer: já pintado, cada cor = um filamento
- ${nome}.stl -> impressão em uma cor (qualquer fatiador)
- ${nome}.obj -> edição (Blender etc.)
- ${nome}_jogo.glb -> jogos (Godot, Unity, Three.js), com textura

FILAMENTOS (ordem do AMS)
${st.cores.paleta.map((p, k) => `  ${k + 1}: ${hex(p)}`).join("\n")}

CONFIGURAÇÃO SEM MARCAS DE CAMADA (Bambu/Orca)
- Altura de camada 0,08 mm (miniatura) ou 0,12 mm
- Altura de camada variável: Adaptativo
- Bico 0,2 mm para peças abaixo de 40 mm
- Passar ferro (ironing) no topo; costura "Atrás"
- Parede externa 50-80 mm/s
- Suporte: Árvore (auto), ângulo 40°, só na placa se possível
- Economia: preenchimento 10-15% giroide, 2-3 paredes
- Multicor: "Limpar no preenchimento" e torre de limpeza menor

QUADS (retopologia limpa, ~${faces} faces)
- Não roda no navegador: use o app desktop Forja3D (usa o Blender por dentro)
  https://github.com/LeonardoGuimaraesMayer/forja3d/releases/latest
- Linha de comando, na pasta blender/ do app:
  blender -b -P quads.py -- "${nome}_jogo.glb" saida ${faces}
`),
  };
  if (st.imgBlob) arquivos[`${nome}_conceito.${(st.imgBlob.type.split("/")[1] || "png")}`] = new Uint8Array(await st.imgBlob.arrayBuffer());
  baixar(new Blob([zipSync(arquivos, { level: 6 })], { type: "application/zip" }), `${nome}_forja3d.zip`);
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
  $("#conta").innerHTML = st.user ? `<span id="email-conta"></span> <button id="sair">Sair</button>` : `<button id="entrar">Entrar</button>`;
  if (st.user) $("#email-conta").textContent = st.user.email;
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
  if (!st.glbBlob) return status("Gere ou abra um modelo antes de salvar.", "erro");
  if (!st.imgBlob) return status("Só salvamos modelos feitos por texto ou imagem.", "erro");
  const b = $("#salvar"); b.disabled = true; status("Salvando na galeria…", "", true);
  try {
    const id = crypto.randomUUID(), pasta = `${st.user.id}/${id}`;
    if (st.glbBlob.size > 50 * 1024 * 1024) throw new Error("modelo maior que 50 MB (limite da galeria)");
    const glb = await sb.storage.from("modelos").upload(`${pasta}.glb`, st.glbBlob, { contentType: "model/gltf-binary" });
    if (glb.error) throw glb.error;
    const img = await sb.storage.from("modelos").upload(`${pasta}.webp`, st.imgBlob, { contentType: st.imgBlob.type || "image/webp" });
    if (img.error) { await sb.storage.from("modelos").remove([`${pasta}.glb`]); throw img.error; }
    const { error } = await sb.from("modelos").insert({
      id, titulo: st.prompt.slice(0, 200) || "modelo", prompt: st.prompt.slice(0, 2000),
      glb_path: `${pasta}.glb`, imagem_path: `${pasta}.webp`, detalhe: DETALHES[$("#detalhe").value][0],
    });
    // sem isto, um insert recusado deixaria arquivos órfãos no bucket
    if (error) { await sb.storage.from("modelos").remove([`${pasta}.glb`, `${pasta}.webp`]); throw error; }
    status("Salvo na galeria!", "ok");
  } catch (e) { status(`Erro ao salvar: ${e.message}`, "erro"); }
  b.disabled = false;
};

const urlPublica = (p) => sb.storage.from("modelos").getPublicUrl(p).data.publicUrl;
async function pegarBlob(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status} ao baixar o arquivo`);
  return r.blob();
}
async function carregarGaleria() {
  const grade = $("#grade"), aviso = (t) => grade.replaceChildren(Object.assign(document.createElement("p"), { textContent: t }));
  aviso("Carregando…");
  const { data, error } = await sb.from("modelos").select("*").order("criado_em", { ascending: false }).limit(60);
  if (error) return aviso(`Erro ao carregar a galeria: ${error.message}`);
  if (!data.length) return aviso("Nenhum modelo ainda. Crie o primeiro!");
  grade.replaceChildren();
  for (const m of data) {
    const c = document.createElement("button"); c.className = "cartao";
    c.innerHTML = `<img loading="lazy" alt=""><p></p>`;
    c.querySelector("img").src = urlPublica(m.imagem_path);
    c.querySelector("p").textContent = m.titulo; // textContent: título vem de usuários
    c.onclick = async () => {
      document.querySelector('[data-aba="criar"]').click();
      status("Abrindo modelo…", "", true);
      try {
        st.glbBlob = await pegarBlob(urlPublica(m.glb_path));
        st.imgBlob = await pegarBlob(urlPublica(m.imagem_path));
        st.prompt = m.titulo; $("#conceito").src = urlPublica(m.imagem_path); $("#conceito").hidden = false;
        await mostrarModelo(st.glbBlob); status(m.titulo, "ok");
      } catch (e) { status(`Não consegui abrir este modelo: ${e.message}`, "erro"); }
    };
    grade.append(c);
  }
}

// ?glb=URL abre um modelo direto (teste e links de compartilhamento)
const glbParam = new URLSearchParams(location.search).get("glb");
if (glbParam) (async () => {
  try {
    if (!/^https:\/\//.test(glbParam)) throw new Error("use um link https://");
    status("Abrindo modelo do link…", "", true);
    st.glbBlob = await pegarBlob(glbParam); st.imgBlob = null; st.prompt = "modelo";
    await mostrarModelo(st.glbBlob); status("Modelo aberto. Gire com o mouse e baixe o pacote.", "ok");
  } catch (e) { status(`Não consegui abrir o link: ${e.message}`, "erro"); }
})();