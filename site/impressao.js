// Preparação para impressão 3D: redução de cores, base plana e 3MF pintado (Bambu Studio / OrcaSlicer).
import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { zipSync, strToU8 } from "https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js";

/** Cor média da textura em cada triângulo de cada malha. Retorna [{mesh, cores: Float32Array(rgb por triângulo)}]. */
export function amostrarCores(objeto) {
  const saida = [];
  objeto.traverse((m) => {
    if (!m.isMesh) return;
    const mat = m.userData.original || m.material;
    const g = m.geometry, pos = g.attributes.position, uv = g.attributes.uv;
    const idx = g.index ? g.index.array : null;
    const nTri = (idx ? idx.length : pos.count) / 3;
    const cores = new Float32Array(nTri * 3);
    const base = mat.color || new THREE.Color(1, 1, 1);
    let px = null, w = 0, h = 0;
    const img = mat.map?.image;
    if (img && uv) {
      w = img.width; h = img.height;
      const cv = new OffscreenCanvas(w, h), cx = cv.getContext("2d");
      cx.drawImage(img, 0, 0); px = cx.getImageData(0, 0, w, h).data;
    }
    for (let t = 0; t < nTri; t++) {
      let r = base.r, gg = base.g, b = base.b;
      if (px) {
        let u = 0, v = 0;
        for (let k = 0; k < 3; k++) { const i = idx ? idx[t * 3 + k] : t * 3 + k; u += uv.getX(i); v += uv.getY(i); }
        u = ((u / 3) % 1 + 1) % 1; v = ((v / 3) % 1 + 1) % 1;
        // texturas glTF não são invertidas (flipY=false): v=0 é o topo da imagem
        const x = Math.min(w - 1, (u * w) | 0), y = Math.min(h - 1, (v * h) | 0), o = (y * w + x) * 4;
        r = px[o] / 255; gg = px[o + 1] / 255; b = px[o + 2] / 255;
      }
      cores[t * 3] = r; cores[t * 3 + 1] = gg; cores[t * 3 + 2] = b;
    }
    saida.push({ mesh: m, cores });
  });
  return saida;
}

/** k-means em RGB. Retorna { paleta: [[r,g,b]...], rotulos: [Uint8Array por malha] } ordenada da cor mais usada para a menos. */
export function reduzirCores(amostras, n) {
  const todas = []; // amostra até 60k triângulos para o k-means ficar rápido
  const total = amostras.reduce((s, a) => s + a.cores.length / 3, 0), passo = Math.max(1, Math.floor(total / 60000));
  let c = 0;
  for (const a of amostras) for (let t = 0; t < a.cores.length / 3; t++, c++) if (c % passo === 0) todas.push([a.cores[t * 3], a.cores[t * 3 + 1], a.cores[t * 3 + 2]]);
  const d2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
  // k-means++ determinístico (semente fixa) para o mesmo modelo dar as mesmas cores
  let s = 12345; const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 2147483648; // LCG exato em 32 bits (s*k passa de 2^53 e perde precisão)
  const cent = [todas[Math.floor(rnd() * todas.length)].slice()];
  while (cent.length < n) {
    const dist = todas.map((p) => Math.min(...cent.map((q) => d2(p, q))));
    let alvo = rnd() * dist.reduce((a, b) => a + b, 0), i = 0;
    while (i < dist.length - 1 && (alvo -= dist[i]) > 0) i++;
    cent.push(todas[i].slice());
  }
  const maisPerto = (p) => { let m = 0, md = Infinity; cent.forEach((q, i) => { const d = d2(p, q); if (d < md) { md = d; m = i; } }); return m; };
  for (let it = 0; it < 12; it++) {
    const soma = cent.map(() => [0, 0, 0, 0]);
    for (const p of todas) { const k = maisPerto(p), z = soma[k]; z[0] += p[0]; z[1] += p[1]; z[2] += p[2]; z[3]++; }
    soma.forEach((z, k) => { if (z[3]) cent[k] = [z[0] / z[3], z[1] / z[3], z[2] / z[3]]; });
  }
  const contagem = new Array(n).fill(0);
  const rotulos = amostras.map((a) => {
    const r = new Uint8Array(a.cores.length / 3);
    for (let t = 0; t < r.length; t++) { r[t] = maisPerto([a.cores[t * 3], a.cores[t * 3 + 1], a.cores[t * 3 + 2]]); contagem[r[t]]++; }
    return r;
  });
  const ordem = cent.map((_, i) => i).sort((a, b) => contagem[b] - contagem[a]), nova = new Uint8Array(n);
  ordem.forEach((velho, novo) => nova[velho] = novo);
  rotulos.forEach((r) => { for (let t = 0; t < r.length; t++) r[t] = nova[r[t]]; });
  // cores sem nenhum triângulo (modelo com menos cores que o pedido) ficam no fim da ordem: corta
  const usadas = Math.max(1, ordem.filter((i) => contagem[i] > 0).length);
  return { paleta: ordem.slice(0, usadas).map((i) => cent[i]), contagem: ordem.slice(0, usadas).map((i) => contagem[i]), rotulos };
}

/** Material de pré-visualização: cada triângulo pintado com a cor da paleta. */
export function malhaPrevia(mesh, rotulos, paleta) {
  const g = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone());
  const cor = new Float32Array(g.attributes.position.count * 3);
  // paleta vem da textura (sRGB); vertexColors são lineares
  const lin = paleta.map((p) => new THREE.Color().setRGB(p[0], p[1], p[2], THREE.SRGBColorSpace).toArray());
  for (let t = 0; t < rotulos.length; t++) {
    const p = lin[rotulos[t]];
    for (let k = 0; k < 3; k++) cor.set(p, (t * 3 + k) * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(cor, 3));
  return g;
}

/**
 * Geometrias em mm, Z para cima, vértices soldados, base plana.
 * @returns [{pos: Float32Array, idx: Uint32Array}] mesma ordem de triângulos da malha original.
 */
export function geometriasImpressao(objeto, alturaMm, achatarMm = 0.4) {
  const giro = objeto.rotation.y; objeto.rotation.y = 0; objeto.updateMatrixWorld(true);
  const lista = [];
  objeto.traverse((m) => {
    if (!m.isMesh) return;
    let g = new THREE.BufferGeometry();
    g.setAttribute("position", m.geometry.attributes.position.clone());
    if (m.geometry.index) g.setIndex(m.geometry.index.clone());
    g.applyMatrix4(m.matrixWorld);
    g = mergeVertices(g, 1e-6); // só posição: ordem dos triângulos se mantém
    g.scale(alturaMm, alturaMm, alturaMm);
    g.rotateX(Math.PI / 2);
    lista.push(g);
  });
  objeto.rotation.y = giro; objeto.updateMatrixWorld(true);
  // base plana: tudo nos primeiros achatarMm vira o chão (z=0), dá aderência sem suporte embaixo
  let minZ = Infinity;
  for (const g of lista) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) minZ = Math.min(minZ, p.getZ(i)); }
  for (const g of lista) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i) - minZ; p.setZ(i, z < achatarMm ? 0 : z); }
  }
  return lista.map((g) => ({ pos: g.attributes.position.array, idx: Uint32Array.from(g.index.array) }));
}

// Codificação de pintura por triângulo do PrusaSlicer/Bambu/Orca (TriangleSelector): filamento 1="4", 2="8", 3="0C", 4="1C"...
export function codigoPintura(filamento) {
  if (filamento <= 0) return "";
  if (filamento < 3) return (filamento << 2).toString(16).toUpperCase();
  return (filamento - 3).toString(16).toUpperCase() + "C";
}

/** 3MF com malha única e triângulos pintados (filamento = índice da paleta + 1). */
export function gerar3MF(geoms, rotulos, paleta, nome) {
  const partes = [];
  partes.push(`<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06">
<metadata name="Title">${nome.replace(/[<&"]/g, "")}</metadata>
<metadata name="Application">Forja3D</metadata>
<metadata name="slic3rpe:MmPaintingVersion">1</metadata>
<resources><object id="1" type="model"><mesh><vertices>`);
  const offs = []; let base = 0;
  for (const g of geoms) {
    offs.push(base);
    const p = g.pos, buf = [];
    for (let i = 0; i < p.length; i += 3) buf.push(`<vertex x="${p[i].toFixed(4)}" y="${p[i + 1].toFixed(4)}" z="${p[i + 2].toFixed(4)}"/>`);
    partes.push(buf.join(""));
    base += p.length / 3;
  }
  partes.push("</vertices><triangles>");
  geoms.forEach((g, gi) => {
    const ix = g.idx, o = offs[gi], r = rotulos?.[gi], buf = [];
    for (let t = 0; t < ix.length / 3; t++) {
      const a = ix[t * 3] + o, b = ix[t * 3 + 1] + o, c = ix[t * 3 + 2] + o;
      if (a === b || b === c || a === c) continue; // triângulo degenerado após soldar
      const cod = r ? codigoPintura(r[t] + 1) : "";
      buf.push(cod ? `<triangle v1="${a}" v2="${b}" v3="${c}" paint_color="${cod}" slic3rpe:mmu_segmentation="${cod}"/>` : `<triangle v1="${a}" v2="${b}" v3="${c}"/>`);
    }
    partes.push(buf.join(""));
  });
  partes.push(`</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`);

  const cores = paleta ? paleta.map((p) => "#" + p.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")).join(";") : "";
  return zipSync({
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="txt" ContentType="text/plain"/></Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`),
    "3D/3dmodel.model": strToU8(partes.join("")),
    "Metadata/cores_forja3d.txt": strToU8(`Filamentos na ordem (1, 2, 3...): ${cores}\n`),
  }, { level: 6 });
}

/**
 * Suavização Taubin (λ/μ): tira o "facetado" da malha da IA sem encolher o modelo.
 * Vértices da base (z=0) ficam presos para a base continuar plana.
 */
export function suavizar(geoms, passes = 4, lambda = 0.5, mu = -0.53) {
  for (const g of geoms) {
    const p = g.pos, n = p.length / 3, ix = g.idx;
    const viz = Array.from({ length: n }, () => new Set());
    for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = ix[t + e], b = ix[t + (e + 1) % 3];
      if (a !== b) { viz[a].add(b); viz[b].add(a); }
    }
    const lista = viz.map((s) => Uint32Array.from(s));
    const tmp = new Float32Array(p.length);
    const passo = (f) => {
      for (let i = 0; i < n; i++) {
        const l = lista[i];
        if (!l.length || p[i * 3 + 2] === 0) { tmp.set(p.subarray(i * 3, i * 3 + 3), i * 3); continue; }
        let x = 0, y = 0, z = 0;
        for (const j of l) { x += p[j * 3]; y += p[j * 3 + 1]; z += p[j * 3 + 2]; }
        x /= l.length; y /= l.length; z /= l.length;
        tmp[i * 3] = p[i * 3] + f * (x - p[i * 3]);
        tmp[i * 3 + 1] = p[i * 3 + 1] + f * (y - p[i * 3 + 1]);
        tmp[i * 3 + 2] = Math.max(0, p[i * 3 + 2] + f * (z - p[i * 3 + 2])); // 0 exato: vira vértice de base (preso); 0.001 deixava a base levantada
      }
      p.set(tmp);
    };
    for (let k = 0; k < passes; k++) { passo(lambda); passo(mu); }
  }
  return geoms;
}

/** Estatísticas para a ficha de impressão: volume (mm³), área da base, se a malha é fechada. */
export function analisar(geoms) {
  let vol = 0, bordas = new Map(), aberta = 0;
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const g of geoms) {
    const p = g.pos, ix = g.idx, nv = p.length / 3;
    for (let t = 0; t < ix.length; t += 3) {
      const i = ix[t] * 3, j = ix[t + 1] * 3, k = ix[t + 2] * 3;
      v.set(p[i], p[i + 1], p[i + 2]); a.set(p[j], p[j + 1], p[j + 2]); b.set(p[k], p[k + 1], p[k + 2]);
      vol += v.dot(a.cross(b)) / 6;
    }
    if (geoms.length === 1 && ix.length < 6e6) {
      for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) {
        const x = ix[t + e], y = ix[t + (e + 1) % 3], key = x < y ? x * nv + y : y * nv + x; // chave exata (x*2^32 passa de 2^53 com mais de 2M vértices)
        bordas.set(key, (bordas.get(key) || 0) + 1);
      }
      for (const n of bordas.values()) if (n !== 2) aberta++;
    }
  }
  return { volume: Math.abs(vol), fechada: aberta === 0, bordasAbertas: aberta };
}
