// Forja3D desktop: abre o site local (servidor HTTP interno) e roda Quads (Blender) no modelo atual.
const { app, BrowserWindow, Menu, dialog, shell, ipcMain } = require("electron");
const { spawn, execFile } = require("child_process");
const http = require("http");
const fs = require("fs");
const path = require("path");

// Em desenvolvimento a raiz é gerador3d/; empacotado, os recursos vêm de extraResources.
const RAIZ = app.isPackaged ? process.resourcesPath : path.join(__dirname, "..");
const SITE = path.join(RAIZ, "site");
const QUADS = path.join(RAIZ, "blender", "quads.py");
const CONFIG = path.join(app.getPath("userData"), "config.json");
const BLENDER_PADROES = [
  "C:\\Users\\leona\\Jogos\\ferramentas\\blender-4.5.16-windows-x64\\blender.exe",
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe",
];
const FACES = 60000;
const TEX = 2048;

let janela = null;
let modeloAtual = null;
let rodando = false;

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
  ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".bin": "application/octet-stream",
};

// Servidor local em porta aleatória, restrito à pasta site/.
function servirSite() {
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      const alvo = path.join(SITE, path.normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
      const rel = path.relative(SITE, alvo);
      if (rel.startsWith("..") || path.isAbsolute(rel)) { res.writeHead(403); return res.end(); }
      const arq = fs.statSync(alvo, { throwIfNoEntry: false })?.isDirectory() ? path.join(alvo, "index.html") : alvo;
      fs.readFile(arq, (err, dados) => {
        if (err) { res.writeHead(404); return res.end("não encontrado"); }
        res.writeHead(200, { "Content-Type": MIME[path.extname(arq)] || "application/octet-stream" });
        res.end(dados);
      });
    });
    srv.listen(0, "127.0.0.1", () => ok(srv));
  });
}

function lerConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG, "utf8")); } catch { return {}; }
}

function acharBlender() {
  const salvo = lerConfig().blender;
  const candidatos = [salvo, ...BLENDER_PADROES].filter(Boolean);
  return candidatos.find((p) => fs.existsSync(p)) || null;
}

async function escolherBlender() {
  const r = await dialog.showOpenDialog(janela, {
    title: "Localize blender.exe",
    filters: [{ name: "Blender", extensions: ["exe"] }],
    properties: ["openFile"],
  });
  if (r.canceled) return null;
  fs.mkdirSync(path.dirname(CONFIG), { recursive: true });
  fs.writeFileSync(CONFIG, JSON.stringify({ ...lerConfig(), blender: r.filePaths[0] }, null, 2), "utf8");
  return r.filePaths[0];
}

// Não roda Blender se outro blender.exe já estiver aberto (PC fraco: uma coisa pesada por vez).
function blenderAberto() {
  return new Promise((ok) => {
    execFile("tasklist", ["/FI", "IMAGENAME eq blender.exe", "/NH"], (err, out) => {
      ok(!err && /blender\.exe/i.test(out));
    });
  });
}

async function quadsBlender() {
  if (rodando) return dialog.showMessageBox(janela, { message: "Quads já está rodando. Aguarde." });
  let entrada = modeloAtual;
  if (!entrada) {
    const r = await dialog.showOpenDialog(janela, {
      title: "Escolha o modelo 3D",
      filters: [{ name: "3D", extensions: ["glb", "gltf", "obj", "fbx", "stl", "ply"] }],
      properties: ["openFile"],
    });
    if (r.canceled) return;
    entrada = r.filePaths[0];
  }
  if (await blenderAberto()) {
    return dialog.showMessageBox(janela, { message: "Já existe um blender.exe aberto. Feche-o e tente de novo." });
  }
  const blender = acharBlender() || (await escolherBlender());
  if (!blender) return;

  const nome = path.basename(entrada, path.extname(entrada));
  const saida = path.join(path.dirname(entrada), `${nome}_quads`);
  rodando = true;
  let log = "";
  const p = spawn(blender, ["-b", "-P", QUADS, "--", entrada, saida, String(FACES), String(TEX)], { windowsHide: true });
  p.stdout.on("data", (d) => (log = (log + d).slice(-4000)));
  p.stderr.on("data", (d) => (log = (log + d).slice(-4000)));
  p.on("close", async (codigo) => {
    rodando = false;
    if (codigo === 0) {
      const r = await dialog.showMessageBox(janela, {
        type: "info", message: "Quads concluído.", detail: `Saída: ${saida}`, buttons: ["Abrir pasta", "OK"],
      });
      if (r.response === 0) shell.openPath(saida);
    } else {
      dialog.showMessageBox(janela, { type: "error", message: `Blender terminou com erro (${codigo}).`, detail: log });
    }
  });
}

function montarMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "Forja3D", submenu: [{ role: "quit", label: "Sair" }] },
    { label: "Exibir", submenu: [{ role: "reload", label: "Recarregar" }, { role: "toggleDevTools", label: "Ferramentas do desenvolvedor" }] },
    {
      label: "Ferramentas",
      submenu: [
        { label: "Quads (Blender) no modelo atual...", click: quadsBlender },
        { label: "Localizar blender.exe...", click: escolherBlender },
      ],
    },
  ]));
}

app.whenReady().then(async () => {
  ipcMain.on("modelo-atual", (_e, caminho) => (modeloAtual = caminho));
  const srv = await servirSite();
  montarMenu();
  janela = new BrowserWindow({
    width: 1400, height: 900, title: "Forja3D",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true },
  });
  // dom-ready (e não did-finish-load): CDNs externas podem travar o load sem internet.
  janela.webContents.on("dom-ready", () => {
    if (process.env.FORJA_SMOKE) { console.log("SMOKE OK", srv.address()); app.quit(); }
  });
  janela.webContents.on("did-fail-load", (_e, cod, desc, url) => console.log("falha ao carregar", cod, desc, url));
  janela.loadURL(`http://127.0.0.1:${srv.address().port}/`);
  janela.on("closed", () => (janela = null));
  app.on("before-quit", () => srv.close());
});

app.on("window-all-closed", () => app.quit());
