"""Küçük BVH okuyucu: eklem ağacı, dinlenme konumları ve kare başına dünya dönüşleri."""
import numpy as np


def rot(axis, deg):
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    m = np.zeros(a.shape + (3, 3))
    i = "XYZ".index(axis)
    j, k = (i + 1) % 3, (i + 2) % 3
    m[..., i, i] = 1
    m[..., j, j] = c
    m[..., k, k] = c
    m[..., j, k] = -s
    m[..., k, j] = s
    return m


class Bvh:
    # CMU birimi: 1 / 0.45 inç
    SCALE = 0.0254 / 0.45

    def __init__(self, path):
        lines = open(path).read().split("\n")
        self.names, self.parent, self.offset, self.channels = [], [], [], []
        stack, i = [], 0
        while not lines[i].strip().startswith("MOTION"):
            t = lines[i].split()
            if t and t[0] in ("ROOT", "JOINT", "End"):
                self.names.append(t[1] if t[0] != "End" else self.names[stack[-1]] + "_end")
                self.parent.append(stack[-1] if stack else -1)
                self.channels.append([])
                self.offset.append(None)
                stack.append(len(self.names) - 1)
            elif t and t[0] == "OFFSET":
                self.offset[stack[-1]] = np.array(t[1:4], float) * self.SCALE
            elif t and t[0] == "CHANNELS":
                self.channels[stack[-1]] = t[2:]
            elif t and t[0] == "}":
                stack.pop()
            i += 1
        n = int(lines[i + 1].split()[1])
        self.dt = float(lines[i + 2].split()[2])
        self.data = np.array([l.split() for l in lines[i + 3 : i + 3 + n]], float)
        self.idx = {n: k for k, n in enumerate(self.names)}
        self._solve()

    def _solve(self):
        f = len(self.data)
        col = 0
        self.R, self.P, self.rest = [], [], []
        for k in range(len(self.names)):
            r = np.tile(np.eye(3), (f, 1, 1))
            t = np.tile(self.offset[k], (f, 1))
            for ch in self.channels[k]:
                v = self.data[:, col]
                col += 1
                if ch.endswith("position"):
                    t[:, "XYZ".index(ch[0])] += v * self.SCALE
                else:
                    r = r @ rot(ch[0], v)
            p = self.parent[k]
            if p < 0:
                self.R.append(r)
                self.P.append(t)
                self.rest.append(self.offset[k])
            else:
                self.R.append(self.R[p] @ r)
                self.P.append(self.P[p] + np.einsum("fij,fj->fi", self.R[p], t))
                self.rest.append(self.rest[p] + self.offset[k])
        self.R, self.P, self.rest = map(np.array, (self.R, self.P, self.rest))

    def pos(self, name):
        return self.P[self.idx[name]]
