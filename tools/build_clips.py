"""CMU hareket yakalama kliplerini (BVH) oyunun iskeletine aktarır.

Kullanım: python3 tools/build_clips.py <bvh-klasörü> <çıktı.bin> <örnek-oyuncu.glb>
Biçim: uint32 başlık boyu + JSON başlık + int16 kareler (kök xyz mm, ardından kemik başına yerel xyzw).
Çıktıdaki kemiklerin dinlenme dönüşü birimdir; yön kuralı: karakter +z'ye bakar.
"""
import json, struct, sys
import numpy as np
from bvh import Bvh

SRC, OUT = sys.argv[1:3]
FPS = 60
MAP = [  # hedef kemik, üst, BVH kemiği, yön için BVH çocuğu, hedefin dinlenme yönü
    ("hips", None, "Hips", None, None), ("spine", "hips", "LowerBack", None, None), ("chest", "spine", "Spine", None, None),
    ("upperChest", "chest", "Spine1", None, None), ("neck", "upperChest", "Neck1", None, None), ("head", "neck", "Head", None, None)]


def glb_rest(path):
    d = open(path, "rb").read()
    n = struct.unpack("<I", d[12:16])[0]
    g = json.loads(d[20 : 20 + n])
    pos, out = {}, {}
    def walk(i, p):
        q = p + np.array(g["nodes"][i].get("translation", [0, 0, 0]))
        out[g["nodes"][i]["name"]] = q
        for c in g["nodes"][i].get("children", []):
            walk(c, q)
    walk(0, np.zeros(3))
    return out


rest = glb_rest(sys.argv[3])
for s, S in (("L", "Left"), ("R", "Right")):
    MAP += [("shoulder" + s, "upperChest", S + "Shoulder", None, None), ("upperArm" + s, "shoulder" + s, S + "Arm", S + "ForeArm", "foreArm" + s),
            ("foreArm" + s, "upperArm" + s, S + "ForeArm", S + "Hand", "hand" + s), ("hand" + s, "foreArm" + s, S + "Hand", S + "Hand-", "hand" + s),
            ("upperLeg" + s, "hips", S + "UpLeg", S + "Leg", "lowerLeg" + s), ("lowerLeg" + s, "upperLeg" + s, S + "Leg", S + "Foot", "foot" + s),
            ("foot" + s, "lowerLeg" + s, S + "Foot", None, None), ("toe" + s, "foot" + s, S + "ToeBase", None, None)]
NAMES = [m[0] for m in MAP]


def arc(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def quat(m):
    w = np.sqrt(np.maximum(0, 1 + m[:, 0, 0] + m[:, 1, 1] + m[:, 2, 2])) / 2
    x = np.sqrt(np.maximum(0, 1 + m[:, 0, 0] - m[:, 1, 1] - m[:, 2, 2])) / 2
    y = np.sqrt(np.maximum(0, 1 - m[:, 0, 0] + m[:, 1, 1] - m[:, 2, 2])) / 2
    z = np.sqrt(np.maximum(0, 1 - m[:, 0, 0] - m[:, 1, 1] + m[:, 2, 2])) / 2
    x = np.copysign(x, m[:, 2, 1] - m[:, 1, 2])
    y = np.copysign(y, m[:, 0, 2] - m[:, 2, 0])
    z = np.copysign(z, m[:, 1, 0] - m[:, 0, 1])
    q = np.stack([x, y, z, w], 1)
    for i in range(1, len(q)):
        if q[i] @ q[i - 1] < 0:
            q[i] = -q[i]
    return q / np.linalg.norm(q, axis=1, keepdims=True)


def world(b, frames):
    D = {}
    for name, par, src, child, tgt in MAP:
        R = b.R[b.idx[src]][frames]
        Q = np.eye(3)
        if child:
            if child.endswith("-"):  # el: ön kolla aynı düzeltme
                ds = b.rest[b.idx[src]] - b.rest[b.parent[b.idx[src]]]
                dt = rest[tgt] - rest[par]
            else:
                ds = b.rest[b.idx[child]] - b.rest[b.idx[src]]
                dt = rest[tgt] - rest[name]
            Q = arc(dt, ds)
        elif name[:4] == "foot" or name[:3] == "toe":
            Q = np.eye(3)
        D[name] = R @ Q
    return D


def solve(b, frames, yaw=0.0, origin=(0, 0)):
    """Dünya dönüşlerinden yerel dönüş ve ölçeklenmiş kök konumu"""
    c, s = np.cos(yaw), np.sin(yaw)
    Y = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    D = {k: Y @ v for k, v in world(b, frames).items()}
    seg = lambda B, x: np.linalg.norm(B.rest[B.idx[x]] - B.rest[B.parent[B.idx[x]]])
    leg_s = seg(b, "LeftLeg") + seg(b, "LeftFoot")
    leg_t = np.linalg.norm(rest["lowerLegL"] - rest["upperLegL"]) + np.linalg.norm(rest["footL"] - rest["lowerLegL"])
    k = leg_t / leg_s
    root = (Y @ (b.P[b.idx["Hips"]][frames] - [origin[0], 0, origin[1]]).T).T * k
    loc = [quat(D[n] if p is None else np.swapaxes(D[p], 1, 2) @ D[n]) for n, p in ((m[0], m[1]) for m in MAP)]
    q = np.stack(loc, 1)
    # taban yüksekliği: ileri kinematikle en alçak ayak noktasını zemine eşitle
    P = {}
    for n, p, *_ in MAP:
        P[n] = root if p is None else P[p] + np.einsum("fij,j->fi", D[p], rest[n] - rest[p])
    foot = np.minimum(P["toeL"][:, 1] - rest["toeL"][1], P["toeR"][:, 1] - rest["toeR"][1])
    heel = np.minimum(P["footL"][:, 1] - rest["footL"][1], P["footR"][:, 1] - rest["footR"][1])
    return root, q, np.minimum(foot, heel), P


def lift(root, low, air=None):
    """Ayak zemin altına inmesin / havada asılı kalmasın"""
    off = low.copy()
    if air:
        a, b = air
        off[a:b] = np.linspace(off[a], off[b], b - a)
    ker = np.ones(5) / 5
    off = np.convolve(np.pad(off, 2, mode="edge"), ker, "valid")
    root[:, 1] -= off
    return root


def loop(root, q, n):
    """Sondaki n kareyi başa karıştırarak kesintisiz döngü üretir"""
    m = len(q) - n
    w = (0.5 - 0.5 * np.cos(np.pi * np.arange(n) / n))[:, None]
    root, q = root.copy(), q.copy()
    root[:n] = root[:n] * w + root[m:] * (1 - w)
    tail = q[m:]
    sg = np.sign((tail * q[:n]).sum(-1, keepdims=True))
    q[:n] = q[:n] * w[:, None] + tail * sg * (1 - w[:, None])
    q[:n] /= np.linalg.norm(q[:n], axis=-1, keepdims=True)
    return root[:m], q[:m]



clips, data = {}, []


def emit(name, root, q, **meta):
    arr = np.concatenate([np.round(root * 1000), np.round(q.reshape(len(q), -1) * 32767)], 1).astype("<i2")
    clips[name] = {"offset": sum(len(d) for d in data), "frames": len(arr), **meta}
    data.append(arr)
    print(name, len(arr), "kare", meta, "kök y", (root[:, 1].min().round(3), root[:, 1].max().round(3)))


# Vuruş: temas karesi 303; ayağın hız yönü +z, topun yeri köken
b = Bvh(f"{SRC}/10_05.bvh")
c = 303
toe = b.pos("RightToeBase")
d = toe[c + 3] - toe[c - 5]
fr = np.arange(c - 240, min(c + 133, len(b.data) - 1), 2)
yaw = -np.arctan2(d[0], d[2])
root, q, low, P = solve(b, fr, yaw, (toe[c][0], toe[c][2]))
root = lift(root, low)
ci = int(np.where(fr >= c)[0][0])
toe_off = P["toeR"][ci]
root[:, 0] -= toe_off[0]
root[:, 2] -= toe_off[2] + 0.2  # ayak ucu topun merkezinin gerisinde
emit("kick", root, q, contact=ci)

# Baraj sıçraması: 16_01
b = Bvh(f"{SRC}/16_01.bvh")
h = b.pos("Hips")[:, 1]
fr = np.arange(60, 262, 2)
l = b.pos("LeftUpLeg")[100] - b.pos("RightUpLeg")[100]
yaw = np.arctan2(l[2], l[0])
root, q, low, P = solve(b, fr, yaw, (b.pos("Hips")[60][0], b.pos("Hips")[60][2]))
ground = np.median(low[:10])
air = np.where(low - ground > 0.03)[0]
print("havada", air[0], air[-1], "tepe", (low - ground).max())
off = np.full(len(low), ground)
root[:, 1] -= off
emit("jump", root, q, takeoff=int(air[0]), landing=int(air[-1]), apex=float((low - ground).max()))

# Bekleme: 40_10 içinden sakin bir bölüm
for name, src, a, n in (("idle", "40_10", 300, 8), ("idle2", "40_10", 1500, 8), ("ready", "102_28", 60, 2.4)):
    b = Bvh(f"{SRC}/{src}.bvh")
    m = int(n * 120)
    if name != "ready":  # en az gezinen pencereyi seç
        hp = b.pos("Hips")
        hands = b.pos("LeftHand")
        starts = range(a, len(hp) - m - 60, 30)
        a = min(starts, key=lambda k: np.ptp(hp[k : k + m], 0).sum() + np.ptp(b.pos("Head")[k : k + m], 0).sum() + 0.5 * np.ptp(hands[k : k + m], 0).sum() + (10 if name == "idle2" and abs(k - used) < m else 0))
        used = a
    fr = np.arange(a, a + m, 2)
    l = (b.pos("LeftUpLeg")[fr] - b.pos("RightUpLeg")[fr]).mean(0)
    yaw = np.arctan2(l[2], l[0])
    o = b.pos("Hips")[fr].mean(0)
    root, q, low, P = solve(b, fr, yaw, (o[0], o[2]))
    root = lift(root, low)
    root, q = loop(root, q, 40)
    emit(name, root, q)

# Sevinç: 143_06 sıçramaları
b = Bvh(f"{SRC}/143_06.bvh")
fr = np.arange(130, 380, 2)
l = b.pos("LeftUpLeg")[140] - b.pos("RightUpLeg")[140]
root, q, low, P = solve(b, fr, np.arctan2(l[2], l[0]), tuple(b.pos("Hips")[130][[0, 2]]))
root[:, 1] -= np.percentile(low, 10)
emit("cheer", root, q)

head = json.dumps({"fps": FPS, "bones": NAMES, "hip": float(rest["hips"][1]), "clips": clips}, separators=(",", ":")).encode()
head += b" " * (-len(head) % 4)
with open(OUT, "wb") as f:
    f.write(struct.pack("<I", len(head)) + head + np.concatenate(data).tobytes())
