"""MakeHuman (CC0) verisinden oyuncu GLB dosyalarını üretir.

Kullanım: python3 tools/build_characters.py <makehuman/data> <sistem-varlıkları> <çıktı-klasörü>
Kaynaklar ve lisanslar: public/assets/LICENSES.md
"""
import json, struct, sys, os
import numpy as np

MH, AS, OUT = sys.argv[1:4]
BONES = [  # ad, üst kemik, birleştirilen MakeHuman kemikleri
    ("hips", None, ["root", "pelvis.L", "pelvis.R"]),
    ("spine", "hips", ["spine05", "spine04"]),
    ("chest", "spine", ["spine03", "spine02", "breast.L", "breast.R"]),
    ("upperChest", "chest", ["spine01"]),
    ("neck", "upperChest", ["neck01", "neck02"]),
    ("head", "neck", ["neck03", "head"]),
]
for s, S in (("L", "l"), ("R", "r")):
    BONES += [
        ("shoulder" + s, "upperChest", ["clavicle." + s, "shoulder01." + s]),
        ("upperArm" + s, "shoulder" + s, ["upperarm01." + s, "upperarm02." + s]),
        ("foreArm" + s, "upperArm" + s, ["lowerarm01." + s, "lowerarm02." + s]),
        ("hand" + s, "foreArm" + s, ["wrist." + s]),
        ("upperLeg" + s, "hips", ["upperleg01." + s, "upperleg02." + s]),
        ("lowerLeg" + s, "upperLeg" + s, ["lowerleg01." + s, "lowerleg02." + s]),
        ("foot" + s, "lowerLeg" + s, ["foot." + s]),
        ("toe" + s, "foot" + s, ["toe1-1." + s]),
    ]
NAMES = [b[0] for b in BONES]
IDX = {n: i for i, n in enumerate(NAMES)}
SKEL = json.load(open(f"{MH}/rigs/default.mhskel"))
RAW_W = json.load(open(f"{MH}/rigs/default_weights.mhw"))["weights"]


def read_obj(path):
    v, vt, faces, groups, g = [], [], [], [], ""
    for l in open(path):
        t = l.split()
        if not t:
            continue
        if t[0] == "v":
            v.append([float(x) for x in t[1:4]])
        elif t[0] == "vt":
            vt.append([float(x) for x in t[1:3]])
        elif t[0] == "g":
            g = t[1] if len(t) > 1 else ""
        elif t[0] == "f":
            c = [p.split("/") for p in t[1:]]
            faces.append([(int(p[0]) - 1, int(p[1]) - 1 if len(p) > 1 and p[1] else 0) for p in c])
            groups.append(g)
    return np.array(v), np.array(vt), faces, groups


BASE_V, BASE_T, BASE_F, BASE_G = read_obj(f"{MH}/3dobjs/base.obj")


def owner(bone):
    """MakeHuman kemiğini sadeleştirilmiş iskelete bağlar."""
    while bone:
        for i, (_, _, src) in enumerate(BONES):
            if bone in src:
                return i
        if bone.startswith("toe"):
            return IDX["toe" + bone[-1]]
        bone = SKEL["bones"][bone]["parent"]
    return 0


WEIGHTS = np.zeros((len(BASE_V), len(BONES)))
for bone, vw in RAW_W.items():
    k = owner(bone)
    for vi, w in vw:
        WEIGHTS[vi, k] += w
_s = WEIGHTS.sum(1)
WEIGHTS[_s < 1e-6, 0] = 1
WEIGHTS /= WEIGHTS.sum(1, keepdims=True)


def target(v, name, amount):
    for l in open(f"{MH}/targets/{name}.target"):
        t = l.split()
        if len(t) == 4 and t[0] != "#":
            v[int(t[0])] += amount * np.array(t[1:], float)


def fit(path, body):
    """MHCLO giysisini gövdeye oturtur; konum ve kemik ağırlığı döndürür."""
    scale, rows, dele, mode, obj = np.ones(3), [], set(), None, None
    for l in open(path):
        t = l.split()
        if not t or t[0].startswith("#"):
            continue
        if t[0] in ("x_scale", "y_scale", "z_scale"):
            ax = "xyz".index(t[0][0])
            scale[ax] = abs(body[int(t[1]), ax] - body[int(t[2]), ax]) / float(t[3])
        elif t[0] == "obj_file":
            obj = t[1]
        elif t[0] == "verts":
            mode = "v"
        elif t[0] == "delete_verts":
            mode = "d"
        elif mode == "v" and t[0].lstrip("-").isdigit():
            rows.append(t)
        elif mode == "d" and t[0].isdigit():
            k = 0
            while k < len(t):
                if k + 2 < len(t) and t[k + 1] == "-":
                    dele.update(range(int(t[k]), int(t[k + 2]) + 1))
                    k += 3
                else:
                    dele.add(int(t[k]))
                    k += 1
    pos, wei = [], []
    for t in rows:
        if len(t) == 1:
            pos.append(body[int(t[0])])
            wei.append(WEIGHTS[int(t[0])])
        else:
            i, w, o = [int(x) for x in t[:3]], np.array(t[3:6], float), np.array(t[6:9], float)
            pos.append(w @ body[i] + o * scale)
            wei.append(np.clip(w, 0, None) @ WEIGHTS[i])
    wei = np.array(wei)
    _, vt, faces, _ = read_obj(os.path.join(os.path.dirname(path), obj))
    return np.array(pos), wei / wei.sum(1, keepdims=True), vt, faces, dele


def normals(pos, faces):
    n = np.zeros_like(pos)
    for f in faces:
        i = [c[0] for c in f]
        a = np.cross(pos[i[2]] - pos[i[0]], pos[i[-1]] - pos[i[1]])
        n[i] += a
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def soup(pos, nrm, wei, vt, faces, keep=lambda f: True):
    """Üçgen çorbası: (n, 3, 3 konum + 3 normal + 2 uv + kemikler)"""
    full = np.concatenate([pos, nrm], 1)
    out = []
    for f in faces:
        if not keep(f):
            continue
        c = [np.concatenate([full[a], vt[b], wei[a]]) for a, b in f]
        for k in range(1, len(c) - 1):
            out.append([c[0], c[k], c[k + 1]])
    return np.array(out) if out else np.zeros((0, 3, 8 + len(BONES)))


def clip(tris, axis, value, above):
    sgn = 1 if above else -1
    out = []
    for t in tris:
        d = sgn * (t[:, axis] - value)
        if (d >= 0).all():
            out.append(t)
            continue
        if (d < 0).all():
            continue
        poly = []
        for i in range(3):
            a, b, da, db = t[i], t[(i + 1) % 3], d[i], d[(i + 1) % 3]
            if da >= 0:
                poly.append(a)
            if da * db < 0:
                poly.append(a + (b - a) * da / (da - db))
        for k in range(1, len(poly) - 1):
            out.append(np.array([poly[0], poly[k], poly[k + 1]]))
    return np.array(out) if out else np.zeros((0,) + tris.shape[1:])


def rect(t, x0, y0, x1, y1, flip=True):
    """0..1 uv'yi atlastaki görüntü dikdörtgenine (üstten y) taşır."""
    t = t.copy()
    t[..., 6] = x0 + t[..., 6] * (x1 - x0)
    t[..., 7] = 1 - (y1 - t[..., 7] * (y1 - y0))
    return t


def rodrigues(axis, a):
    x, y, z = axis / np.linalg.norm(axis)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


def curl_fingers(v, joint, angles):
    """Parmakları gevşek duruma getirir; el tek kemik olarak dışa aktarılır."""
    for S in "LR":
        jp = lambda b, e="head": joint(f"{b}.{S}____{e}")
        across = jp("finger5-1") - jp("finger2-1")
        along = jp("finger3-1") - jp("wrist")
        palm = np.cross(across, along)
        inward = np.array([-1.0 if S == "L" else 1.0, -1.0, 0])
        if palm @ inward < 0:
            palm = -palm
        M = {}
        for fi in range(1, 6):
            A = np.eye(4)
            for seg in range(1, 4):
                b = f"finger{fi}-{seg}"
                h, d = jp(b), jp(b, "tail") - jp(b)
                ax = np.cross(d, palm)
                R = np.eye(4)
                R[:3, :3] = rodrigues(ax, np.radians(angles[seg - 1] * (0.45 if fi == 1 else 0.8 + 0.1 * fi)))
                R[:3, 3] = h - R[:3, :3] @ h
                A = A @ R
                M[b] = A.copy()
        acc, tot = np.zeros_like(v), np.zeros(len(v))
        for b, A in M.items():
            for vi, w in RAW_W.get(f"{b}.{S}", []):
                acc[vi] += w * (A[:3, :3] @ v[vi] + A[:3, 3])
                tot[vi] += w
        v += acc - tot[:, None] * v
    return v


def shape(race, extra, keeper, muscle):
    """Irk, kas ve yüz hedefleriyle biçimlenmiş gövde (MakeHuman biriminde)"""
    v = BASE_V.copy()
    for r, a in race.items():
        target(v, f"macrodetails/{r}-male-young", a)
    m = "universal-male-young-%smuscle-averageweight"
    target(v, "macrodetails/" + m % "average", 1 - muscle)
    target(v, "macrodetails/" + m % "max", muscle)
    target(v, "macrodetails/proportions/male-young-averagemuscle-averageweight-idealproportions", 0.6)
    for t, a in extra:
        target(v, t, a)
    joint = lambda j: v[SKEL["joints"][j]].mean(0)
    v = curl_fingers(v, joint, (10, 14, 10) if keeper else (26, 38, 26))
    return v, {j: joint(j) for j in SKEL["joints"]}


def simple(r):
    return soup(r[0], normals(r[0], r[3]), r[1], r[2], r[3])


def solid(t):
    """Bütün köşeleri baş kemiğine bağlar."""
    head = np.zeros(len(BONES))
    head[IDX["head"]] = 1
    return np.concatenate([t[..., :8], np.broadcast_to(head, t[..., 8:].shape)], -1)


def wardrobe(name, styles, race, extra, height, muscle):
    """Oyuncunun seçebileceği saçlar: hepsi aynı başa oturtulur, her biri ayrı parçadır."""
    v, joints = shape(race, extra, False, muscle)
    hp = fit(f"{AS}/clothes/shoes06/shoes06.mhclo", v)[0]
    body_ids = sorted({c[0] for f, g in zip(BASE_F, BASE_G) if g == "body" for c in f})
    low, top = hp[:, 1].min(), v[body_ids, 1].max()
    T = lambda p: (p - [0, low, 0]) * (height / (top - low))
    J = np.array([T(joints[SKEL["bones"][b[2][0]]["head"]]) for b in BONES])
    prims = []
    for h in styles:
        r = fit(f"{AS}/hair/{h}/{h}.mhclo", v)
        prims.append((h, solid(simple((T(r[0]),) + r[1:]))))
    write_glb(f"{OUT}/{name}.glb", prims, J)
    print(name, {n: len(t) for n, t in prims})


def build(name, race, skin, hair, brow, extra=(), keeper=False, height=1.82, muscle=0.6):
    v, joints = shape(race, extra, keeper, muscle)

    d = f"{AS}/clothes"
    suit = "male_casualsuit02" if keeper else "male_casualsuit04"
    sp, sw, st, sf, sdel = fit(f"{d}/{suit}/{suit}.mhclo", v)
    hp, hw, ht, hf, hdel = fit(f"{d}/shoes06/shoes06.mhclo", v)
    # metreye çevir, zemini y=0'a, boyu istenen değere getir
    body_ids = sorted({c[0] for f, g in zip(BASE_F, BASE_G) if g == "body" for c in f})
    low, top = hp[:, 1].min(), v[body_ids, 1].max()
    k = height / (top - low)
    T = lambda p: (p - [0, low, 0]) * k
    fitted = lambda path: (lambda r: (T(r[0]),) + r[1:])(fit(path, v))
    hairs = [fitted(f"{AS}/hair/{h}/{h}.mhclo") for h in hair]
    brows = fitted(f"{AS}/eyebrows/{brow}/{brow}.mhclo")
    eyes = fitted(f"{MH}/eyes/low-poly/low-poly.mhclo")
    v, sp, hp = T(v), T(sp), T(hp)
    joints = {a: T(b) for a, b in joints.items()}
    J = np.array([joints[SKEL["bones"][b[2][0]]["head"]] for b in BONES])
    hipY, kneeY = J[IDX["upperLegL"], 1], J[IDX["lowerLegL"], 1]
    ankleY = J[IDX["footL"], 1]
    crotch = hipY - 0.085
    hem = kneeY + 0.115
    sockTop = kneeY - 0.075

    bodyF = [f for f, g in zip(BASE_F, BASE_G) if g == "body"]
    n = normals(v, bodyF)
    legw = WEIGHTS[:, [IDX[x + s] for x in ("upperLeg", "lowerLeg", "foot", "toe") for s in "LR"]].sum(1)
    hand = WEIGHTS[:, IDX["handL"]] + WEIGHTS[:, IDX["handR"]]

    # --- forma ve şort
    sn = normals(sp, sf)
    armw = sw[:, [IDX[x + s] for x in ("shoulder", "upperArm", "foreArm", "hand") for s in "LR"]].sum(1)
    is_sleeve = lambda f: keeper and np.mean([armw[c[0]] for c in f]) > 0.6 and np.mean([abs(sp[c[0], 0]) for c in f]) > 0.2
    is_shirt = lambda f: np.mean([st[c[1]][1] for c in f]) > 0.6 or is_sleeve(f)
    # bol kesim: göğüsten bele doğru kumaşı gövdeden uzaklaştır
    chestY = J[IDX["upperChest"], 1]
    loose = np.clip((chestY + 0.08 - sp[:, 1]) / 0.3, 0, 1) * (1 - np.clip(armw * 2, 0, 1))
    shirt_v = np.zeros(len(sp), bool)
    for f in sf:
        if is_shirt(f):
            shirt_v[[c[0] for c in f]] = True
    flat = sn * [1, 0, 1]
    sp = sp + flat * (0.006 + 0.02 * loose[:, None]) * shirt_v[:, None]
    # kol ağzını genişlet
    for S in "LR":
        a, b = J[IDX["upperArm" + S]], J[IDX["foreArm" + S]]
        d = (b - a) / np.linalg.norm(b - a)
        along = (sp - a) @ d
        radial = sp - a - along[:, None] * d
        m = shirt_v & (sw[:, IDX["upperArm" + S]] > 0.5) & (np.sign(sp[:, 0]) == np.sign(a[0]))
        g = (0.10 if keeper else 0.22) * np.clip(along / 0.16, 0, 1)
        sp[m] += (radial * g[:, None])[m]
    shirt = soup(sp, sn, sw, st, sf, lambda f: is_shirt(f) and not is_sleeve(f))
    sleeve = soup(sp, sn, sw, st, sf, is_sleeve)
    if len(sleeve):
        q = sleeve.reshape(-1, sleeve.shape[-1])
        q[:, 6] = 0.5 + 0.5 * np.clip(q[:, 5], -1, 1)
        q[:, 7] = np.clip((np.abs(q[:, 0]) - 0.2) / (abs(J[IDX["handL"], 0]) - 0.2), 0, 1)
        shirt = np.concatenate([shirt, rect(q.reshape(sleeve.shape), 0.84, 0.44, 0.98, 0.70)])
    pants = clip(soup(sp, sn, sw, st, sf, lambda f: not is_shirt(f)), 1, hem, True)
    p = pants.reshape(-1, pants.shape[-1])
    t = np.clip((crotch + 0.07 - p[:, 1]) / (crotch + 0.07 - hem), 0, 1)
    side = np.where(p[:, 0] > 0, 1.0, -1.0)
    hipJ, kneeJ = J[IDX["upperLegL"]], J[IDX["lowerLegL"]]
    a = (hipJ[1] - p[:, 1]) / (hipJ[1] - kneeJ[1])
    cx = side * (hipJ[0] + a * (kneeJ[0] - hipJ[0]))
    cz = hipJ[2] + a * (kneeJ[2] - hipJ[2])
    grow = 1 + 0.26 * t
    p[:, 0] = cx + (p[:, 0] - cx) * grow
    p[:, 2] = cz + (p[:, 2] - cz) * grow
    inner = side * p[:, 0] < 0.006
    p[inner & (t > 0.35), 0] = (side * 0.006)[inner & (t > 0.35)]
    pants = p.reshape(pants.shape)

    # --- çorap: baldır yüzeyinin 5 mm dışı
    shin = lambda f: all(legw[c[0]] > 0.9 and v[c[0], 1] < sockTop + 0.05 and v[c[0], 1] > ankleY - 0.045 for c in f)
    # ayakkabının içinde kalan kısım gövdeye gömülür; yoksa ayak bükülünce üstten taşar
    instep = np.clip((v[:, 2] - J[IDX["footL"], 2] - 0.035) / 0.03, 0, 1) * np.clip((ankleY + 0.045 - v[:, 1]) / 0.02, 0, 1)
    off = np.interp(v[:, 1], [ankleY - 0.03, ankleY + 0.005, ankleY + 0.06], [-0.012, 0.0, 0.0055])
    q = v + n * (off * (1 - instep) - 0.016 * instep)[:, None]
    sock = clip(soup(q, n, WEIGHTS, BASE_T, bodyF, shin), 1, sockTop, False)
    s = sock.reshape(-1, sock.shape[-1])
    c = np.where(s[:, 0] > 0, J[IDX["lowerLegL"], 0], J[IDX["lowerLegR"], 0])
    s[:, 6] = 0.5 + 0.5 * np.clip((s[:, 0] - c) / 0.08, -1, 1)
    s[:, 7] = np.clip((s[:, 1] - ankleY) / (sockTop - ankleY), 0, 1)
    sock = rect(s.reshape(sock.shape), 0.35, 0.76, 0.65, 0.98)
    shoe = rect(soup(hp, normals(hp, hf), hw, ht, hf, lambda f: not all(ht[c[1]][0] > 0.75 and ht[c[1]][1] < 0.17 for c in f)), 0.02, 0.72, 0.30, 0.99)
    kit = [shirt, pants, sock, shoe]
    if keeper:
        wrist = {S: J[IDX["hand" + S]] for S in "LR"}
        g = v + n * 0.0075
        gl = soup(g, n, WEIGHTS, BASE_T, bodyF, lambda f: all(hand[c[0]] > 0.35 for c in f))
        q = gl.reshape(-1, gl.shape[-1])
        q[:, 6] = np.where(np.abs(q[:, 5]) > 0.55, 0.25, 0.75)
        q[:, 7] = 0.5 + 0.5 * np.clip(q[:, 5], -1, 1)
        kit.append(rect(q.reshape(gl.shape), 0.70, 0.76, 0.95, 0.98))

    # --- ten: giysinin altında kalan yüzler atılır
    hidden = np.zeros(len(v), bool)
    for i in sdel:
        if i < len(v) and v[i, 1] > crotch - 0.02:
            hidden[i] = True
    hidden |= (legw > 0.5) & ((v[:, 1] > hem + 0.075) | (v[:, 1] < sockTop - 0.012))
    if keeper:
        hidden |= hand > 0.6
    skin_t = soup(v, n, WEIGHTS, BASE_T, bodyF, lambda f: not all(hidden[c[0]] for c in f))
    if keeper:
        pass

    prims = [("skin", skin_t), ("kit", np.concatenate(kit)), ("eyes", solid(simple(eyes))), ("brows", solid(simple(brows)))]
    if hairs:
        prims.append(("hair", solid(np.concatenate([simple(h) for h in hairs]))))
    write_glb(f"{OUT}/{name}.glb", prims, J)
    print(name, {n: len(t) for n, t in prims}, "boy", height, "diz", round(kneeY, 3))


def write_glb(path, prims, J):
    blob, views, acc = b"", [], []

    def add(arr, ctype, typ, target=None, norm=False, mm=False):
        nonlocal blob
        blob += b"\0" * (-len(blob) % 4)
        raw = arr.tobytes()
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(raw), **({"target": target} if target else {})})
        blob += raw
        a = {"bufferView": len(views) - 1, "componentType": ctype, "count": len(arr), "type": typ}
        if norm:
            a["normalized"] = True
        if mm:
            a["min"], a["max"] = arr.min(0).tolist(), arr.max(0).tolist()
        acc.append(a)
        return len(acc) - 1

    parent = [IDX[b[1]] if b[1] else -1 for b in BONES]
    nodes = [{"name": n, "translation": (J[i] - (J[parent[i]] if parent[i] >= 0 else 0)).tolist()} for i, n in enumerate(NAMES)]
    for i, p in enumerate(parent):
        if p >= 0:
            nodes[p].setdefault("children", []).append(i)
    ibm = np.tile(np.eye(4, dtype=np.float32), (len(J), 1, 1))
    ibm[:, 3, :3] = -J  # sütun öncelikli
    skin_acc = add(ibm.reshape(-1, 16), 5126, "MAT4")
    meshes, mats, roots = [], [], [0]
    for name, tris in prims:
        v = tris.reshape(-1, tris.shape[-1]).copy()
        v[:, 7] = 1 - v[:, 7]
        key = np.round(np.concatenate([v[:, :3] * 1e5, v[:, 3:6] * 50, v[:, 6:8] * 8192], 1)).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        u, inv = v[first], inv.reshape(-1)
        w = u[:, 8:]
        ji = np.argsort(-w, axis=1)[:, :4]
        jw = np.take_along_axis(w, ji, 1)
        jw = np.round(jw / jw.sum(1, keepdims=True) * 255).astype(int)
        jw[:, 0] += 255 - jw.sum(1)
        nn = u[:, 3:6] / np.maximum(np.linalg.norm(u[:, 3:6], axis=1, keepdims=True), 1e-9)
        at = {
            "POSITION": add(u[:, :3].astype("<f4"), 5126, "VEC3", 34962, mm=True),
            "NORMAL": add(nn.astype("<f4"), 5126, "VEC3", 34962),
            "TEXCOORD_0": add(u[:, 6:8].astype("<f4"), 5126, "VEC2", 34962),
            "JOINTS_0": add(ji.astype("u1"), 5121, "VEC4", 34962),
            "WEIGHTS_0": add(jw.astype("u1"), 5121, "VEC4", 34962, norm=True),
        }
        mats.append({"name": name})
        meshes.append({"name": name, "primitives": [{"attributes": at, "indices": add(inv.astype("<u2" if len(u) < 65535 else "<u4"), 5123 if len(u) < 65535 else 5125, "SCALAR", 34963), "material": len(mats) - 1}]})
        nodes.append({"name": name, "mesh": len(meshes) - 1, "skin": 0})
        roots.append(len(nodes) - 1)
    blob += b"\0" * (-len(blob) % 4)
    g = {"asset": {"version": "2.0", "generator": "9.15 build_characters"}, "scene": 0, "scenes": [{"nodes": roots}], "nodes": nodes, "meshes": meshes, "materials": mats,
         "skins": [{"joints": list(range(len(J))), "inverseBindMatrices": skin_acc, "skeleton": 0}], "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": len(blob)}]}
    js = json.dumps(g, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(blob)))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x4E4942) + blob)


os.makedirs(OUT, exist_ok=True)
build("player-a", {"caucasian": 1.0}, "light1", ["short04"], "eyebrow006", [("head/head-rectangular", 0.5)], height=1.83)
build("player-b", {"african": 1.0}, "dark", [], "eyebrow001", [("head/head-oval", 0.5)], height=1.86, muscle=0.75)
C = dict(race={"caucasian": 0.5, "asian": 0.5}, extra=[("head/head-square", 0.4)], height=1.79, muscle=0.5)
build("player-c", skin="light2", hair=["short02"], brow="eyebrow006", **C)
wardrobe("hair", ["short01", "short02", "short03", "short04", "afro01", "bob02", "ponytail01"], **C)
build("keeper", {"caucasian": 0.8, "african": 0.2}, "light1", ["short01"], "eyebrow001", [("head/head-oval", 0.4)], keeper=True, height=1.91)
