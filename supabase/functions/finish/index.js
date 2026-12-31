// src/physics/constants.ts
/** Birimler: metre, saniye, kilogram. Kale çizgisi z = 0, saha +z yönünde, +x vurana göre sağ. */
const BALL_R = .1098;
const BALL_M = .43;
const GRAVITY = 9.81;
const AIR$1 = .6 * Math.PI * BALL_R * BALL_R / BALL_M;
const GOAL_W = 7.32;
const POST_R = .06;
const POST_X = 3.72;
const BAR_Y = 2.5;
const WALL_DIST = 9.15;
const STEP = 1 / 480;
const RECORD_DT = STEP * 4;
// src/physics/num.ts
/**
* Her cihazda son bitine kadar aynı sonucu veren hesaplar. Math.sin ve benzerleri tarayıcıdan tarayıcıya
* son basamakta değişebilir; o fark bir golü kurtarışa çevirir ve sunucunun puanı oyuncununkiyle tutmaz.
* Burada yalnızca + - * / ve karekök var, onları standart kesin tanımlar. Katsayılar fdlibm'dendir.
*/
const HALF_PI_HI = 1.5707963267341256;
const HALF_PI_LO = 6077100506506192e-26;
const LN2_HI = .6931471803691238;
const LN2_LO = 19082149292705877e-26;
/** Çeyrek tur içindeki sinüs ve kosinüs */
function sinKernel(x) {
	const z = x * x;
	return x + x * z * (-.16666666666666632 + z * (.00833333333332249 + z * (-.0001984126982985795 + z * (27557313707070068e-22 + z * (-2.5050760253406863e-8 + z * 158969099521155e-24)))));
}
function cosKernel(x) {
	const z = x * x;
	return 1 - (.5 * z - z * z * (.0416666666666666 + z * (-.001388888888887411 + z * (2480158728947673e-20 + z * (-2.7557314351390663e-7 + z * (2.087572321298175e-9 + z * -11359647557788195e-27))))));
}
function turn(x, shift) {
	const n = Math.round(x / 1.5707963267948966);
	const r = x - n * HALF_PI_HI - n * HALF_PI_LO;
	const q = ((n + shift) % 4 + 4) % 4;
	return q === 0 ? sinKernel(r) : q === 1 ? cosKernel(r) : q === 2 ? -sinKernel(r) : -cosKernel(r);
}
const sin = (x) => turn(x, 0);
const cos = (x) => turn(x, 1);
function exp(x) {
	if (x < -700) return 0;
	const k = Math.round(x / .6931471805599453);
	const hi = x - k * LN2_HI;
	const lo = k * LN2_LO;
	const r = hi - lo;
	const t = r * r;
	const c = r - t * (.16666666666666602 + t * (-.0027777777777015593 + t * (6613756321437934e-20 + t * (-16533902205465252e-22 + t * 4.1381367970572385e-8))));
	let y = 1 - (lo - r * c / (2 - c) - hi);
	for (let i = 0; i < k; i++) y *= 2;
	for (let i = 0; i > k; i--) y *= .5;
	return y;
}
function log(x) {
	if (!(x > 0)) return x === 0 ? -1e400 : NaN;
	if (x === 1e400) return x;
	let k = 0;
	while (x > Math.SQRT2) {
		x *= .5;
		k++;
	}
	while (x < Math.SQRT1_2) {
		x *= 2;
		k--;
	}
	const f = x - 1;
	const s = f / (2 + f);
	const z = s * s;
	const R = z * (.6666666666666735 + z * (.3999999999940942 + z * (.2857142874366239 + z * (.22222198432149784 + z * (.1818357216161805 + z * (.15313837699209373 + z * .14798198605116586))))));
	const h = .5 * f * f;
	return k * LN2_HI - (h - (s * (h + R) + k * LN2_LO) - f);
}
const ATAN = [
	.3333333333333293,
	-.19999999999876483,
	.14285714272503466,
	-.11111110405462356,
	.09090887133436507,
	-.0769187620504483,
	.06661073137387531,
	-.058335701337905735,
	.049768779946159324,
	-.036531572744216916,
	.016285820115365782
];
/** 0 ve üstü için */
function atan(x) {
	let base = 0;
	if (x > 2.4375) {
		base = Math.PI / 2;
		x = -1 / x;
	} else if (x > 1.1875) {
		base = .982793723247329;
		x = (x - 1.5) / (1 + 1.5 * x);
	} else if (x > .6875) {
		base = Math.PI / 4;
		x = (x - 1) / (x + 1);
	} else if (x > .4375) {
		base = .4636476090008061;
		x = (2 * x - 1) / (2 + x);
	}
	const z = x * x;
	let s = 0;
	for (let i = ATAN.length - 1; i >= 0; i--) s = z * (ATAN[i] + s);
	return base - (x * s - x);
}
function atan2(y, x) {
	if (x === 0 && y === 0) return 0;
	const a = x === 0 ? Math.PI / 2 : atan(Math.abs(y / x));
	const b = x < 0 ? Math.PI - a : a;
	return y < 0 ? -b : b;
}
/** Math.hypot da tarayıcıya göre değişir */
const hypot = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);
// src/physics/vec.ts
const v3 = (x = 0, y = 0, z = 0) => ({
	x,
	y,
	z
});
const add = (a, b, s = 1) => v3(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
const sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const scale = (a, s) => v3(a.x * s, a.y * s, a.z * s);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const len = (a) => hypot(a.x, a.y, a.z);
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => v3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
const clamp = (x, lo, hi) => x < lo ? lo : x > hi ? hi : x;
const smooth = (a, b, x) => {
	const t = clamp((x - a) / (b - a), 0, 1);
	return t * t * (3 - 2 * t);
};
// src/physics/ball.ts
const makeBall = (p, v = v3(), w = v3()) => ({
	p,
	v,
	w,
	q: [
		0,
		0,
		0,
		1
	]
});
/** Sürüklenme katsayısı: yavaş topta sınır tabaka laminer kalır ve direnç artar. */
const dragCoef = (speed) => .2 + .22 / (1 + exp((speed - 11) / 1.8));
/** Magnus katsayısı: dönüş oranı S = r·ω / v ile artar. */
const liftCoef = (spin, speed) => spin < .001 || speed < .001 ? 0 : 1 / (2 + speed / (BALL_R * spin));
function airAccel(v, w) {
	const s = len(v);
	const a = scale(v, -AIR$1 * dragCoef(s) * s);
	a.y -= GRAVITY;
	const spin = len(w);
	const c = cross(w, v);
	const cl = len(c);
	if (cl > 1e-6) return add(a, c, AIR$1 * liftCoef(spin, s) * s * s / cl);
	return a;
}
/** Serbest uçuşta bir sabit adım (orta nokta yöntemi) */
function flyStep(b, dt = STEP) {
	const a1 = airAccel(b.v, b.w);
	const a = airAccel(add(b.v, a1, dt / 2), b.w);
	b.p = add(add(b.p, b.v, dt), a, dt * dt / 2);
	b.v = add(b.v, a, dt);
	b.w = scale(b.w, 1 - .14 * dt);
}
function spinStep(b, dt = STEP) {
	const [x, y, z, w] = b.q;
	const { x: a, y: c, z: d } = b.w;
	const h = dt / 2;
	const n = [
		x + h * (a * w + c * z - d * y),
		y + h * (c * w + d * x - a * z),
		z + h * (d * w + a * y - c * x),
		w + h * (-a * x - c * y - d * z)
	];
	const l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2] + n[3] * n[3]);
	b.q = [
		n[0] / l,
		n[1] / l,
		n[2] / l,
		n[3] / l
	];
}
/**
* Temas çözümü: n topa doğru birim normal, vb yüzey hızı, e sekme, mu sürtünme.
* İçi boş küre olduğu için teğetsel etkin kütle oranı 2/5'tir. Çarpma hızını döndürür.
*/
function bounce(b, n, vb, e, mu) {
	const arm = scale(n, -.1098);
	const rel = add(sub(b.v, vb), cross(b.w, arm));
	const vn = dot(rel, n);
	if (vn >= 0) return 0;
	const jn = -(1 + e) * vn;
	b.v = add(b.v, n, jn);
	const vt = add(rel, n, -vn);
	const s = len(vt);
	if (s > 1e-6) {
		const j = scale(vt, -Math.min(mu * jn, .4 * s) / s);
		b.v = add(b.v, j);
		b.w = add(b.w, cross(arm, j), 1.5 / (BALL_R * BALL_R));
	}
	return -vn;
}
/** Çim teması: sekme, sürtünme ve yuvarlanma direnci */
function ground(b, dt = STEP) {
	if (b.p.y > .1098) return 0;
	b.p.y = BALL_R;
	if (b.v.y >= 0) return 0;
	const slow = b.v.y > -.35;
	const hit = bounce(b, v3(0, 1, 0), v3(), slow ? 0 : .58, .45);
	if (slow) {
		b.v.y = 0;
		const s = hypot(b.v.x, b.v.z);
		const k = s > 0 ? Math.max(0, s - 1.5 * dt) / s : 0;
		b.v.x *= k;
		b.v.z *= k;
		b.w = scale(b.w, k);
	}
	return slow ? 0 : hit;
}
const JUMP_V = Math.sqrt(2 * GRAVITY * .36);
const JUMP_TIME = 2 * JUMP_V / GRAVITY;
const TAKEOFF = .1;
function jumpHeight(p, t) {
	if (!p.jump) return 0;
	const s = t - p.delay - TAKEOFF;
	return s <= 0 || s >= JUMP_TIME ? 0 : JUMP_V * s - GRAVITY * s * s / 2;
}
function wallCapsules(setup, t) {
	const out = [];
	for (const p of setup.wall) {
		const h = jumpHeight(p, t);
		const base = {
			v: v3(0, h > 0 ? JUMP_V - GRAVITY * (t - p.delay - TAKEOFF) : 0, 0),
			e: .32,
			mu: .4,
			tag: "wall"
		};
		out.push({
			...base,
			a: v3(p.x, h + .15, p.z),
			b: v3(p.x, h + .85, p.z),
			r: .15
		});
		out.push({
			...base,
			a: v3(p.x, h + .95, p.z),
			b: v3(p.x, h + 1.34, p.z),
			r: .22
		});
		out.push({
			...base,
			a: v3(p.x, h + 1.66, p.z),
			b: v3(p.x, h + 1.72, p.z),
			r: .115
		});
	}
	return out;
}
// src/physics/body.ts
/** Gövdenin eklemleri. Kaleci sahaya bakar: L onun solu, sahnede +x. */
const J = {
	hips: 0,
	neck: 1,
	head: 2,
	shL: 3,
	shR: 4,
	elL: 5,
	elR: 6,
	haL: 7,
	haR: 8,
	hipL: 9,
	hipR: 10,
	knL: 11,
	knR: 12,
	ftL: 13,
	ftR: 14
};
const joints = () => /* @__PURE__ */ new Float64Array(45);
/** Modelin kemik ölçüleri, m: ekrandaki iskeletle aynı */
const HIP$1 = v3(.118, .004, .057);
const NECK = v3(0, .611, .078);
const HEAD = v3(0, .77, .1);
const SHOULDER = v3(.225, .498, .085);
const UPPER_ARM = .27;
const FORE_ARM = .288;
const THIGH = .462;
const SHIN = .484;
/** Bilekten avuç ortasına */
const PALM = .09;
/** Ayakta duran ayak bileğinin yerden yüksekliği */
const ANKLE = .085;
/** Kütle (kg, toplam 80) ve eklemin yere değen yarıçapı (m) */
const MASS = [
	14,
	12,
	5,
	7,
	7,
	2.2,
	2.2,
	1.3,
	1.3,
	7,
	7,
	5,
	5,
	2.2,
	2.2
];
const RADIUS = [
	.12,
	.11,
	.11,
	.11,
	.11,
	.05,
	.05,
	.045,
	.045,
	.12,
	.12,
	.065,
	.065,
	.075,
	.075
];
const TOTAL = MASS.reduce((a, b) => a + b, 0);
/** Forma ve eldivenin çimdeki sürtünmesi */
const GRASS = .55;
const at = (x, i) => v3(x[i * 3], x[i * 3 + 1], x[i * 3 + 2]);
function put(x, i, p) {
	x[i * 3] = p.x;
	x[i * 3 + 1] = p.y;
	x[i * 3 + 2] = p.z;
}
function massCenter(x) {
	const c = v3();
	for (let i = 0; i < 15; i++) {
		const m = MASS[i] / TOTAL;
		c.x += x[i * 3] * m;
		c.y += x[i * 3 + 1] * m;
		c.z += x[i * 3 + 2] * m;
	}
	return c;
}
const unit = (a) => scale(a, 1 / Math.max(1e-9, len(a)));
/** lean: +x yanına yatış, pitch: öne eğilme, yaw: göğsün +x yanına dönüşü */
function frame(lean, pitch = 0, yaw = 0) {
	const u0 = v3(sin(lean), cos(lean), 0);
	const l0 = v3(cos(lean), -sin(lean), 0);
	const f1 = v3(l0.x * sin(yaw), l0.y * sin(yaw), cos(yaw));
	const l = cross(u0, f1);
	const c = cos(pitch);
	const s = sin(pitch);
	return {
		l,
		u: add(scale(u0, c), f1, s),
		f: add(scale(f1, c), u0, -s)
	};
}
/** Gövdenin o anki gerçek yönü */
function frameOf(x) {
	return along(x, add(sub(at(x, J.shL), at(x, J.shR)), sub(at(x, J.hipL), at(x, J.hipR))));
}
/** Omurga doğrultusu ve verilen yan eksenden gövde yönü. Boyun kalçanın biraz önünde durduğu için o açı geri alınır. */
function along(x, side) {
	const d = unit(sub(at(x, J.neck), at(x, J.hips)));
	const l = unit(add(side, d, -dot(side, d)));
	const n = hypot(NECK.y, NECK.z);
	const u = add(scale(d, NECK.y / n), cross(l, d), -NECK.z / n);
	return {
		l,
		u,
		f: cross(l, u)
	};
}
/** Çerçeveye göre verilen noktanın dünyadaki yeri */
const local = (o, k, l, u, f) => add(add(add(o, k.l, l), k.u, u), k.f, f);
function bend(x, a, target, l1, l2, pole, mid, tip) {
	let d = sub(target, a);
	const n = clamp(len(d), Math.abs(l1 - l2) + .12, (l1 + l2) * .997);
	d = unit(d);
	const k = (l1 * l1 - l2 * l2 + n * n) / (2 * n);
	const h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
	let p = add(pole, d, -dot(pole, d));
	p = len(p) < 1e-4 ? v3(0, 0, 1) : unit(p);
	put(x, mid, add(add(a, d, k), p, h));
	put(x, tip, add(a, d, n));
}
/** Duruşu eklem yerlerine çevirir. */
function shape(p, out = joints()) {
	const { hips, frame: b } = p;
	const c = p.chest ?? b;
	put(out, J.hips, hips);
	put(out, J.neck, local(hips, c, 0, NECK.y, NECK.z));
	put(out, J.head, local(hips, c, 0, HEAD.y, HEAD.z));
	for (const s of [1, -1]) {
		const left = s > 0;
		const sh = local(hips, c, s * SHOULDER.x, SHOULDER.y, SHOULDER.z);
		const hp = local(hips, b, s * HIP$1.x, HIP$1.y, HIP$1.z);
		put(out, left ? J.shL : J.shR, sh);
		put(out, left ? J.hipL : J.hipR, hp);
		const loose = add(add(scale(c.l, s * .9), c.u, -.7), c.f, -.25);
		const e = p.elbow ? mix(loose, p.elbow, p.bent ?? 1) : loose;
		const k = add(p.knee ?? b.f, b.l, s * .25);
		bend(out, sh, left ? p.handL : p.handR, UPPER_ARM, FORE_ARM, e, left ? J.elL : J.elR, left ? J.haL : J.haR);
		bend(out, hp, left ? p.footL : p.footR, THIGH, SHIN, k, left ? J.knL : J.knR, left ? J.ftL : J.ftR);
	}
	return out;
}
const REST$1 = shape({
	hips: v3(),
	frame: frame(0),
	handL: v3(.4, 0, 0),
	handR: v3(-.4, 0, 0),
	footL: v3(.118, -.94, .057),
	footR: v3(-.118, -.94, .057)
});
const link = (i, j, k = 1) => [
	i,
	j,
	len(sub(at(REST$1, i), at(REST$1, j))),
	k
];
/** Kemikler; gövdenin çaprazları omurga esnesin diye yumuşaktır */
const BONES = [
	link(J.hips, J.neck),
	link(J.hips, J.hipL),
	link(J.hips, J.hipR),
	link(J.hipL, J.hipR),
	link(J.neck, J.shL),
	link(J.neck, J.shR),
	link(J.shL, J.shR),
	link(J.neck, J.head),
	link(J.hips, J.shL, .4),
	link(J.hips, J.shR, .4),
	link(J.neck, J.hipL, .4),
	link(J.neck, J.hipR, .4),
	link(J.head, J.shL, .3),
	link(J.head, J.shR, .3),
	[
		J.shL,
		J.elL,
		UPPER_ARM,
		1
	],
	[
		J.shR,
		J.elR,
		UPPER_ARM,
		1
	],
	[
		J.elL,
		J.haL,
		FORE_ARM,
		1
	],
	[
		J.elR,
		J.haR,
		FORE_ARM,
		1
	],
	[
		J.hipL,
		J.knL,
		THIGH,
		1
	],
	[
		J.hipR,
		J.knR,
		THIGH,
		1
	],
	[
		J.knL,
		J.ftL,
		SHIN,
		1
	],
	[
		J.knR,
		J.ftR,
		SHIN,
		1
	]
];
/** Eklemlerin birbirine bundan fazla yaklaşamadığı yerler: diz ve dirsek katlanma sınırı, bacaklar ve gövde */
const APART = [
	[
		J.shL,
		J.haL,
		.2
	],
	[
		J.shR,
		J.haR,
		.2
	],
	[
		J.hipL,
		J.ftL,
		.34
	],
	[
		J.hipR,
		J.ftR,
		.34
	],
	[
		J.ftL,
		J.ftR,
		.15
	],
	[
		J.knL,
		J.knR,
		.15
	],
	[
		J.haL,
		J.haR,
		.13
	],
	[
		J.neck,
		J.knL,
		.36
	],
	[
		J.neck,
		J.knR,
		.36
	],
	[
		J.head,
		J.haL,
		.16
	],
	[
		J.head,
		J.haR,
		.16
	]
];
/** Ağırlığı olan eklemler, boyu değişmeyen kemikler ve gücü sınırlı kaslar */
var Ragdoll = class {
	x = joints();
	v = joints();
	p = joints();
	a = joints();
	/** Bu adımda gövdenin (kalça, omuz, boyun) yere çarpma hızı */
	impact = 0;
	/** Hareketi doğrudan izletir: ayak yerdeyken ve itişte */
	track(goal, dt) {
		for (const [sh, el, ha] of [[
			J.shL,
			J.elL,
			J.haL
		], [
			J.shR,
			J.elR,
			J.haR
		]]) {
			const a = at(goal, sh);
			const d = unit(sub(at(goal, ha), a));
			const want = sub(at(goal, el), a);
			const k = dot(want, d);
			const h = add(want, d, -k);
			const old = sub(at(this.x, el), at(this.x, sh));
			const was = add(old, d, -dot(old, d));
			if (len(h) < 1e-4 || len(was) < 1e-4) continue;
			const n = unit(mix(unit(was), unit(h), Math.min(1, 12 * dt)));
			const m = unit(add(n, d, -dot(n, d)));
			put(goal, el, add(add(a, d, k), m, len(h)));
		}
		for (let i = 0; i < goal.length; i++) {
			this.v[i] = (goal[i] - this.x[i]) / dt;
			this.x[i] = goal[i];
		}
	}
	/** Ağırlık merkezine verilen hızı kazandırır. */
	launch(v) {
		const c = massCenter(this.v);
		for (let i = 0; i < 15; i++) {
			this.v[i * 3] += v.x - c.x;
			this.v[i * 3 + 1] += v.y - c.y;
			this.v[i * 3 + 2] += v.z - c.z;
		}
	}
	/** i ile j arasındaki kemiğe s oranında itme verir, N·s */
	push(i, j, s, impulse) {
		for (const [k, w] of [[i, 1 - s], [j, s]]) {
			if (w <= 0) continue;
			const m = Math.min(1, 9 / Math.max(1e-9, len(impulse) * w / MASS[k])) * (w / MASS[k]);
			this.v[k * 3] += impulse.x * m;
			this.v[k * 3 + 1] += impulse.y * m;
			this.v[k * 3 + 2] += impulse.z * m;
		}
	}
	step(dt, d) {
		const { x, v, p, a } = this;
		const kp = 1100 * d.tone;
		const kd = 52 * Math.sqrt(d.tone);
		const limit = 40 + 260 * d.tone;
		const shift = d.planted ? v3() : sub(massCenter(x), massCenter(d.goal));
		const drift = d.planted ? v3() : massCenter(v);
		const s = [
			shift.x,
			shift.y,
			shift.z
		];
		const w = [
			drift.x,
			drift.y,
			drift.z
		];
		const sum = [
			0,
			0,
			0
		];
		for (let i = 0; i < 15; i++) {
			let n = 0;
			for (let k = 0; k < 3; k++) {
				const o = i * 3 + k;
				a[o] = kp * (d.goal[o] + s[k] - x[o]) - kd * (v[o] - w[k]);
				n += a[o] * a[o];
			}
			n = Math.sqrt(n);
			const c = n > limit ? limit / n : 1;
			for (let k = 0; k < 3; k++) sum[k] += (a[i * 3 + k] *= c) * MASS[i] / TOTAL;
		}
		for (let o = 0; o < x.length; o++) {
			if (!d.planted) a[o] -= sum[o % 3];
			if (o % 3 === 1 && !d.planted) a[o] -= GRAVITY;
			v[o] += a[o] * dt;
			p[o] = x[o] + v[o] * dt;
		}
		for (let n = 0; n < 5; n++) {
			for (const [i, j, l, k] of BONES) this.pull(i, j, l, k, false);
			for (const [i, j, l] of APART) this.pull(i, j, l, .6, true);
			this.ground();
		}
		this.impact = 0;
		for (const i of [
			J.hips,
			J.neck,
			J.shL,
			J.shR,
			J.hipL,
			J.hipR
		]) if (p[i * 3 + 1] <= RADIUS[i] + 1e-6) this.impact = Math.max(this.impact, -v[i * 3 + 1]);
		for (let o = 0; o < x.length; o++) {
			v[o] = (p[o] - x[o]) / dt;
			x[o] = p[o];
		}
	}
	pull(i, j, l, k, atLeast) {
		const { p } = this;
		const a = i * 3;
		const b = j * 3;
		const dx = p[b] - p[a];
		const dy = p[b + 1] - p[a + 1];
		const dz = p[b + 2] - p[a + 2];
		const n = Math.sqrt(dx * dx + dy * dy + dz * dz);
		if (n < 1e-6 || atLeast && n >= l) return;
		const wa = 1 / MASS[i];
		const wb = 1 / MASS[j];
		const c = k * (n - l) / (n * (wa + wb));
		p[a] += dx * c * wa;
		p[a + 1] += dy * c * wa;
		p[a + 2] += dz * c * wa;
		p[b] -= dx * c * wb;
		p[b + 1] -= dy * c * wb;
		p[b + 2] -= dz * c * wb;
	}
	/** Çim ve direkler */
	ground() {
		const { p, x } = this;
		for (let i = 0; i < 15; i++) {
			const o = i * 3;
			const r = RADIUS[i];
			const deep = r - p[o + 1];
			if (deep > 0) {
				p[o + 1] = r;
				const tx = p[o] - x[o];
				const tz = p[o + 2] - x[o + 2];
				const n = hypot(tx, tz);
				const k = n > 0 ? Math.min(1, GRASS * deep / n) : 0;
				p[o] -= tx * k;
				p[o + 2] -= tz * k;
			}
			if (p[o + 1] > 2.5) continue;
			const side = p[o] > 0 ? 1 : -1;
			const dx = p[o] - side * POST_X;
			const dz = p[o + 2] + POST_R;
			const n = hypot(dx, dz);
			if (n < .06 + r && n > 1e-6) {
				p[o] = side * POST_X + dx / n * (POST_R + r);
				p[o + 2] = -.06 + dz / n * (POST_R + r);
			}
		}
	}
};
const palmOf = (x, side) => {
	const w = at(x, J[`ha${side}`]);
	return add(w, unit(sub(w, at(x, J[`el${side}`]))), PALM);
};
const LIMBS = [
	[
		J.hips,
		J.neck,
		.17,
		40
	],
	[
		J.shL,
		J.shR,
		.12,
		30
	],
	[
		J.head,
		J.head,
		.12,
		6
	],
	[
		J.shL,
		J.elL,
		.06,
		5
	],
	[
		J.shR,
		J.elR,
		.06,
		5
	],
	[
		J.elL,
		J.haL,
		.05,
		3
	],
	[
		J.elR,
		J.haR,
		.05,
		3
	],
	[
		J.hipL,
		J.knL,
		.09,
		12
	],
	[
		J.hipR,
		J.knR,
		.09,
		12
	],
	[
		J.knL,
		J.ftL,
		.065,
		7
	],
	[
		J.knR,
		J.ftR,
		.065,
		7
	]
];
/** firm: bileklerin sertliği 0..1 */
function partsOf(b, firm) {
	const out = [];
	for (const s of ["L", "R"]) {
		const i = J[`ha${s}`];
		const p = palmOf(b.x, s);
		out.push({
			i,
			j: i,
			a: p,
			b: p,
			va: at(b.v, i),
			vb: at(b.v, i),
			r: .115,
			mass: 1.1 + 2.4 * firm,
			e: .25,
			mu: .6,
			hand: true
		});
	}
	for (const [i, j, r, mass] of LIMBS) out.push({
		i,
		j,
		a: at(b.x, i),
		b: at(b.x, j),
		va: at(b.v, i),
		vb: at(b.v, j),
		r,
		mass,
		e: .32,
		mu: .4,
		hand: false
	});
	return out;
}
// src/physics/rng.ts
/** mulberry32: tohumdan tekrarlanabilir rastgele sayı */
function makeRng(seed) {
	let a = seed >>> 0;
	return () => {
		a = a + 0x6d2b79f5 >>> 0;
		let t = a;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
const range = (r, lo, hi) => lo + (hi - lo) * r();
/** Yaklaşık normal dağılım, standart sapma ~1 */
const gauss = (r) => (r() + r() + r() + r() - 2) * 1.73;
// src/physics/keeper.ts
/** Kalecinin topu karşıladığı düzlem: gövdesinin bu kadar önü */
const FRONT = .22;
/** Ayaktayken kollarını uzattığı düzlem */
const AHEAD = .62;
const HIP = .77;
const HOLD = .11;
/** Hazır duruş. sway: yana kayma, step: yerden kalkan ayak (+ sol), hop: 0..1 sıçrayış, low: çömelme, clap: 0..1 eller önde birleşik */
function stance(home, o = {}) {
	const { sway = 0, step = 0, hop = 0, low = 0, clap = 0, wide = 0 } = o;
	const x = home.x + sway;
	const y = HIP + hop * .09 - low;
	const hips = v3(x, y, home.z);
	const pitch = .4 + low * 1.6 - .12 * wide;
	const lift = hop * .07;
	const hand = (s) => {
		const rest = v3(x + s * (.42 + .26 * wide), y + .2 + .16 * wide + hop * .05, home.z + .44 - .14 * wide);
		return mix(rest, v3(x + s * .075, y + .36, home.z + .46), clap);
	};
	const gap = .33 + .04 * hop;
	return {
		hips,
		frame: frame(0, pitch * .55),
		chest: frame(-sway * .25, pitch),
		handL: hand(1),
		handR: hand(-1),
		footL: v3(x + gap, ANKLE + lift + Math.max(0, step), home.z + .02),
		footR: v3(x - gap, ANKLE + lift + Math.max(0, -step), home.z + .02)
	};
}
/** Vuruş anındaki küçük sıçrayış ve ardından ayakların yere oturması */
const settle = (home, t) => stance(home, {
	hop: sin(Math.PI * clamp(t / .2, 0, 1)),
	low: .09 * smooth(.14, .26, t),
	wide: .35 * smooth(0, .2, t)
});
/** Başlangıç ve bitiş hızı verilen yumuşak geçiş (Hermite) */
function ease(a, b, v, T, t) {
	const u = clamp(t / T, 0, 1);
	const u2 = u * u;
	const u3 = u2 * u;
	return a * (2 * u3 - 3 * u2 + 1) + b * (3 * u2 - 2 * u3) + v * T * (u3 - u2);
}
/** Uzanmış ellerin kalçaya uzaklığı */
const REACH = 1.13;
/** Havada kalabildiği en uzun süre ve itişin sınırları, s */
const AIR = .42;
const PUSH_MIN = .13;
const PUSH_MAX = .27;
/** Yerde kaldığı ve doğrulmasının sürdüğü zaman, s */
const REST = .42;
const RISE = .95;
/**
* Kaleci: kararı aklı verir, hareketi gövdesi yapar. Ayakları yerdeyken adım atar ve itilir;
* yerden kesildiği an yolunu yalnızca bacaklarının verdiği hız ve yer çekimi belirler.
* Topa, çime ve direğe çarpmaları gerçek kütlelerle çözülür.
*/
var Keeper = class {
	body = new Ragdoll();
	react;
	/** Topu tuttuğu an */
	caught = 1e400;
	/** Atışın sonucu: +1 kurtardı, -1 gol yedi */
	mood = 0;
	/** Gövdesinin yere değdiği an */
	landed = 1e400;
	plan = null;
	touched = 1e400;
	snap = null;
	home;
	skill;
	goal = joints();
	/** Bir hareketten ötekine geçerken aradaki fark; hızla erir, gövde sıçramaz */
	gap = joints();
	phase = 0;
	since = 0;
	constructor(setup, r) {
		this.home = setup.keeper;
		this.skill = setup.skill;
		this.react = range(r, 0, .12) + .18 * (1 - setup.skill);
		shape(settle(this.home, 0), this.body.x);
	}
	/** Bileklerin topa direnci: usta kaleci serttir, tek elle uzanan zayıf kalır. */
	get firm() {
		return this.plan?.mode === "stand" ? 1 : clamp((this.plan?.solo ? .2 : .5) + .35 * this.skill, 0, 1);
	}
	get diving() {
		return this.plan?.mode === "leap";
	}
	/** Tepki anında topun gideceği yeri okuyup ne yapacağına karar verir. Falsoya biraz kanar. */
	decide(t, read, r) {
		const { home, skill } = this;
		const errX = gauss(r) * lerp(.28, .23, skill);
		const errY = gauss(r) * lerp(.18, .13, skill);
		const fooled = range(r, 0, .32);
		const react = Math.max(t, this.react);
		const idle = {
			mode: "watch",
			target: v3(),
			real: v3(),
			arrive: 1e400,
			side: 0,
			from: home.x,
			go: react,
			off: 1e400,
			hips: v3(home.x, HIP, home.z),
			v: v3(),
			lean0: 0,
			lean: 0,
			solo: 0
		};
		this.plan = idle;
		const c = read(home.z + FRONT);
		if (!c) return;
		const x = lerp(c.x, c.straightX, fooled * clamp(1.55 - (c.t - react), .25, 1)) + errX;
		const y = clamp(c.y + errY, .13, 2.7);
		if (Math.abs(x) > 4.6 || c.y > 3.2) return;
		const T = Math.max(.16, c.t - react);
		const arrive = react + T;
		const target = v3(x, y, home.z + FRONT);
		const far = x - home.x;
		const spare = Math.max(0, T - PUSH_MAX - AIR * .75);
		const walk = Math.sign(far) * Math.min(Math.max(0, Math.abs(far) - .25), 2.3 * Math.max(0, T - .2));
		if (Math.abs(far - walk) < .5 && y < 2.02 && (y > .5 || Math.abs(far - walk) < .3)) {
			const e = read(home.z + AHEAD) ?? c;
			this.plan = {
				...idle,
				mode: "stand",
				target: v3(x + e.x - c.x, clamp(y + e.y - c.y, .13, 2.1), home.z + AHEAD - .06),
				real: v3(e.x, clamp(e.y, .13, 2.1), home.z + AHEAD - .06),
				arrive: Math.max(react + .1, e.t),
				side: 0,
				from: home.x + walk * 1.02,
				go: react + Math.max(.12, Math.min(T - .06, Math.abs(walk) / 2.3 + .1))
			};
			return;
		}
		const side = Math.abs(far) < .3 ? 0 : far < 0 ? -1 : 1;
		const from = home.x + side * Math.min(Math.max(0, Math.abs(far) - 1.3), 2.1 * Math.max(0, spare - .03), .9);
		const go = react + spare;
		const left = arrive - go;
		const push = clamp(left * .48, PUSH_MIN, PUSH_MAX);
		const air = Math.max(.05, left - push);
		const off = go + push;
		const need = Math.abs(x - from);
		const lean = side * Math.min(atan2(need, Math.max(.12, y - .55)), 1.5, .35 + 4.6 * air + .5 * push);
		const lean0 = side * Math.min(.5, Math.abs(lean) * .5);
		const hips0 = v3(from + side * Math.min(.62, need * .36, push * lerp(2.1, 2.9, skill)), lerp(.62, .86, clamp((y - .4) / 1.3, 0, 1)), home.z + .04);
		const reach = REACH + .09 * smooth(1.9, 2.5, need);
		const end = v3(x - sin(lean) * reach, Math.max(.27, y - cos(lean) * reach), home.z + .06);
		if (side === 0) end.x = lerp(from, x, .8);
		const solo = need > 2.15 ? y > 1.25 ? -side : side : 0;
		const plan = {
			mode: "leap",
			target,
			real: target,
			arrive,
			side,
			from,
			go,
			off,
			hips: hips0,
			v: v3(),
			lean0,
			lean,
			solo
		};
		this.plan = plan;
		const a = massCenter(shape(this.push(plan, 1)));
		const b = massCenter(shape(this.flight(plan, end, 1)));
		const power = lerp(3.6, 6.4, skill);
		const vx = (b.x - a.x) / air;
		const speed = Math.min(Math.abs(vx), power, 1.1 + push * lerp(15, 25, skill));
		plan.v = v3(Math.sign(vx) * speed, clamp((b.y - a.y) / air + GRAVITY * air / 2, -1.6, 2.7), (b.z - a.z) / air);
	}
	/** Yan adım: ayaklar sırayla kalkar */
	shuffle(p, t) {
		const T = Math.max(.05, p.go - this.react);
		const k = clamp((t - this.react) / T, 0, 1);
		const d = p.from - this.home.x;
		const steps = Math.max(1, Math.round(Math.abs(d) / .45));
		const s = stance({
			x: this.home.x + d * smooth(0, 1, k),
			z: this.home.z
		}, {
			low: .09,
			wide: .35
		});
		if (Math.abs(d) < .05) return s;
		const foot = (lead) => {
			const u = clamp(k * steps - Math.min(steps - 1, Math.floor(k * steps)), 0, 1);
			const base = Math.min(steps - 1, Math.floor(k * steps));
			const w = lead ? smooth(0, .55, u) : smooth(.45, 1, u);
			const g = (lead ? Math.sign(d) : -Math.sign(d)) * .34;
			return v3(this.home.x + g + d * (base + w) / steps, ANKLE + .08 * sin(Math.PI * w), this.home.z + .02);
		};
		const leftLeads = d > 0;
		s.footL = foot(leftLeads);
		s.footR = foot(!leftLeads);
		s.chest = frame(Math.sign(d) * .1, .42);
		return s;
	}
	/** Kolların topa atılışı 0..1: itişin başında başlar, uçuşun ortasında biter */
	thrown(p, t) {
		return smooth(lerp(p.go, p.off, .1), Math.max(lerp(p.off, p.arrive, .55), p.go + .3), t);
	}
	/** Eller omzun içinden kestirmeden değil, gövdenin önünden dolaşarak topa gider; önce aşağıdan hız alır. */
	throwHand(p, hips, c, h, t) {
		const lean = p.lean;
		const o = p.solo && h !== p.solo ? v3(-p.side * .32, -.12, .05) : p.solo ? v3() : v3(h * HOLD * cos(lean), -h * HOLD * sin(lean), 0);
		const sh = local(hips, c, h * .225, .498, .085);
		const to = sub(add(p.target, o), sh);
		const u = this.thrown(p, t);
		const n = clamp(len(to), .3, .556);
		const a = local(v3(), c, h * .26, -.3 - .12 * sin(Math.PI * Math.min(1, u * 3)), .3);
		const m = local(v3(), c, h * .1, .1, .5);
		const d = add(add(scale(a, (1 - u) * (1 - u)), m, 2 * u * (1 - u)), to, u * u * .5 / Math.max(.01, len(to)));
		return add(sh, d, lerp(len(a), n, u) / Math.max(.01, len(d)));
	}
	/** İtiş, k 0..1: dış ayak açılıp basar, kalça üstünden geçer, bacak gövdeyi topa fırlatır */
	push(p, k) {
		const T = Math.max(.05, p.off - p.go);
		const s = p.side;
		const t = k * T;
		const hips = v3(ease(p.from, p.hips.x, p.v.x, T, t), ease(.68, p.hips.y, p.v.y, T, t) - .05 * sin(Math.PI * k), lerp(this.home.z, p.hips.z, k));
		const lean = p.lean0 * smooth(0, 1, k);
		const chest = frame(lean * 1.25, .42 - .25 * k, s * .12 * k);
		const hand = (h) => this.throwHand(p, hips, chest, h, p.go + t);
		const foot = (h) => {
			const f = v3(p.from + h * .34, ANKLE, this.home.z + .02);
			if (s === 0) return v3(f.x, ANKLE + .05 * smooth(.85, 1, k), f.z);
			if (h === s) {
				const o = smooth(0, .45, k);
				return v3(f.x + s * .16 * o, ANKLE + .07 * sin(Math.PI * o), f.z + .05 * o);
			}
			const o = smooth(.5, 1, k);
			return v3(f.x + s * .3 * o, ANKLE + .14 * o, f.z - .06 * o);
		};
		return {
			hips,
			frame: frame(lean, .2, 0),
			chest,
			handL: hand(1),
			handR: hand(-1),
			footL: foot(1),
			footR: foot(-1),
			elbow: add(chest.u, chest.f, -.6),
			bent: this.thrown(p, p.go + t)
		};
	}
	/** Havadaki duruş, k 0 kalkış 1 varış: gövde yay gibi açılır, itiş bacağı uzar, öteki diz karna çekilir */
	flight(p, hips, k) {
		const s = p.side;
		const lean = lerp(p.lean0, p.lean, smooth(0, 1, k));
		const f = frame(lean, .05, s * .18);
		const chest = frame(lean + s * .12 * smooth(.2, 1, k), .04, s * .3 * k);
		const hand = (h) => this.throwHand(p, hips, chest, h, lerp(p.off, p.arrive, k));
		const foot = (h) => {
			if (s === 0) return local(hips, f, h * .2, -.86, -.12);
			return h === s ? local(hips, f, h * .16, lerp(-.86, -.6, smooth(.1, .8, k)), .16) : local(hips, f, h * (.2 + .14 * k), -.9, -.12 * k);
		};
		return {
			hips,
			frame: f,
			chest,
			handL: hand(1),
			handR: hand(-1),
			footL: foot(1),
			footR: foot(-1),
			elbow: add(chest.u, chest.f, -.6),
			bent: this.thrown(p, lerp(p.off, p.arrive, k))
		};
	}
	/** Topu göğsüne bastırır. */
	hug(p) {
		const c = p.chest ?? p.frame;
		return {
			...p,
			handL: local(p.hips, c, .12, .34, .36),
			handR: local(p.hips, c, -.12, .34, .36),
			elbow: void 0
		};
	}
	/** Yerde: gövde o anki yönünde kalır, kollar başı korur, dizler toplanır. */
	sprawl() {
		const { x } = this.body;
		const hips = at(x, J.hips);
		const f = frameOf(x);
		const pose = {
			hips,
			frame: f,
			handL: local(hips, f, .2, .86, .34),
			handR: local(hips, f, -.2, .86, .34),
			footL: local(hips, f, .16, -.74, -.16),
			footR: local(hips, f, -.16, -.62, -.02)
		};
		return this.caught < 1e400 ? this.hug(pose) : pose;
	}
	/** Doğrulma, k 0..1: önce dizlerinin üstüne, sonra ayağa. Gol yediyse dizlerinin üstünde kalır. */
	rise(k) {
		this.snap ??= this.body.x.slice();
		const from = this.snap;
		const h = at(from, J.hips);
		const s = Math.sign(h.x - at(from, J.head).x) || 1;
		const x = clamp(h.x, -4.6, 4.6);
		const z = Math.max(.25, h.z);
		const sad = this.mood < 0;
		const knee = frame(-s * (sad ? .05 : .22), sad ? .62 : .5);
		const kneel = {
			hips: v3(x, sad ? .5 : .56, z),
			frame: frame(0, .12),
			chest: knee,
			handL: sad ? v3(x + .2, .52, z + .32) : s < 0 ? v3(x + .5, .1, z + .36) : v3(x + .26, .56, z + .36),
			handR: sad ? v3(x - .2, .52, z + .32) : s > 0 ? v3(x - .5, .1, z + .36) : v3(x - .26, .56, z + .36),
			footL: v3(x + .18, .1, z - .36),
			footR: sad || s > 0 ? v3(x - .18, .1, z - .36) : v3(x - .24, ANKLE, z + .3),
			knee: v3(0, -.35, 1)
		};
		if (!sad && s > 0) kneel.footL = v3(x + .24, ANKLE, z + .3);
		const a = shape(this.caught < 1e400 ? this.hug(kneel) : kneel);
		const stand = stance({
			x,
			z
		}, { low: -.1 });
		if (this.mood > 0) {
			stand.handL = v3(x + .34, 1.52, z + .3);
			stand.handR = v3(x - .34, 1.52, z + .3);
		}
		const b = shape(this.caught < 1e400 ? this.hug(stand) : stand);
		const u = smooth(0, .5, k);
		const w = sad ? 0 : smooth(.45, 1, k);
		for (let i = 0; i < a.length; i++) this.goal[i] = lerp(lerp(from[i], a[i], u), b[i], w);
		return this.goal;
	}
	standing(p, t) {
		const { react } = this;
		const pose = this.shuffle(p, t);
		const target = mix(p.target, p.real, lerp(.45, .8, this.skill) * smooth(react, p.arrive - .08, t));
		const y = target.y;
		const k = smooth(react + .04, Math.max(react + .2, p.arrive - .04), t);
		const hips = v3(pose.hips.x, lerp(pose.hips.y, y < .75 ? lerp(.5, .74, clamp((y - .15) / .6, 0, 1)) : lerp(.76, .93, clamp((y - .8) / .8, 0, 1)), k), pose.hips.z);
		const pitch = lerp(.42, y < .75 ? .85 : lerp(.32, .02, clamp((y - .8) / .9, 0, 1)), k);
		const after = smooth(.25, .7, t - Math.min(p.arrive, this.touched) - .1);
		const reach = k * (1 - after);
		const hand = (h) => mix(h > 0 ? pose.handL : pose.handR, add(target, v3(h * HOLD, 0, -.06)), reach);
		const chest = frame(clamp((target.x - hips.x) * .5, -.4, .4) * reach, pitch);
		const out = {
			...pose,
			hips,
			frame: frame(0, pitch * .5),
			chest,
			handL: hand(1),
			handR: hand(-1),
			elbow: scale(chest.u, -1),
			bent: reach
		};
		if (this.caught < 1e400) {
			const up = smooth(.35, .95, t - this.caught);
			const c = lerp(pitch, .12, up);
			return this.hug({
				...out,
				hips: v3(hips.x, lerp(hips.y, .9, up), hips.z),
				frame: frame(0, c * .5),
				chest: frame(0, c)
			});
		}
		if (this.mood < 0 && after > 0) {
			out.hips.y = lerp(hips.y, .93, after);
			out.chest = frame(0, .3);
			out.handL = mix(out.handL, v3(hips.x + .24, .98, hips.z + .16), after);
			out.handR = mix(out.handR, v3(hips.x - .24, .98, hips.z + .16), after);
		} else if (this.mood > 0 && after > 0) {
			out.handL = mix(out.handL, v3(hips.x + .36, 1.5, hips.z + .32), after);
			out.handR = mix(out.handR, v3(hips.x - .36, 1.5, hips.z + .32), after);
		}
		return out;
	}
	/** Ayakları yerdeyken izlenen hareket; phase değişince önceki duruştan yumuşakça geçer. */
	track(phase, pose, t, dt) {
		const { body, goal, gap } = this;
		shape(pose, goal);
		if (phase !== this.phase) {
			this.phase = phase;
			this.since = t;
			for (let i = 0; i < goal.length; i++) gap[i] = body.x[i] + body.v[i] * dt - goal[i];
		}
		const k = phase ? 1 - smooth(0, .12, t - this.since) : 0;
		if (k > 0) for (let i = 0; i < goal.length; i++) goal[i] += gap[i] * k;
		body.track(goal, dt);
	}
	/** Gövdeyi dt kadar ilerletir; t adımın sonundaki an. */
	step(t, dt) {
		const { body, plan: p, goal } = this;
		if (!p || t < this.react) return this.track(0, settle(this.home, t), t, dt);
		if (p.mode === "watch") return body.step(dt, {
			goal: shape(stance(this.home, {
				low: .09 * (1 - smooth(.6, 1.1, t)),
				wide: .35 * (1 - smooth(.6, 1.1, t))
			}), goal),
			tone: .6,
			planted: true
		});
		if (p.mode === "stand") return body.step(dt, {
			goal: shape(this.standing(p, t), goal),
			tone: 1,
			planted: true
		});
		if (t < p.go) return this.track(1, this.shuffle(p, t), t, dt);
		if (t < p.off) return this.track(2, this.push(p, (t - p.go) / (p.off - p.go)), t, dt);
		if (t - dt < p.off) body.launch(p.v);
		if (this.landed === 1e400) {
			const k = (t - p.off) / Math.max(.05, p.arrive - p.off);
			const pose = this.flight(p, at(body.x, J.hips), Math.min(1.15, k));
			const tone = t < Math.min(p.arrive + .03, this.touched) ? 1 : .55;
			body.step(dt, {
				goal: shape(this.caught < 1e400 ? this.hug(pose) : pose, goal),
				tone,
				planted: false
			});
			if (body.impact > 0 || p.side === 0 && k > .6 && at(body.x, J.ftL).y < .095) this.landed = t;
			return;
		}
		const down = t - this.landed;
		if (p.side === 0) return body.step(dt, {
			goal: this.rise(.45 + .55 * clamp(down / .6, 0, 1)),
			tone: .5,
			planted: true
		});
		const wait = this.mood < 0 ? REST * 1.5 : REST;
		if (down < wait) return body.step(dt, {
			goal: shape(this.sprawl(), goal),
			tone: lerp(.4, .12, smooth(0, .3, down)),
			planted: false
		});
		body.step(dt, {
			goal: this.rise(clamp((down - wait) / RISE, 0, 1)),
			tone: .4 * smooth(0, .25, down - wait) + .05,
			planted: true
		});
	}
	hit(t) {
		this.touched = Math.min(this.touched, t);
	}
	/** Tutulan topun yeri */
	get holding() {
		const c = mix(palmOf(this.body.x, "L"), palmOf(this.body.x, "R"), .5);
		return add(c, frameOf(this.body.x).f, .03);
	}
};
const MAX_SAG = 3.4;
/** Bunun altına giden vuruş yerden gider ve sıçrayan barajın altından geçebilir. */
const LOW_Y = .3;
/** Havanın topu yavaşlatması, 1/s */
const DRAG = .3;
/** Barajın üstünden geçen topun bırakacağı boşluk dahil yükseklik */
const CLEAR = 2.4098;
/** Rüzgârın topu varışta kaydırdığı uzaklık: her 1 m/s için m */
const DRIFT = .075;
/** Topun durduğu yerden kale merkezine yatay birim yön */
function goalDir(ball) {
	const l = hypot(ball.x, ball.z);
	return v3(-ball.x / l, 0, -ball.z / l);
}
/**
* Topun ilk çarpmaya kadar izlediği yol. Kuvvetlerden değil doğrudan çizgiden üretilir:
* top hep hedeflenen yere varır ve her sertlikte çizilen kavisi izler.
*/
var Path = class {
	spot;
	strike;
	/** Kale düzlemine varış süresi, s */
	time;
	/** Ayaktan çıkış hızı, m/s */
	speed;
	low;
	/** Çıkış yönü, kale merkezine göre radyan; + sağ */
	yaw;
	/** Açısal hız, rad/s */
	spin;
	dx;
	dz;
	/** Yolun sağına bakan yatay birim yön */
	nx;
	nz;
	arc;
	drift;
	constructor(spot, s, wind = 0) {
		this.spot = spot;
		this.strike = {
			x: clamp(s.x, -9, 9),
			y: clamp(s.y, BALL_R, 6),
			sag: clamp(s.sag, -3.4, MAX_SAG),
			skew: clamp(s.skew, -.7, .7),
			power: clamp(s.power, 0, 1)
		};
		const { x, y, sag, power } = this.strike;
		this.low = y < LOW_Y;
		this.dx = x - spot.x;
		this.dz = -spot.z;
		const d = hypot(this.dx, this.dz);
		this.nx = -this.dz / d;
		this.nz = this.dx / d;
		this.time = -log(1 - DRAG * d / lerp(24, 38, power)) / DRAG;
		const natural = GRAVITY * this.time * this.time / 8;
		const u = this.when(WALL_DIST / d) / this.time;
		const over = (CLEAR - lerp(BALL_R, y, WALL_DIST / d)) / (4 * u * (1 - u));
		this.arc = this.low ? 0 : lerp(natural, Math.max(natural, over), smooth(.9, 1.4, y));
		this.drift = wind * DRIFT;
		const v = this.velocity(0);
		this.speed = hypot(v.x, v.y, v.z);
		const g = goalDir(spot);
		this.yaw = atan2(g.x * v.z - g.z * v.x, g.x * v.x + g.z * v.z);
		const roll = cross(v3(0, 1, 0), v3(this.dx / d, 0, this.dz / d));
		const top = this.low ? this.speed / BALL_R : lerp(8, 40, power);
		this.spin = v3(roll.x * top, 24 * sag, roll.z * top);
	}
	/** Yolun k oranına varılan an */
	when(k) {
		return -log(1 - k * (1 - exp(-.3 * this.time))) / DRAG;
	}
	at(t) {
		const { spot, strike: h } = this;
		const s = (1 - exp(-.3 * t)) / (1 - exp(-.3 * this.time));
		const u = t / this.time;
		const off = h.sag * 4 * s * (1 - s) * (1 + h.skew * (2 * s - 1));
		return v3(spot.x + this.dx * s + this.nx * off + this.drift * u * u, this.low ? BALL_R : Math.max(BALL_R, lerp(BALL_R, h.y, s) + this.arc * 4 * u * (1 - u)), spot.z + this.dz * s + this.nz * off);
	}
	velocity(t) {
		const e = .001;
		const a = this.at(t);
		const b = this.at(t + e);
		return v3((b.x - a.x) / e, (b.y - a.y) / e, (b.z - a.z) / e);
	}
};
// src/physics/simulate.ts
const POSTS = [
	{
		a: v3(-3.72, 0, -.06),
		b: v3(-3.72, BAR_Y, -.06)
	},
	{
		a: v3(POST_X, 0, -.06),
		b: v3(POST_X, BAR_Y, -.06)
	},
	{
		a: v3(-3.72, BAR_Y, -.06),
		b: v3(POST_X, BAR_Y, -.06)
	}
].map((c) => ({
	...c,
	r: POST_R,
	v: v3(),
	e: .68,
	mu: .25,
	tag: "post"
}));
/** Topa çarparsa çarpma hızını döndürür. */
function hitCapsule(b, c) {
	const ab = sub(c.b, c.a);
	const l2 = dot(ab, ab);
	const t = l2 > 0 ? clamp(dot(sub(b.p, c.a), ab) / l2, 0, 1) : 0;
	const q = add(c.a, ab, t);
	const d = sub(b.p, q);
	const dist = len(d);
	const R = c.r + BALL_R;
	if (dist >= R || dist < 1e-6) return 0;
	const n = scale(d, 1 / dist);
	b.p = add(q, n, R);
	return bounce(b, n, c.v, c.e, c.mu);
}
const inZ = (p) => p.z < .05 && p.z > -2.7;
const makePanels = () => [
	{
		n: v3(0, 0, 1),
		d: 2,
		inside: (p) => Math.abs(p.x) < 3.72 && p.y < 2.5,
		side: 0
	},
	{
		n: v3(1, 0, 0),
		d: POST_X,
		inside: (p) => inZ(p) && p.z > -2 && p.y < 2.5,
		side: 0
	},
	{
		n: v3(-1, 0, 0),
		d: POST_X,
		inside: (p) => inZ(p) && p.z > -2 && p.y < 2.5,
		side: 0
	},
	{
		n: v3(0, -1, 0),
		d: BAR_Y,
		inside: (p) => inZ(p) && p.z > -2 && Math.abs(p.x) < 3.72,
		side: 0
	}
];
/** captured: top gol oldu; köşelerde bile bütün paneller onu içeride tutar. */
function netStep(b, prev, panels, captured) {
	let hit = 0;
	for (const p of panels) {
		const now = dot(b.p, p.n) + p.d;
		if (captured) {
			if (now < 0 && p.side === 0) hit = Math.max(hit, Math.abs(dot(b.v, p.n)));
			p.side = 1;
		} else if (p.side === 0) {
			const was = dot(prev, p.n) + p.d;
			if (was > 0 === now > 0 || !p.inside(b.p)) continue;
			p.side = was > 0 ? 1 : -1;
			hit = Math.max(hit, Math.abs(dot(b.v, p.n)));
		}
		const depth = -now * p.side;
		if (depth <= 0) {
			p.side = 0;
			continue;
		}
		const n = scale(p.n, p.side);
		const vn = dot(b.v, n);
		const a = 420 * depth - (vn < 0 ? 18 : captured ? 60 : 30) * vn;
		const vt = add(b.v, n, -vn);
		b.v = add(add(b.v, n, a * STEP), vt, -5 * STEP);
		b.w = scale(b.w, 1 - 5 * STEP);
	}
	return hit;
}
/** Topun kaleci hizasını keseceği yer; kaleci tepki anında topun gidişine bakıp düz çizgiyi de görür. */
function read(path, z, now) {
	const p = path.at(now);
	const v = path.velocity(now);
	for (let t = now; t < path.time + .1; t += STEP) {
		const q = path.at(t);
		if (q.z <= z) return {
			t,
			x: q.x,
			y: q.y,
			straightX: p.x + v.x * (p.z - z) / -v.z
		};
	}
	return null;
}
const inGoal = (p) => p.z < -.2298 && Math.abs(p.x) < 3.72 && p.y < 2.5 && p.z > -2.8;
const MAX_TIME = 7;
/**
* Bir atış. Top ilk çarpmaya ya da kale çizgisine kadar vuruşun yolunu izler, sonrası fiziğe kalır.
* Sabit adımlarla ilerler: aynı vuruş her cihazda aynı sonucu verir.
*/
var FlightSim = class {
	setup;
	flight;
	done = false;
	b;
	rng;
	holds;
	panels = makePanels();
	last = {};
	touched = {
		wall: false,
		keeper: false,
		post: false
	};
	wallZ;
	wallNear;
	data = new Float32Array(Math.ceil(844) * 7);
	keeper;
	moves = new Float32Array(Math.ceil(844) * 15 * 3);
	outcome = null;
	caught = false;
	/** Kalecinin en son ilerletildiği an */
	moved = 0;
	planned = false;
	/** Top yolundan çıktı: çarptı ya da çizgiyi geçti */
	free = false;
	i = 0;
	end = MAX_TIME;
	constructor(setup, strike, age = 0) {
		this.setup = setup;
		this.rng = makeRng(setup.seed ^ 24301);
		this.holds = this.rng();
		const path = new Path(setup.ball, strike, setup.wind);
		this.keeper = new Keeper(setup, this.rng);
		this.b = makeBall(path.at(0), path.velocity(0), path.spin);
		const launchSpeed = path.speed;
		this.wallZ = setup.wall[0].z;
		this.wallNear = Math.max(...setup.wall.map((w) => Math.abs(w.z - this.wallZ))) + 1.2;
		this.flight = {
			setup,
			strike: path.strike,
			path,
			samples: this.data,
			frames: 0,
			duration: 0,
			events: [{
				t: 0,
				type: "kick",
				speed: launchSpeed,
				p: { ...this.b.p }
			}],
			outcome: "short",
			decided: 1e400,
			crossing: null,
			launchSpeed,
			keeper: this.moves,
			under: false,
			tip: {
				gap: 9,
				t: 0
			},
			age
		};
		this.record();
	}
	record() {
		const { p, q } = this.b;
		this.data.set([
			p.x,
			p.y,
			p.z,
			q[0],
			q[1],
			q[2],
			q[3]
		], this.flight.frames * 7);
		this.moves.set(this.keeper.body.x, this.flight.frames * 15 * 3);
		this.flight.frames++;
		this.flight.duration = (this.flight.frames - 1) * RECORD_DT;
	}
	emit(t, type, speed) {
		if (speed < .6 && type !== "goal" && type !== "catch") return;
		if (t - (this.last[type] ?? -9) < .09) return;
		this.last[type] = t;
		this.flight.events.push({
			t,
			type,
			speed,
			p: { ...this.b.p }
		});
	}
	decide(o, t, tail) {
		this.outcome = this.flight.outcome = o;
		this.flight.decided = t;
		this.keeper.mood = o === "goal" ? -1 : o === "saved" ? 1 : 0;
		this.end = Math.min(MAX_TIME, t + tail);
	}
	/** Simülasyonu t anına getirir; brief ise sonuç belli olunca durur. */
	advance(t, brief) {
		while (!this.done && this.i * .0020833333333333333 < t && !(brief && this.outcome)) {
			this.step((this.i + 1) * STEP);
			this.i++;
			if (this.i % 4 === 0) this.record();
			if (this.i * .0020833333333333333 >= this.end) this.done = true;
		}
	}
	step(t) {
		const { b, setup, flight: f, touched } = this;
		const prev = b.p;
		this.moveKeeper(t);
		if (this.caught) {
			const p = this.keeper.holding;
			p.y = Math.max(BALL_R, p.y);
			b.p = mix(b.p, p, .12);
			return;
		}
		if (this.free) {
			flyStep(b);
			const g = ground(b);
			if (g > 0) this.emit(t, "ground", g);
		} else {
			b.p = f.path.at(t);
			b.v = f.path.velocity(t);
			this.free = b.p.z <= 0;
		}
		spinStep(b);
		if (this.outcome === "goal" && b.p.y < .1598) b.v = scale(b.v, 1 - 2.2 * STEP);
		if (Math.abs(b.p.z - this.wallZ) < this.wallNear) {
			for (const c of wallCapsules(setup, t)) {
				const s = hitCapsule(b, c);
				if (s > 0) {
					touched.wall = this.free = true;
					this.emit(t, "wall", s);
				}
			}
			if (b.p.y < .6 && !touched.wall) {
				for (const w of setup.wall) if (hypot(b.p.x - w.x, b.p.z - w.z) < .27) f.under = true;
			}
		}
		if (this.close) this.keeperHits(t);
		if (this.caught) return;
		for (const c of POSTS) {
			const s = hitCapsule(b, c);
			if (s > 0) {
				touched.post = this.free = true;
				this.emit(t, "post", s);
			}
		}
		const n = netStep(b, prev, this.panels, this.outcome === "goal");
		if (n > 0) this.emit(t, "net", n);
		if (!f.crossing && prev.z > 0 && b.p.z <= 0) f.crossing = {
			x: b.p.x,
			y: b.p.y,
			t
		};
		if (!this.outcome) this.judge(t);
	}
	/** Top kalecinin yetişebileceği kadar yakında mı */
	get close() {
		const { p } = this.b;
		const { x } = this.keeper.body;
		return p.z < 2 && p.z > -1 && Math.abs(p.x - x[0]) < 1.8 && Math.abs(p.y - x[1]) < 1.8;
	}
	moveKeeper(t) {
		const { keeper: k, flight: f } = this;
		if (!this.planned && t >= k.react - .07) {
			this.planned = true;
			k.decide(t, (z) => this.free ? null : read(f.path, z, t), this.rng);
		}
		if (!(!this.caught && this.close) && (this.i + 1) % 4) return;
		const before = k.landed;
		k.step(t, t - this.moved);
		this.moved = t;
		if (k.diving && before === 1e400 && k.landed < 1e400) {
			const p = v3(k.body.x[0], .05, k.body.x[2]);
			f.events.push({
				t,
				type: "land",
				speed: Math.max(1, k.body.impact),
				p
			});
		}
	}
	/** Top ile kaleci karşılıklı itişir: top seker, çarptığı kol ya da gövde de geriye gider. */
	keeperHits(t) {
		const { b, flight: f, keeper: k } = this;
		const L = palmOf(k.body.x, "L");
		const R = palmOf(k.body.x, "R");
		for (const c of partsOf(k.body, k.firm)) {
			if (c.hand && b.p.z > 0) {
				const gap = len(sub(b.p, c.a)) - c.r - BALL_R;
				if (gap < f.tip.gap) f.tip = {
					gap: Math.max(0, gap),
					t
				};
			}
			const speed = len(b.v);
			const ab = sub(c.b, c.a);
			const s = clamp(dot(sub(b.p, c.a), ab) / Math.max(1e-9, dot(ab, ab)), 0, 1);
			const before = b.v;
			const share = c.mass / (c.mass + BALL_M);
			const hit = hitCapsule(b, {
				a: c.a,
				b: c.b,
				r: c.r,
				v: mix(c.va, c.vb, s),
				e: (1 + c.e) * share - 1,
				mu: c.mu,
				tag: "keeper"
			});
			if (hit <= 0) continue;
			const both = c.hand && b.p.z > 0 && len(sub(b.p, L)) < .34 && len(sub(b.p, R)) < .34;
			if (both && b.v.z < 0) b.v.z *= 1 - 1.15 * k.firm * clamp((46 - speed) / 14, 0, 1);
			this.touched.keeper = this.free = true;
			k.hit(t);
			k.body.push(c.i, c.j, s, scale(sub(before, b.v), BALL_M));
			this.emit(t, "keeper", hit);
			if (!both || this.outcome || this.holds >= clamp((34 - speed) / 12, 0, .92)) continue;
			this.caught = true;
			k.caught = t;
			for (const i of [J.haL, J.haR]) k.body.push(i, i, 0, scale(b.v, BALL_M / 2));
			b.v = v3();
			this.emit(t, "catch", 1);
			this.decide("saved", t, 2.6);
			return;
		}
	}
	judge(t) {
		const { b, touched, flight: f } = this;
		const slow = len(b.v) < .7 && b.p.y < .1298;
		if (inGoal(b.p) && Math.abs(b.p.x) < 3.66 && b.p.y < 2.44) {
			this.decide("goal", t, 2.6);
			this.emit(t, "goal", len(b.v));
			return;
		}
		const failed = touched.keeper ? "saved" : touched.post ? "post" : touched.wall ? "wall" : null;
		if (b.p.z < -.2298) {
			const over = Math.abs(b.p.x) < 4.12 && b.p.y > 2.44;
			this.decide(failed ?? (over ? "over" : "wide"), t, 1.6);
		} else if (failed && (b.v.z > .3 && failed || slow) && t - (f.events[f.events.length - 1]?.t ?? 0) > .35) this.decide(failed, t, 1.6);
		else if (slow || t > 4.6) this.decide(failed ?? "short", t, 1.6);
	}
};
/** Atışın tamamını vuruş anında hesaplar; ekran ve tekrar bu kaydı oynatır. brief: yalnızca sonucu isteyen sunucu için */
function simulate(setup, strike, age = 0, brief = false) {
	const s = new FlightSim(setup, strike, age);
	s.advance(MAX_TIME, brief);
	return s.flight;
}
// src/physics/setup.ts
/** Kaleyi iki direk arasından gören açı */
function viewAngle(x, z) {
	return atan2(GOAL_W / 2 - x, z) - atan2(-3.66 - x, z);
}
/** Hedefin s saniye sonraki yeri */
const targetAt = (s, age) => ({
	x: s.target.x + (s.target.sway ? sin(age * s.target.pace) * s.target.sway : 0),
	y: s.target.y,
	r: s.target.r
});
/** Sonsuz modda zorluk hızla başlar, sonra yavaşça tavana yaklaşır. */
const endlessLevel = (index) => 1 - exp(-index / 13);
function pickTwist(r, index) {
	if (index < 2) return "none";
	if (index % 5 === 4) return "boss";
	if (r() < .42) return "none";
	return [
		"wind",
		"moving",
		"gold",
		"mega"
	][Math.floor(r() * 4)];
}
/** i. atışın dizilişi. t (0..1) zorluktur: mesafe, açı ve kaleci onunla sertleşir. */
function makeSetup(gameSeed, index, t = Math.min(1, index / 9)) {
	const seed = Math.imul(gameSeed ^ 40469, 16777619) + index * 7919 >>> 0;
	const r = makeRng(seed);
	const twist = pickTwist(makeRng(seed ^ 29015), index);
	const distance = clamp(lerp(18.5, 24, t) + range(r, -1.4, 2), 18, 26);
	const off = (r() < .5 ? -1 : 1) * range(r, 2, lerp(24, 42, t)) * (Math.PI / 180);
	let x = sin(off) * distance;
	let z = cos(off) * distance;
	if (z < 17.1 && Math.abs(x) < 20.76) z = 17.1 + r();
	x = Math.round(x * 100) / 100;
	z = Math.round(z * 100) / 100;
	const dist = hypot(x, z);
	const view = viewAngle(x, z);
	const count = twist === "mega" ? 6 : dist < 20.5 ? 5 : dist < 24.5 ? 4 : 3;
	const wallSide = Math.abs(x) < 2.5 ? r() < .5 ? -1 : 1 : x < 0 ? -1 : 1;
	const nx = wallSide * (GOAL_W / 2) - x;
	const l = hypot(nx, z);
	const dx = nx / l;
	const dz = -z / l;
	const cx = x + dx * WALL_DIST;
	const cz = z + dz * WALL_DIST;
	let ax = -dz;
	let az = dx;
	if (ax * -wallSide < 0) {
		ax = -ax;
		az = -az;
	}
	const jump = r() < .8;
	const wall = Array.from({ length: count }, (_, i) => {
		const s = (i - .55) * .5;
		return {
			x: cx + ax * s,
			z: cz + az * s,
			jump: jump && r() < .92,
			delay: range(r, 0, .08)
		};
	});
	const keeper = {
		x: clamp(-wallSide * range(r, -.25, .25) + x / dist * .7, -1.7, 1.7),
		z: range(r, .35, .8)
	};
	const moving = twist === "moving";
	const target = {
		x: moving ? 0 : (r() < .5 ? -1 : 1) * range(r, 2.35, 2.85),
		y: moving || r() < .6 ? range(r, 1.6, 1.85) : range(r, .65, .85),
		r: lerp(.55, .42, t),
		sway: moving ? 2.8 : 0,
		pace: lerp(1.3, 2.1, t)
	};
	return {
		index,
		seed,
		twist,
		wind: twist === "wind" ? (r() < .5 ? -1 : 1) * range(r, 7, lerp(10, 15, t)) : 0,
		skill: clamp(twist === "boss" ? .8 + .4 * t : .35 + .6 * t, 0, 1.15),
		ball: {
			x,
			z
		},
		distance: dist,
		view,
		wall,
		wallSide,
		keeper,
		target
	};
}
// src/core/scoring.ts
const NO_SCORE = {
	base: 0,
	bonuses: [],
	mult: 1,
	gold: false,
	total: 0
};
const CURL = 1.1;
const round5 = (x) => Math.round(x / 5) * 5;
const kmh = (f) => Math.round(f.launchSpeed * 3.6);
/** Kaçırmadan kaçıncı hedef isabeti olduğuna göre çarpan: 2, 3, 4, en fazla 5 kat */
const multFor = (hits) => Math.min(5, 1 + hits);
/** Köşeye yakınlık 0..1; doksan alt köşeden değerlidir. */
function cornerness(x, y) {
	const side = GOAL_W / 2 - .2 - Math.abs(x);
	const top = 1 - clamp(hypot(side, 2.2399999999999998 - y) / 1.8, 0, 1);
	const low = 1 - clamp(hypot(side, y - .12) / 1.6, 0, 1);
	return Math.max(top, low * .7);
}
/** Doksan: top direğe de üst direğe de iki top boyundan yakın girer. */
const isTopCorner = (x, y) => Math.abs(x) > 3.04 && y > 2.44 - .58;
/** Topun kenarı hedefe değerse yeter; gezen hedefin o anki yerine bakılır. */
function hitsTarget(f) {
	if (!f.crossing) return false;
	const g = targetAt(f.setup, f.age + f.crossing.t);
	return hypot(f.crossing.x - g.x, f.crossing.y - g.y) < g.r + BALL_R;
}
/** chain: araya kaçan atış girmeden bundan önce vurulan hedef sayısı */
function scoreGoal(f, chain) {
	const bonuses = [];
	const add = (id, points) => points > 0 && bonuses.push({
		id,
		points
	});
	const c = f.crossing;
	const hit = hitsTarget(f);
	if (hit) add("hedef", f.setup.twist === "moving" ? 500 : 300);
	if (c && isTopCorner(c.x, c.y)) add("doksan", 200);
	else if (c) add("kose", round5(100 * clamp(cornerness(c.x, c.y) - .3, 0, 1)));
	if (f.under) add("alt", 250);
	if (f.events.some((e) => e.type === "post" && e.t <= f.decided)) add("direk", 150);
	if (f.tip.gap < .16) add("parmak", 75);
	if (Math.abs(f.strike.sag) > CURL) add("falso", 75);
	if (kmh(f) >= 120) add("sert", 75);
	add("uzak", round5(clamp((f.setup.distance - 20) * 10, 0, 100)));
	add("aci", round5(clamp((20 - f.setup.view * 180 / Math.PI) * 8, 0, 80)));
	const mult = hit ? multFor(chain + 1) : 1;
	const gold = f.setup.twist === "gold";
	return {
		base: 100,
		bonuses,
		mult,
		gold,
		total: round5(bonuses.reduce((a, b) => a + b.points, 100) * mult * (gold ? 2 : 1))
	};
}
/** Bırakınca ayağın topa değmesine kadar geçen süre, s. Oyuncu çizim sırasında zaten gerilmiştir. */
const RUNUP = .07;
/** Sonuç göründükten sonra dokunuşun beklemeyi atlayabildiği an, s */
const SKIP_AFTER = .22;
const fresh = () => ({
	index: 0,
	total: 0,
	streak: 0,
	topStreak: 0,
	chain: 0,
	lives: 3
});
/** Atış sayısı baştan belli olan modlarda oyunun uzunluğu */
const shotsIn = (mode) => mode === "gunluk" ? 10 : mode === "duello" ? 7 : 1e400;
function setupFor(mode, seed, index) {
	return makeSetup(seed, index, mode === "sonsuz" ? endlessLevel(index) : mode === "sure" ? .85 * endlessLevel(index) : mode === "duello" ? .2 + .15 * index : void 0);
}
/** Atışı sayar. */
function count(mode, s, f) {
	const goal = f.outcome === "goal";
	s.streak = goal ? s.streak + 1 : 0;
	s.topStreak = Math.max(s.topStreak, s.streak);
	const score = goal ? scoreGoal(f, s.chain) : NO_SCORE;
	if (!goal) s.chain = 0;
	else if (score.mult > 1) s.chain++;
	s.total += score.total;
	let life = false;
	if (mode === "sonsuz") {
		if (!goal) s.lives--;
		else if (score.mult > 1 && s.chain % 2 === 0 && s.lives < 3) {
			s.lives++;
			life = true;
		}
	}
	return {
		score,
		topCorner: goal && !!f.crossing && isTopCorner(f.crossing.x, f.crossing.y),
		life
	};
}
/** Süresi dolan düello vuruşu ıska sayılır. */
function countPass(s) {
	s.streak = s.chain = 0;
}
/** Son sayılan atışla oyun bitti mi; index sıradaki atıştır. Süreli oyunu saat bitirir. */
const finished = (mode, s) => mode === "sonsuz" ? s.lives <= 0 : s.index >= shotsIn(mode);
/** Günün tohumu: aynı gün herkes aynı dizilişleri oynar. */
function daySeed(day) {
	let h = 0x811c9dc5;
	for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
	return h >>> 1;
}
/** Golün ve kaçanın, belli olduktan sonra ekrana gelme gecikmesi, s */
const SHOW_GOAL = .02;
const SHOW_MISS = .08;
const kickoff = () => ({
	tally: fresh(),
	goals: 0,
	time: 0
});
const LIMITS = [
	[-9, 9],
	[0, 6],
	[-3.4, MAX_SAG],
	[-.7, .7],
	[0, 1],
	[RUNUP, 36e3]
];
const valid = (s) => Array.isArray(s) && s.length === LIMITS.length && LIMITS.every(([lo, hi], i) => typeof s[i] === "number" && s[i] >= lo && s[i] <= hi);
/** Ağdan gelen düello vuruşu; süresi dolan ya da bozuk olan null'dır, ıska sayılır */
const kickOf = (s) => valid(s) ? s : null;
/**
* Oyunu atışlardan yeniden oynar. Düelloda null, süresi dolan vuruştur. Kurallara uymayan, eksik ya da süreye sığmayan oyunda null döner.
* need: oyuncunun atış sayısı; düelloda sunucu verir, vuruş sayısı değişmeden kurulan maç kendi sayısıyla biter
* at: önceki parçaların bıraktığı yer; bu atışlarla ilerletilir
*/
function judge(mode, seed, day, shots, need = shotsIn(mode), at = kickoff()) {
	if (!Array.isArray(shots) || !shots.length || shots.length > 300 || !shots.every((x) => valid(x) || mode === "duello" && x === null)) return null;
	const from = mode === "gunluk" ? day ? daySeed(day) : null : seed;
	if (from === null) return null;
	const s = at.tally;
	if (s.index + shots.length > 6e3) return null;
	const done = () => mode === "sonsuz" ? finished(mode, s) : s.index >= need;
	for (const shot of shots) {
		if (s.index && done()) return null;
		if (mode === "sure" && at.time > 120) return null;
		if (!shot) {
			countPass(s);
			s.index++;
			continue;
		}
		const [x, y, sag, skew, power, age] = shot;
		const f = simulate(setupFor(mode, from, s.index), {
			x,
			y,
			sag,
			skew,
			power
		}, age, true);
		count(mode, s, f);
		s.index++;
		const goal = f.outcome === "goal";
		if (goal) at.goals++;
		at.time += RUNUP + f.decided + (goal ? SHOW_GOAL : SHOW_MISS) + SKIP_AFTER;
	}
	if ((mode === "gunluk" || mode === "duello") && !done()) return null;
	return {
		total: s.total,
		goals: at.goals,
		time: at.time
	};
}
// server/kimlik.ts
const env = (name) => Deno.env.get(name);
const URL_ = env("SUPABASE_URL");
/** Sunucunun gizli anahtarı; yeni projelerde SECRET_KEYS içinde gelir */
const KEY = env("SUPABASE_SERVICE_ROLE_KEY") || JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default;
const CORS = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
	"Access-Control-Allow-Methods": "POST"
};
const reply = (status, body) => new Response(JSON.stringify(body), {
	status,
	headers: {
		...CORS,
		"Content-Type": "application/json"
	}
});
const refuse = (error, status = 400) => reply(status, { error });
/** Oturumun sahibi; anahtarı kimlik sunucusu doğrular */
async function whoIs(r) {
	const token = r.headers.get("Authorization");
	if (!token) return null;
	const u = await fetch(`${URL_}/auth/v1/user`, { headers: {
		apikey: KEY,
		Authorization: token
	} });
	return u.ok ? (await u.json()).id ?? null : null;
}
/** POST isteklerini dinler; f'nin beklenmedik hatası 'sunucu' diye döner */
function serve(f) {
	Deno.serve(async (r) => {
		if (r.method === "OPTIONS") return new Response(null, { headers: CORS });
		if (r.method !== "POST") return refuse("yontem", 405);
		try {
			return await f(r);
		} catch (e) {
			console.error(e);
			return refuse("sunucu", 500);
		}
	});
}
// server/finish.ts
/**
* Sunucu işlevi: biten oyunun atışlarını yeniden hesaplar ve puanı yazar. Tarayıcının söylediği puana bakılmaz.
* `npm run sunucu` bunu oyunun fiziğiyle birlikte supabase/functions/finish/index.js dosyasına paketler.
*/
const SELF = {
	apikey: KEY,
	...KEY.startsWith("eyJ") && { Authorization: `Bearer ${KEY}` }
};
/** Başlama isteğinin sunucuya geç varması bu kadar hoş görülür, s */
const LATE = 6;
const MAX_BODY = 6e4;
async function rpc(name, args) {
	const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, {
		method: "POST",
		headers: {
			...SELF,
			"Content-Type": "application/json"
		},
		body: JSON.stringify(args)
	});
	return {
		ok: r.ok,
		data: await r.json().catch(() => null)
	};
}
/** Uzun oyunun ara durumu oyuncuda bekler; imzası tutmayan ya da başka oyunun durumu kabul edilmez */
const signer = crypto.subtle.importKey("raw", new TextEncoder().encode(KEY), {
	name: "HMAC",
	hash: "SHA-256"
}, false, ["sign", "verify"]);
const sealed = (game, state) => new TextEncoder().encode(`ara ${game} ${state}`);
async function seal(game, at) {
	const state = JSON.stringify(at);
	return `${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", await signer, sealed(game, state)))))}.${state}`;
}
async function unseal(game, text) {
	const [, sign, state] = typeof text === "string" && /^([A-Za-z0-9+/]{43}=)\.(.+)$/.exec(text) || [];
	if (!sign || !state) return null;
	return await crypto.subtle.verify("HMAC", await signer, Uint8Array.from(atob(sign), (c) => c.charCodeAt(0)), sealed(game, state)) ? JSON.parse(state) : null;
}
serve(async (r) => {
	const text = await r.text();
	if (text.length > MAX_BODY) return refuse("cok_uzun", 413);
	let body;
	try {
		body = JSON.parse(text);
	} catch {
		return refuse("bozuk");
	}
	if (body?.engine !== 1) return refuse("surum", 409);
	if (typeof body.game !== "string" || !/^[0-9a-f-]{36}$/.test(body.game)) return refuse("bozuk");
	const player = await whoIs(r);
	if (!player) return refuse("giris_gerek", 401);
	const { ok, data: g } = await rpc("game_to_judge", {
		p_game: body.game,
		p_player: player
	});
	if (!ok) return refuse("sunucu", 502);
	if (!g) return refuse("oyun_yok", 404);
	if (g.sides) {
		if (!g.over) return refuse("surmekte", 409);
		const rows = g.sides.map((s) => ({
			player: s.player,
			...judge("duello", g.seed, null, s.shots.map(kickOf), s.shots.length)
		}));
		const w = await rpc("record_duel", {
			p_game: body.game,
			p_player: player,
			p_rows: rows
		});
		return w.ok ? reply(200, w.data) : refuse("sunucu", 502);
	}
	let v = {
		total: g.total ?? 0,
		goals: 0,
		time: 0
	};
	const at = body.at === void 0 ? kickoff() : await unseal(body.game, body.at);
	if (!at) return refuse("gecersiz", 422);
	if (!g.finished) {
		const j = judge(g.mode, g.seed, g.day, body.shots, void 0, at);
		if (!j) return refuse("gecersiz", 422);
		if (body.more === true && g.mode === "sonsuz") return reply(200, { at: await seal(body.game, at) });
		if (g.elapsed < j.time - LATE) return refuse("cok_hizli", 422);
		v = j;
	}
	const w = await rpc("record_game", {
		p_game: body.game,
		p_player: player,
		p_total: v.total,
		p_goals: v.goals,
		p_shots: at.tally.index
	});
	return w.ok ? reply(200, w.data) : refuse("sunucu", 502);
});
