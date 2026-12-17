"""Forja3D - converte qualquer modelo 3D em malha de QUADS limpa (estilo retopologia), com textura re-assada.

Uso:
  blender -b -P quads.py -- entrada.(glb|gltf|obj|fbx|stl|ply) pasta_saida [faces=60000] [textura=2048]

Etapas: importa -> une e limpa -> voxel remesh (fecha buracos, vira manifold) -> QuadriFlow (só quads)
-> shrinkwrap no original (recupera detalhe) -> UV + bake da cor do original -> exporta OBJ/FBX (quads), GLB, STL.
"""
import bpy, bmesh, os, sys, time

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if len(argv) < 2:
    sys.exit("uso: blender -b -P quads.py -- entrada pasta_saida [faces] [textura]")
ENTRADA, SAIDA = os.path.abspath(argv[0]), os.path.abspath(argv[1])
FACES = int(argv[2]) if len(argv) > 2 else 60000
TEX = int(argv[3]) if len(argv) > 3 else 2048
NOME = os.path.splitext(os.path.basename(ENTRADA))[0]
os.makedirs(SAIDA, exist_ok=True)
t0 = time.time()
def log(*a): print(f"[forja3d {time.time() - t0:6.1f}s]", *a, flush=True)

# ---------- importar ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
ext = os.path.splitext(ENTRADA)[1].lower()
{
    ".glb": lambda: bpy.ops.import_scene.gltf(filepath=ENTRADA),
    ".gltf": lambda: bpy.ops.import_scene.gltf(filepath=ENTRADA),
    ".obj": lambda: bpy.ops.wm.obj_import(filepath=ENTRADA),
    ".fbx": lambda: bpy.ops.import_scene.fbx(filepath=ENTRADA),
    ".stl": lambda: bpy.ops.wm.stl_import(filepath=ENTRADA),
    ".ply": lambda: bpy.ops.wm.ply_import(filepath=ENTRADA),
}[ext]()
malhas = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not malhas:
    sys.exit("arquivo sem malha")

def ativar(o, *outros):
    bpy.ops.object.select_all(action="DESELECT")
    for x in outros: x.select_set(True)
    o.select_set(True); bpy.context.view_layer.objects.active = o

# ---------- unir e limpar ----------
for o in malhas:  # tira pais (glTF importa com nós vazios) mantendo a posição
    ativar(o); bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
ativar(malhas[0], *malhas[1:])
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
if len(malhas) > 1: bpy.ops.object.join()
orig = bpy.context.active_object; orig.name = "original"
for o in list(bpy.context.scene.objects):
    if o.type != "MESH": bpy.data.objects.remove(o)
ESCALA = 100 / max(orig.dimensions)  # trabalha com o maior lado = 100; volta no fim
orig.scale = (ESCALA,) * 3
ativar(orig); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
tamanho = max(orig.dimensions)
bm = bmesh.new(); bm.from_mesh(orig.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=tamanho * 1e-5)
bm.to_mesh(orig.data); bm.free()
tem_textura = any(n.type == "TEX_IMAGE" and n.image for m in orig.data.materials if m and m.use_nodes for n in m.node_tree.nodes)
log(f"importado: {len(orig.data.polygons)} faces, tamanho {tamanho:.3f}, textura={tem_textura}")

# ---------- voxel remesh: malha fechada e manifold (QuadriFlow exige) ----------
quad = orig.copy(); quad.data = orig.data.copy(); quad.name = NOME
bpy.context.collection.objects.link(quad)
ativar(quad)
# QuadriFlow gasta muita RAM: entra com ~3x as faces pedidas (PC de 8 GB). Decimate quebraria o manifold,
# então ajusta o tamanho do voxel (faces ~ 1/voxel²); o shrinkwrap depois recupera o detalhe.
alvo = FACES * 3  # piso de 120000 fazia o QuadriFlow travar (dolphins: 2000 faces passou de 400s para 4s)
base_mesh = quad.data.copy()
voxel = tamanho / 150
for _ in range(4):
    quad.data = base_mesh.copy(); quad.data.remesh_voxel_size = voxel
    bpy.ops.object.voxel_remesh()
    n = len(quad.data.polygons)
    if alvo * 0.6 <= n <= alvo * 1.4: break
    voxel *= (n / alvo) ** 0.5
log(f"voxel remesh: {len(quad.data.polygons)} faces (voxel {voxel:.4f})")

def consertar(me):
    """Pontos não-manifold (partes finas que se tocam): apaga em volta, tampa buracos, normais coerentes."""
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=voxel * 0.05)
    for _ in range(8):
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=voxel * 0.05)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        ruins = {v for v in bm.verts if not v.is_manifold}
        ruins |= {v for e in bm.edges if not (e.is_manifold and e.is_contiguous) for v in e.verts}
        if not ruins: break
        faces = {f for v in ruins for f in v.link_faces}
        bmesh.ops.delete(bm, geom=list(faces), context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        bmesh.ops.holes_fill(bm, edges=bm.edges, sides=0)
    # remove pedaços minúsculos soltos (sujeira do voxel)
    ilhas, vistos = [], set()
    for f in bm.faces:
        if f in vistos: continue
        pilha, ilha = [f], []
        vistos.add(f)
        while pilha:
            g = pilha.pop(); ilha.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in vistos: vistos.add(h); pilha.append(h)
        ilhas.append(ilha)
    maior = max(len(i) for i in ilhas)
    bmesh.ops.delete(bm, geom=[f for i in ilhas if len(i) < maior * 0.002 for f in i], context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    restantes = sum(1 for v in bm.verts if not v.is_manifold) + sum(1 for e in bm.edges if not (e.is_manifold and e.is_contiguous))
    bm.to_mesh(me); bm.free()
    return restantes

log(f"conserto: {consertar(quad.data)} vértices não-manifold restantes")

def checa_qf(me, tol=1e-4):
    """Mesmo teste que o Blender faz antes do QuadriFlow."""
    nf = [0] * len(me.edges); primeiro = {}; mais2 = flip = 0
    for l in me.loops:
        e = l.edge_index; nf[e] += 1
        if nf[e] > 2: mais2 += 1
        if primeiro.get(e) == l.vertex_index: flip += 1
        primeiro.setdefault(e, l.vertex_index)
    curtas = sum(1 for e in me.edges if all(abs(a - b) <= tol for a, b in zip(me.vertices[e.vertices[0]].co, me.vertices[e.vertices[1]].co)))
    return dict(mais2=mais2, flip=flip, fio=nf.count(0), curtas=curtas)
log("checagem QuadriFlow:", checa_qf(quad.data))

# ---------- QuadriFlow: só quads (se recusar, plano B: voxel remesh direto) ----------
antes = len(quad.data.polygons)
try:  # Blender lança RuntimeError ("Remeshing failed") em vez de devolver a malha intacta
    bpy.ops.object.quadriflow_remesh(mode="FACES", target_faces=FACES, use_mesh_symmetry=False,
                                     use_preserve_sharp=True, use_preserve_boundary=True, smooth_normals=False, seed=0)
    qf_ok = len(quad.data.polygons) != antes
except RuntimeError as err:
    qf_ok = False; log("QuadriFlow falhou:", err)
if not qf_ok:
    log("plano B: voxel remesh direto (quads quase todos)")
    v = voxel
    for _ in range(6):
        quad.data = base_mesh.copy(); quad.data.remesh_voxel_size = v
        bpy.ops.object.voxel_remesh()
        n = len(quad.data.polygons)
        if FACES * 0.8 <= n <= FACES * 1.25: break
        v *= (n / FACES) ** 0.5
quads = sum(1 for p in quad.data.polygons if len(p.vertices) == 4)
log(f"quadriflow: {len(quad.data.polygons)} faces, {quads} quads ({100 * quads / len(quad.data.polygons):.1f}%)")

# ---------- shrinkwrap: cola de volta na superfície original ----------
sw = quad.modifiers.new("cola", "SHRINKWRAP")
sw.target = orig; sw.wrap_method = "NEAREST_SURFACEPOINT"  # PROJECT atravessaria partes finas e faria espinhos
bpy.ops.object.modifier_apply(modifier=sw.name)
quad.data.shade_smooth() if hasattr(quad.data, "shade_smooth") else bpy.ops.object.shade_smooth()

# ---------- UV + bake da cor ----------
quad.data.materials.clear()
mat = bpy.data.materials.new(NOME); mat.use_nodes = True; quad.data.materials.append(mat)
if tem_textura:
    ativar(quad)
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.002)
    bpy.ops.object.mode_set(mode="OBJECT")
    img = bpy.data.images.new(f"{NOME}_cor", TEX, TEX)
    nos = mat.node_tree.nodes
    tex = nos.new("ShaderNodeTexImage"); tex.image = img; nos.active = tex
    mat.node_tree.links.new(tex.outputs["Color"], nos["Principled BSDF"].inputs["Base Color"])
    cena = bpy.context.scene
    cena.render.engine = "CYCLES"; cena.cycles.device = "CPU"; cena.cycles.samples = 1
    b = cena.render.bake
    b.use_selected_to_active = True; b.use_cage = False; b.cage_extrusion = tamanho * 0.01; b.max_ray_distance = tamanho * 0.03
    b.use_pass_direct = False; b.use_pass_indirect = False; b.use_pass_color = True; b.margin = 8
    ativar(quad, orig)
    bpy.ops.object.bake(type="DIFFUSE")
    img.filepath_raw = os.path.join(SAIDA, f"{NOME}_cor.png"); img.file_format = "PNG"; img.save()
    log("textura assada", img.filepath_raw)

# ---------- exportar ----------
bpy.data.objects.remove(orig)
ativar(quad)
quad.scale = (1 / ESCALA,) * 3
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
base = os.path.join(SAIDA, NOME)
bpy.ops.wm.obj_export(filepath=base + "_quads.obj", export_selected_objects=True, export_materials=True, path_mode="COPY")
bpy.ops.export_scene.fbx(filepath=base + "_quads.fbx", use_selection=True, path_mode="COPY", embed_textures=True)
bpy.ops.export_scene.gltf(filepath=base + "_jogo.glb", use_selection=True, export_format="GLB")
bpy.ops.wm.stl_export(filepath=base + "_impressao.stl", export_selected_objects=True)
bpy.ops.wm.save_as_mainfile(filepath=base + ".blend")
log(f"PRONTO: {len(quad.data.polygons)} faces ({quads} quads) em {SAIDA}")
