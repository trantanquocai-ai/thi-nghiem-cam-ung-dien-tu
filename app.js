/* ============================================================
   1. PHYSICS ENGINE – chỉ tính toán, không đụng tới giao diện
   Mọi đại lượng dùng đơn vị SI (m, T, Wb, V, A, Ω, s)
   ============================================================ */
class PhysicsEngine {
  /** Từ thông qua N vòng dây: Φ = N·B·S·cosα */
  static flux(B, S, alpha, N = 1) { return N * B * S * Math.cos(alpha); }
  /** Định luật Faraday: e = −N·dΦ/dt */
  static emf(N, dPhi) { return PhysicsEngine.safe(-N * dPhi); }
  /** Định luật Ohm cho mạch kín: i = e/R */
  static current(e, R) { return R > 0 ? PhysicsEngine.safe(e / R) : 0; }
  /** Chặn NaN và vô cực */
  static safe(x) { return Number.isFinite(x) ? x : 0; }

  /** Góc khối (có dấu) của vòng dây bán kính a, pháp tuyến +x, đặt tại gốc,
      nhìn từ điểm (x,y,0). Cực từ có từ thông toàn phần q gửi qua vòng: q·Ω/4π. */
  static solidAngle(x, y, a) {
    const n = 28; let sum = 0;
    // O: vectơ từ điểm quan sát tới tâm vòng
    const ox = -x, oy = -y, ol = Math.hypot(ox, oy) || 1e-9;
    let py = a - y, pz = 0;
    for (let k = 1; k <= n; k++) {
      const t = 2 * Math.PI * k / n, qy = a * Math.cos(t) - y, qz = a * Math.sin(t);
      const pl = Math.hypot(ox, py, pz), ql = Math.hypot(ox, qy, qz);
      const det = ox * (py * qz - pz * qy) - oy * (ox * qz - pz * ox);
      const den = ol * pl * ql + (ox * ox + oy * py) * ql + (ox * ox + oy * qy) * pl + (ox * ox + py * qy + pz * qz) * ol;
      sum += 2 * Math.atan2(det, den); py = qy; pz = qz;
    }
    return sum;
  }
  /** Từ thông của một thanh nam châm (hoặc ống dây có dòng điện) qua MỘT vòng dây.
      Mô hình hai cực từ, cộng phần từ thông chạy trong lòng nam châm khi nó xuyên qua vòng.
      m = {x,y,ang,len,phi}: tâm, góc trục S→N, chiều dài, từ thông mỗi cực. */
  static loopFlux(m, cx, cy, a) {
    const ux = Math.cos(m.ang) * m.len / 2, uy = Math.sin(m.ang) * m.len / 2;
    let nx = m.x + ux - cx, sx = m.x - ux - cx; const ny = m.y + uy - cy, sy = m.y - uy - cy;
    if (Math.abs(nx) < 1e-6) nx = 1e-6; if (Math.abs(sx) < 1e-6) sx = 1e-6;
    let f = (PhysicsEngine.solidAngle(nx, ny, a) - PhysicsEngine.solidAngle(sx, sy, a)) / (4 * Math.PI);
    if (nx * sx < 0) { // thân nam châm cắt mặt phẳng vòng dây
      const y = sy + (ny - sy) * (-sx) / (nx - sx);
      if (Math.abs(y) < a) f += nx > sx ? 1 : -1;
    }
    return PhysicsEngine.safe(f * m.phi);
  }
  /** Từ thông trung bình qua mỗi vòng của ống dây dài L */
  static coilFlux(m, c) {
    let s = 0; const K = 5;
    for (let k = 0; k < K; k++) s += PhysicsEngine.loopFlux(m, c.x + c.len * (k / (K - 1) - .5) * .9, c.y, c.a);
    return s / K;
  }
  /** Cảm ứng từ trong lòng ống dây: B = μ0·μ·N·I/ℓ */
  static solenoidB(N, I, len, mu = 1) { return PhysicsEngine.MU0 * mu * N * I / len; }
}
PhysicsEngine.MU0 = 4e-7 * Math.PI;

/** Đạo hàm dΦ/dt có lọc thông thấp: kéo chuột giật cục vẫn cho kết quả mượt, không NaN */
class FluxDerivative {
  constructor(tau = .045) { this.tau = tau; this.prev = null; this.d = 0; }
  /** Bỏ qua bước nhảy do ĐỔI THÔNG SỐ (thêm dụng cụ, đổi nam châm...) */
  hold() { this.prev = null; }
  reset() { this.prev = null; this.d = 0; }
  step(phi, dt) {
    if (!Number.isFinite(phi) || !(dt > 0)) return this.d;
    const raw = this.prev === null ? 0 : (phi - this.prev) / dt;
    this.prev = phi;
    this.d += (PhysicsEngine.safe(raw) - this.d) * (1 - Math.exp(-dt / this.tau));
    return this.d;
  }
}
/** Kim đồng hồ: dao động tắt dần quanh vị trí cân bằng */
class Needle {
  constructor(w = 15, z = .78) { this.w = w; this.z = z; this.p = 0; this.v = 0; }
  step(target, dt) {
    const t = Math.max(-1.08, Math.min(1.08, PhysicsEngine.safe(target)));
    for (let k = 0; k < 4; k++) { const h = dt / 4; this.v += (this.w * this.w * (t - this.p) - 2 * this.z * this.w * this.v) * h; this.p += this.v * h; }
    return this.p;
  }
}

/* ============================================================
   2. TIỆN ÍCH HIỂN THỊ 3D VÀ BỘ DỤNG CỤ
   Tỉ lệ: 1 đơn vị trong không gian = 5 cm ngoài đời
   ============================================================ */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
/** Tên gọn cho các lớp của Three.js dùng trong bài */
const T = {
  Renderer: THREE.WebGLRenderer, Scene: THREE.Scene, Group: THREE.Group, Mesh: THREE.Mesh, Extrude: THREE.ExtrudeGeometry, Shape: THREE.Shape, Hole: THREE.Path, Cyl: THREE.CylinderGeometry, RBox: RoundedBoxGeometry, Tube: THREE.TubeGeometry, Torus: THREE.TorusGeometry, Cone: THREE.ConeGeometry, Sphere: THREE.SphereGeometry, Circle: THREE.CircleGeometry, Ring: THREE.RingGeometry, Lathe: THREE.LatheGeometry, Plane: THREE.PlaneGeometry,
  Std: THREE.MeshStandardMaterial, Phys: THREE.MeshPhysicalMaterial, Basic: THREE.MeshBasicMaterial, ShadowMat: THREE.ShadowMaterial, Sprite: THREE.Sprite, SpriteMat: THREE.SpriteMaterial, CanvasTex: THREE.CanvasTexture, Inst: THREE.InstancedMesh, Dir: THREE.DirectionalLight, Point: THREE.PointLight, PCam: THREE.PerspectiveCamera,
  V3: THREE.Vector3, V2: THREE.Vector2, Quat: THREE.Quaternion, M4: THREE.Matrix4, Color: THREE.Color, Geo: THREE.BufferGeometry, Attr: THREE.BufferAttribute, Curve: THREE.Curve, Catmull: THREE.CatmullRomCurve3, SRGB: THREE.SRGBColorSpace, DSide: THREE.DoubleSide, Tone: THREE.NeutralToneMapping, SoftShadow: THREE.PCFSoftShadowMap,
  env(r) { const p = new THREE.PMREMGenerator(r), t = p.fromScene(new RoomEnvironment(), .04).texture; p.dispose(); return t; }
};
const PI = Math.PI, TAU = 2 * PI, D2R = PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const v3 = (x = 0, y = 0, z = 0) => new T.V3(x, y, z);
/* Bảng màu: từ trường xanh lá, pháp tuyến tím, dòng điện vàng sáng – không trùng đồng của dây và đỏ/xanh dương của cực nam châm */
const PAL = {
  dark: { B: '#46ff8c', L: '#46ff8c', Bc: '#ff6ab8', I: '#ffe14d', n: '#c9a6ff', a: '#ffd9a0', dB: '#ffffff', v: '#74e4ff', F: '#ffa3f1', pos: '#ffc94d', neg: '#9db2ff', ink: '#f2f6ff', halo: 'rgba(4,8,18,.85)', grid: '#7fa6e8', mute: '#a9b7d6', plot: '#25345a', N: '#ff8585', S: '#8ab6ff', dot: '#ffe100' },
  light: { B: '#07803a', L: '#0b9a45', Bc: '#c00d68', I: '#9a5b00', n: '#6a25d6', a: '#8a5a00', dB: '#1c2b3d', v: '#006f9d', F: '#9c0f8f', pos: '#e09a00', neg: '#3f58cf', ink: '#101a33', halo: 'rgba(255,255,255,.94)', grid: '#8397bd', mute: '#465573', plot: '#d3deef', N: '#c81e1e', S: '#1d55c4', dot: '#ffd400' }
};
const C = { ...PAL.dark };
const fmt = (x, d = 2) => { const s = (Object.is(x, -0) || Math.abs(x) < .5 * 10 ** -d ? 0 : x).toFixed(d); return s.replace('-', '−').replace('.', ','); };
/** Viết số kèm tiền tố SI: 0,0021 A → 2,10 mA */
function si(x, u) { const a = Math.abs(x); if (a < 5e-9) return '0 ' + u; const [k, p] = a >= .9995 ? [1, ''] : a >= .9995e-3 ? [1e3, 'm'] : [1e6, 'µ'], v = x * k, b = Math.abs(v); return fmt(v, b >= 100 ? 0 : b >= 10 ? 1 : 2) + ' ' + p + u; }

/* ---------- Lớp chữ phủ trên mô hình (canvas 2D) ---------- */
let g; const FONT = '"Be Vietnam Pro","Segoe UI",system-ui,Roboto,Arial,sans-serif';
function text(s, x, y, size = 14, col = C.ink, al = 'center', w = 700, halo = true) { g.font = `${w} ${size}px ${FONT}`; g.textAlign = al; g.textBaseline = 'middle'; if (halo) { g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = C.halo; g.strokeText(s, x, y); } g.fillStyle = col; g.fillText(s, x, y); }
/** Nhãn vectơ có mũi tên trên đầu */
function vlabel(s, x, y, col, size = 24, sub = '') {
  g.font = `italic 700 ${size}px Cambria,"Times New Roman",serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; const w = g.measureText(s).width, x0 = x - w / 2;
  g.lineJoin = 'round'; g.strokeStyle = C.halo; g.lineWidth = 5; g.strokeText(s, x0, y); g.fillStyle = col; g.fillText(s, x0, y);
  if (sub) { g.font = `italic 700 ${size * .62}px Cambria,"Times New Roman",serif`; g.strokeText(sub, x0 + w, y + size * .3); g.fillText(sub, x0 + w, y + size * .3); }
  const ay = y - size * .56, ax = x0 + w + size * .12; for (const [c, l] of [[C.halo, 5], [col, 2]]) { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); g.moveTo(x0, ay); g.lineTo(ax, ay); g.moveTo(ax - size * .2, ay - size * .13); g.lineTo(ax, ay); g.lineTo(ax - size * .2, ay + size * .13); g.stroke(); }
}

/* ---------- Vật liệu và khối cơ bản ---------- */
const std = (color, metalness = 0, roughness = .5, o) => new T.Std({ color, metalness, roughness, ...o }), gloss = (color, o) => new T.Phys({ color, roughness: .42, metalness: 0, clearcoat: .8, clearcoatRoughness: .18, ...o });
const M = { body: gloss('#7390b0'), cu: std('#ff9d55', .5, .3), sheetA: std('#c3cdd6', .7, .38), sheetB: std('#6f7c88', .7, .45), brass: std('#e0ae4b', .9, .28), steel: std('#b9c4cc', .85, .3), dark: std('#2c333c', .2, .5), cream: gloss('#cfd9e4'), slate: gloss('#40516e'), N: gloss('#d42a2a'), S: gloss('#1f5fd6'), base: gloss('#33445f'), white: gloss('#f6f8fa'), rail: gloss('#d3362f', { metalness: .3 }), glass: new T.Phys({ color: '#cfeaff', transparent: true, opacity: .2, roughness: .05, metalness: 0, clearcoat: 1, side: T.DSide, depthWrite: false }), black: gloss('#1b1f25'), red: gloss('#d62b2b'), blue: gloss('#2a62c8'), ceramic: std('#e9e4d8', 0, .7), ni: std('#7d868d', .75, .38) };
/** Vỏ thiết bị và dây đen đổi sắc độ theo nền sáng hoặc tối để luôn tách khỏi nền */
const SKIN = { body: ['#5d7da4', '#8db0da'], base: ['#34486a', '#5f7aa3'], slate: ['#43587c', '#6f8bb8'], cream: ['#bcc8da', '#f4f7fb'], black: ['#56606e', '#14171c'], dark: ['#2f3845', '#39424f'] };
const skin = dark => { for (const k in SKIN) M[k].color.set(SKIN[k][dark ? 0 : 1]); };
function add(par, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = !mat.transparent; par.add(m); return m; }
const grp = (par, x = 0, y = 0, z = 0) => { const q = new T.Group(); q.position.set(x, y, z); par.add(q); return q; };
const box = (w, h, d, r = .05) => new T.RBox(w, h, d, 4, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), cyl = (r, h, n = 36, r2 = r) => new T.Cyl(r, r2, h, n);
const polyShape = p => { const s = new T.Shape(); p.forEach(([x, y], k) => k ? s.lineTo(x, y) : s.moveTo(x, y)); s.closePath(); return s; };
const extrude = (sh, depth, b = .025) => new T.Extrude(sh, { depth, curveSegments: 40, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 3 });
/** Mặt phẳng dán hình vẽ canvas, vẽ lại khi nội dung đổi */
class Panel { constructor(w, h, px, fn, o) { this.c = document.createElement('canvas'); px *= 2; this.c.width = px; this.c.height = Math.round(px * h / w); this.t = new T.CanvasTex(this.c); this.t.colorSpace = T.SRGB; this.t.anisotropy = 16; this.fn = fn; this.mesh = new T.Mesh(new T.Plane(w, h), new T.Std({ map: this.t, roughness: .6, emissive: '#ffffff', emissiveMap: this.t, emissiveIntensity: o?.alpha ? .25 : .42, transparent: !!o?.alpha, polygonOffset: true, polygonOffsetFactor: -2 })); this.key = null; } set(...a) { const k = a.join('|'); if (k === this.key) return; this.key = k; const x = this.c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, this.c.width, this.c.height); this.fn(x, this.c.width, this.c.height, ...a); this.t.needsUpdate = true; } }
const letterPanel = (s, size, col = '#fff') => { const p = new Panel(size, size, 128, (x, w) => { x.fillStyle = col; x.font = `800 ${w * .8}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, w / 2, w * .54); }, { alpha: true }); p.set(1); return p.mesh; };
class FnCurve extends T.Curve { constructor(f) { super(); this.f = f; } getPoint(t, o = v3()) { return o.copy(this.f(t)); } }
const smooth = pts => new T.Catmull(pts, false, 'centripetal');
/** Dãy điểm cách đều trên đường cong, kèm chiều dài: đường đi của dòng điện */
const track = (c, n = 60) => { const p = []; for (let k = 0; k <= n; k++) p.push(c.getPoint(k / n).clone()); const l = [0]; for (let k = 1; k <= n; k++) l.push(l[k - 1] + p[k].distanceTo(p[k - 1])); return { p, l, L: l[n] }; };
const UP = v3(0, 1, 0), _q = new T.Quat(), _m = new T.M4(), _s = v3(), _d = v3(), _p = v3();

/** Vectơ: thân thanh mảnh, phát sáng, có quầng trong suốt; nhìn xuyên vật thể */
class Arr {
  constructor(par, r = .05) {
    this.r = r *= .5; const mk = (op, o) => new T.Basic({ color: '#fff', toneMapped: false, depthTest: false, depthWrite: false, transparent: true, opacity: op, ...o }); this.m = [mk(.96), mk(.2)]; this.g = grp(par); this.a = [], this.c = [];
    this.m.forEach((m, k) => { const w = k ? 2.6 : 1, a = new T.Mesh(cyl(r * w, 1, 28).translate(0, .5, 0), m), c = new T.Mesh(new T.Cone(r * (k ? 4.6 : 3), r * (k ? 13 : 10.5), 40).translate(0, -r * (k ? 5.4 : 5.25), 0), m); a.renderOrder = c.renderOrder = 21 - k; this.a.push(a); this.c.push(c); this.g.add(a, c); }); this.g.visible = false;
  }
  set(a, b, col) { const L = a.distanceTo(b); if (!(L > .06)) { this.g.visible = false; return null; } this.g.visible = true; this.g.position.copy(a); this.g.quaternion.setFromUnitVectors(UP, _d.copy(b).sub(a).normalize()); const h = Math.min(1, L / (this.r * 16)); this.c.forEach(c => { c.scale.set(h, h, h); c.position.y = L; }); this.a.forEach(q => q.scale.y = Math.max(.001, L - this.r * 10 * h)); this.m.forEach(m => m.color.set(col)); return b; }
  hide() { this.g.visible = false; }
}
/** Hạt dòng điện: chấm vàng đặc, viền sẫm mảnh để nổi trên dây đồng và cả hai màu nền */
const _dt = {}; function dotTex(c) { if (_dt[c]) return _dt[c]; const q = document.createElement('canvas'); q.width = q.height = 128; const x = q.getContext('2d'); x.fillStyle = 'rgba(52,34,0,.9)'; x.beginPath(); x.arc(64, 64, 60, 0, TAU); x.fill(); x.fillStyle = c; x.beginPath(); x.arc(64, 64, 49, 0, TAU); x.fill(); x.fillStyle = 'rgba(255,255,255,.75)'; x.beginPath(); x.arc(50, 48, 13, 0, TAU); x.fill(); const t = new T.CanvasTex(q); t.colorSpace = T.SRGB; return _dt[c] = t; }
/** Dòng điện: các chấm vàng chạy dọc theo dây */
class Flow {
  constructor(par, max = 160, r = .075) { this.m = new T.Basic({ color: '#fff', toneMapped: false, transparent: true, depthWrite: false }); this.max = max = max * 2; this.i = new T.Inst(new T.Plane(1, 1), this.m, max); this.i.frustumCulled = false; this.i.renderOrder = 9; this.n = 0; this.sz = r * 2; par.add(this.i); }
  begin(col) { this.n = 0; if (this.col !== col) { this.col = col; this.m.map = dotTex(col); this.m.needsUpdate = true; } }
  at(tr, s) { let a = 0, b = tr.l.length - 1; while (b - a > 1) { const c = a + b >> 1; tr.l[c] <= s ? a = c : b = c; } return _p.copy(tr.p[a]).lerp(tr.p[b], (s - tr.l[a]) / (tr.l[b] - tr.l[a] || 1)); }
  run(tr, phase, dir, gap = .42) { if (!dir || !tr) return; const q = View.cam.quaternion, D = View.D, z = this.sz; for (let s = (phase % gap + gap) % gap; s < tr.L && this.n < this.max; s += gap) { this.at(tr, s).addScaledVector(D, .085); this.i.setMatrixAt(this.n++, _m.compose(_p, q, _s.set(z, z, z))); } }
  end() { this.i.count = this.n; this.i.instanceMatrix.needsUpdate = true; this.i.visible = this.n > 0; }
}
/** Dải mảnh nằm ngang để vẽ đường sức từ cong, cập nhật mỗi khung hình */
class Ribbon {
  constructor(par, max = 9000) { this.max = max; this.pos = new Float32Array(max * 3); this.geo = new T.Geo(); this.attr = new T.Attr(this.pos, 3); this.geo.setAttribute('position', this.attr); this.m = new T.Basic({ color: '#fff', toneMapped: false, transparent: true, opacity: .36, side: T.DSide, depthWrite: false }); this.o = new T.Mesh(this.geo, this.m); this.o.frustumCulled = false; this.o.renderOrder = 3; par.add(this.o); this.n = 0; }
  tri(...c) { if (this.n + 3 > this.max) return; for (let k = 0; k < 9; k++) this.pos[this.n * 3 + k] = c[k]; this.n += 3; }
  seg(x1, z1, x2, z2, y, w) { const L = Math.hypot(x2 - x1, z2 - z1) || 1, u = -(z2 - z1) / L * w, v = (x2 - x1) / L * w; this.tri(x1 + u, y, z1 + v, x1 - u, y, z1 - v, x2 + u, y, z2 + v); this.tri(x2 + u, y, z2 + v, x1 - u, y, z1 - v, x2 - u, y, z2 - v); }
  head(x, z, dx, dz, y, s) { this.tri(x + dx * s, y, z + dz * s, x - dx * s * .7 - dz * s * .6, y, z - dz * s * .7 + dx * s * .6, x - dx * s * .7 + dz * s * .6, y, z - dz * s * .7 - dx * s * .6); }
  end(col) { this.geo.setDrawRange(0, this.n); this.attr.needsUpdate = true; this.m.color.set(col); }
}
/** Bó đường sức thẳng song song (từ trường đều). lines: [điểm đầu, điểm cuối, sáng?] */
class Lines {
  constructor(par, max = 160) { const mk = (geo, op, n) => { const m = new T.Basic({ color: '#fff', toneMapped: false, transparent: true, opacity: op, depthWrite: false }), i = new T.Inst(geo, m, n); i.frustumCulled = false; i.renderOrder = 2; par.add(i); return i; }; const c = cyl(1, 1, 8), h = new T.Cone(1, 1, 12); this.lo = mk(c, .2, max); this.loH = mk(h, .42, max * 2); this.hi = mk(c, .42, max); this.hiH = mk(h, .7, max * 2); }
  set(lines, col, r = .018, heads = [.5]) { let a = 0, b = 0, ah = 0, bh = 0; for (const [p, q, on] of lines) { const L = p.distanceTo(q); _d.copy(q).sub(p).normalize(); _q.setFromUnitVectors(UP, _d); const w = on ? r * 1.35 : r; _m.compose(_p.copy(p).add(q).multiplyScalar(.5), _q, _s.set(w, L, w)); on ? this.hi.setMatrixAt(b++, _m) : this.lo.setMatrixAt(a++, _m); for (const t of heads) { _m.compose(_p.copy(p).lerp(q, t), _q, _s.set(w * 3.6, w * 13, w * 3.6)); on ? this.hiH.setMatrixAt(bh++, _m) : this.loH.setMatrixAt(ah++, _m); } } for (const [i, n] of [[this.lo, a], [this.loH, ah], [this.hi, b], [this.hiH, bh]]) { i.count = n; i.visible = n > 0; i.instanceMatrix.needsUpdate = true; i.material.color.set(col); } }
}

/* ---------- Đi dây: mỗi sợi tìm đường riêng trên mặt bàn ----------
   Lưới ô vuông, thuật toán A*: đi xuyên thiết bị hoặc sát dây khác bị tính giá cao,
   nên các dây luôn tách rời nhau. Chỗ buộc phải giao nhau thì dây sau vồng lên như cây cầu. */
function route(G, rects, lim) {
  const h = .2, all = G.flat(); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const inc = (x, z, p) => { x0 = Math.min(x0, x - p); x1 = Math.max(x1, x + p); z0 = Math.min(z0, z - p); z1 = Math.max(z1, z + p); };
  for (const r of rects) { inc(r[0], r[1], 1.3); inc(r[2], r[3], 1.3); } if (lim) { x0 = Math.max(x0, lim[0]); z0 = Math.max(z0, lim[1]); x1 = Math.min(x1, lim[2]); z1 = Math.min(z1, lim[3]); } for (const p of all) inc(p.x, p.z, .3);
  const nx = Math.ceil((x1 - x0) / h) + 1, nz = Math.ceil((z1 - z0) / h) + 1, n = nx * nz, base = new Float32Array(n).fill(1), X = i => x0 + (i % nx) * h, Z = i => z0 + Math.floor(i / nx) * h, cell = p => clamp(Math.round((p.z - z0) / h), 0, nz - 1) * nx + clamp(Math.round((p.x - x0) / h), 0, nx - 1);
  for (let i = 0; i < n; i++) for (const [a, b, c, d, w = 22] of rects) { const e = Math.max(a - X(i), X(i) - c, b - Z(i), Z(i) - d); if (e < .1) base[i] += w; else if (e < .34) base[i] += 1.6; }
  const occ = new Float32Array(n), stamp = (i, a, b, c) => { const cx = i % nx, cz = Math.floor(i / nx); for (let u = -3; u <= 3; u++) for (let v = -3; v <= 3; v++) { const x = cx + u, z = cz + v, d = Math.hypot(u, v); if (x < 0 || z < 0 || x >= nx || z >= nz || d > 3) continue; const k = z * nx + x, q = d < .5 ? a : d < 1.5 ? b : c; if (occ[k] < q) occ[k] = q; } };
  const path = (s, t) => {
    const g = new Float32Array(n).fill(1e9), from = new Int32Array(n).fill(-1), Q = [], F = [], up = (f, i) => { let k = Q.length; Q.push(i); F.push(f); while (k) { const p = k - 1 >> 1; if (F[p] <= f) break; Q[k] = Q[p]; F[k] = F[p]; k = p; } Q[k] = i; F[k] = f; }, pop = () => { const r = Q[0], i = Q.pop(), f = F.pop(), m = Q.length; if (m) { let k = 0; for (; ;) { let c = 2 * k + 1; if (c >= m) break; if (c + 1 < m && F[c + 1] < F[c]) c++; if (F[c] >= f) break; Q[k] = Q[c]; F[k] = F[c]; k = c; } Q[k] = i; F[k] = f; } return r; };
    const tx = t % nx, tz = Math.floor(t / nx), H = i => { const a = Math.abs(i % nx - tx), b = Math.abs(Math.floor(i / nx) - tz); return Math.max(a, b) + .414 * Math.min(a, b); }, done = new Uint8Array(n); g[s] = 0; up(H(s), s);
    while (Q.length) { const i = pop(); if (i === t) break; if (done[i]) continue; done[i] = 1; const cx = i % nx, cz = Math.floor(i / nx); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { if (!u && !v) continue; const x = cx + u, z = cz + v; if (x < 0 || z < 0 || x >= nx || z >= nz) continue; const j = z * nx + x, c = g[i] + (u && v ? 1.414 : 1) * (base[j] + occ[j]); if (c < g[j]) { g[j] = c; from[j] = i; up(c + H(j), j); } } }
    const o = []; for (let i = t; i >= 0; i = from[i]) o.push(i); return o.reverse();
  };
  const P = G.map(() => null); for (let turn = 0; turn < 3; turn++) G.forEach(([a, b], k) => { occ.fill(0); G.forEach((e, q) => { if (q === k) return; e.forEach(p => stamp(cell(p), 12, 9, 3)); P[q]?.forEach(i => stamp(i, 45, 24, 5)); }); P[k] = path(cell(a), cell(b)); });
  // làm mượt rồi chia đều 26 điểm
  const S = P.map((p, k) => { let q = p.map(i => v3(X(i), .06, Z(i))); q[0].set(G[k][0].x, .06, G[k][0].z); if (q.length < 2) q.push(q[0].clone()); q[q.length - 1].set(G[k][1].x, .06, G[k][1].z); for (let r = 0; r < 14; r++) q = q.map((a, m) => m && m < q.length - 1 ? a.clone().multiplyScalar(2).add(q[m - 1]).add(q[m + 1]).multiplyScalar(.25) : a); const l = [0]; for (let m = 1; m < q.length; m++) l.push(l[m - 1] + q[m].distanceTo(q[m - 1])); const o = [], L = l.at(-1); for (let m = 0, c = 0; m < 26; m++) { const s = L * (.05 + .9 * m / 25); while (c < l.length - 2 && l[c + 1] < s) c++; o.push(q[c].clone().lerp(q[c + 1], (s - l[c]) / (l[c + 1] - l[c] || 1))); } return o; });
  const cr = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x); route.cross = 0;
  for (let j = 1; j < S.length; j++) for (let i = 0; i < j; i++) { const A = S[i], B = S[j]; for (let u = 1; u < 26; u++) for (let v = 1; v < 26; v++) if (cr(A[u - 1], A[u], B[v - 1]) * cr(A[u - 1], A[u], B[v]) < 0 && cr(B[v - 1], B[v], A[u - 1]) * cr(B[v - 1], B[v], A[u]) < 0) { route.cross++; const c = B[v - 1].clone().lerp(B[v], .5); for (const p of B) p.y = Math.max(p.y, .06 + .42 * Math.exp(-(((p.x - c.x) ** 2 + (p.z - c.z) ** 2) / .16))); } }
  return S;
}

/* ---------- Dây nối có đầu cắm tháo, lắp được ---------- */
class Wire {
  /** a, b: {p: chốt cắm, d: hướng dây đi ra} – hàm trả về vị trí hiện tại */
  constructor(par, mat, names, on = true) { this.m = new T.Mesh(new T.Geo(), mat); this.m.castShadow = true; par.add(this.m); this.end = [0, 1].map(() => { const q = grp(par); add(q, cyl(.08, .3, 32), mat, 0, .15, 0); add(q, cyl(.03, .16, 10), M.brass, 0, -.05, 0); return q; }); this.on = [on, on]; this.names = names; this.k = [on ? 1 : 0, on ? 1 : 0]; this.key = ''; this.vis = true; }
  get ok() { return this.vis && this.on[0] && this.on[1]; }
  update(a, b, floor, dt, mid) {
    const show = this.vis; this.m.visible = show; this.end.forEach(q => q.visible = show); if (!show) return; const E = [a, b], P = [], tip = [];
    for (let i = 0; i < 2; i++) { this.k[i] += ((this.on[i] ? 1 : 0) - this.k[i]) * (1 - Math.exp(-dt / .07)); if (Math.abs(this.k[i] - (this.on[i] ? 1 : 0)) < .004) this.k[i] = this.on[i] ? 1 : 0; const k = this.k[i], { p, d } = E[i], t = v3(lerp(p.x + d.x * .62, p.x, k), lerp(floor + .1, p.y, k) + Math.sin(k * PI) * .25, lerp(p.z + d.z * .62, p.z, k)); tip.push(t); this.end[i].position.copy(t); this.end[i].quaternion.setFromUnitVectors(UP, _d.set(d.x * (1 - k), k + .001, d.z * (1 - k)).normalize()); }
    this.tip = tip; this.btn = tip.map((t, i) => v3(t.x + E[i].d.x * .42, lerp(floor + .1, t.y, .35), t.z + E[i].d.z * .42)); const key = [...tip[0], ...tip[1], ...(mid ? [4, 9, 13, 17, 21].flatMap(q => [mid[q].x, mid[q].y, mid[q].z]) : [])].map(x => x.toFixed(2)).join(); if (key === this.key) return; this.key = key;
    const out = i => { const k = this.k[i], { d } = E[i], t = tip[i], o = [t.clone().add(v3(d.x * (1 - k) * .28, k * .28, d.z * (1 - k) * .28))]; const R = lerp(.5, E[i].r || .5, k); if (R > .6) o.push(v3(t.x + d.x * R * .7, lerp(floor + .06, t.y + .1, k), t.z + d.z * R * .7)); o.push(v3(t.x + d.x * R, lerp(floor + .06, Math.min(.3, t.y * .4), k), t.z + d.z * R)); return o; }, A = out(0), B = out(1).reverse(); P.push(...A, ...(mid || []), ...B);
    const c = smooth(P); this.m.geometry.dispose(); this.m.geometry = new T.Tube(c, 200, .046, 12); this.tr = track(c, 180);
  }
}

/* ---------- Dụng cụ ---------- */
function binding(par, x, y, z, col) { const q = grp(par, x, y, z); add(q, cyl(.13, .05, 24), M.dark, 0, .02, 0); add(q, cyl(.1, .2, 6), M[col], 0, .14, 0); add(q, cyl(.06, .05, 16), M.brass, 0, .255, 0); return q; }
/** Vẽ mặt chia độ vào canvas */
function dialFace(x, W, H, letter, full, unit, val) {
  const q = W / 640, cx = W / 2, cy = H * .93, r = H * .63, A = 45 * D2R; x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H); x.strokeStyle = x.fillStyle = '#121a2c'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let k = -30; k <= 30; k++) { const a = k / 30 * A - PI / 2, m = k % 10 === 0, l = m ? .1 : k % 5 === 0 ? .07 : .045; x.lineWidth = (m ? 4 : 1.7) * q; x.beginPath(); x.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); x.lineTo(cx + Math.cos(a) * r * (1 + l), cy + Math.sin(a) * r * (1 + l)); x.stroke(); }
  x.lineWidth = 2 * q; x.beginPath(); x.arc(cx, cy, r, -PI / 2 - A, -PI / 2 + A); x.stroke(); x.font = `700 ${H * .095}px ${FONT}`;
  for (let k = -3; k <= 3; k++) { const a = k / 3 * A - PI / 2, v = full * k / 3; x.fillText(Number.isInteger(v) ? String(v).replace('-', '−') : fmt(v, full < 2 ? 1 : 0), cx + Math.cos(a) * r * 1.21, cy + Math.sin(a) * r * 1.21); }
  x.font = `800 ${H * .15}px ${FONT}`; x.fillText(letter, W * .1, H * .15); x.font = `700 ${H * .085}px ${FONT}`; x.fillText(unit, W * .9, H * .15);
  x.fillStyle = '#0c1a2a'; x.beginPath(); x.roundRect(W * .675, H * .74, W * .3, H * .2, 9 * q); x.fill(); x.fillStyle = '#7dffb5'; x.font = `700 ${H * .098}px Consolas,"Courier New",monospace`; x.fillText(val, W * .825, H * .845, W * .28);
}
/* Chế độ 2D nhìn từ trên xuống: điện kế và nguồn điện nằm ngửa để thấy mặt số */
const LAY = { g: [-1.281, .6, .92], s: [-PI / 2, .65, .75] };
const lay = (o, k, s = 1) => { const [a, y, z] = LAY[k]; o.rotation.x = App.d2 ? a : 0; if (App.d2) { o.position.y += y * s; o.position.z += z * s; } };
const laid = (k, x, y, z, s = 1) => { if (!App.d2) return v3(x * s, y * s, z * s); const [a, dy, dz] = LAY[k], c = Math.cos(a), n = Math.sin(a); return v3(x, y * c - z * n + dy, y * n + z * c + dz).multiplyScalar(s); };
/** Lõi thép chữ nhật ghép từ nhiều lá thép mỏng: xen kẽ hai sắc thép, giữa các lá có khe cách điện */
function lamCore(par, len, x, y) { const n = 9, p = .054; add(par, box(len - .04, .44, n * p - .02, .005), M.dark, x, y, 0); for (let k = 0; k < n; k++) add(par, box(len, .47, p * .72, .008), k % 2 ? M.sheetB : M.sheetA, x, y, (k - (n - 1) / 2) * p); }
/** Đồng hồ kim đặt bàn, mặt nghiêng, có ô số */
class Meter {
  constructor(par, letter, col = M.body) {
    this.o = grp(par); this.letter = letter; const W = 2.3, pr = polyShape([[-.62, 0], [.8, 0], [.8, .34], [.36, .46], [-.1, 2], [-.62, 2]]);
    const b = add(this.o, extrude(pr, W, .04).translate(0, 0, -W / 2), col); b.rotation.y = -PI / 2; this.f = grp(this.o, 0, 1.23, .19); this.f.rotation.x = -Math.atan2(.46, 1.54);
    add(this.f, box(2.12, 1.42, .06, .03), M.dark, 0, 0, .0); this.p = new Panel(1.98, 1.28, 640, dialFace); this.p.mesh.position.z = .034; this.f.add(this.p.mesh);
    this.nd = grp(this.f, 0, -.55, .06); add(this.nd, new T.Cyl(.006, .016, .96, 16).translate(0, .48, 0), new T.Basic({ color: '#e01f1f', toneMapped: false })); add(this.f, cyl(.09, .07, 24).rotateX(PI / 2), M.dark, 0, -.55, .07); 
    binding(this.o, -.62, .37, .58, 'black'); binding(this.o, .62, .37, .58, 'red'); this.tm = 0;
  }
  set(p, full, unit, v) { this.nd.rotation.z = -clamp(p, -1.08, 1.08) * 45 * D2R; const n = performance.now(); if (n - this.tm > 110 || this.u !== unit + full) { this.tm = n; this.u = unit + full; this.p.set(this.letter, full, unit, si(v, 'A')); } }
}
class Coil {
  constructor(par, kind) { // 'glass' ống trong suốt, 'spool' cuộn dây lõi nhựa, 'spool1' cuộn sơ cấp
    this.o = grp(par); this.kind = kind; const o = this.o, H = .85, gl = kind === 'glass'; this.H = H;
    add(o, box(gl ? 2.3 : 2.05, .12, 1.35, .04), kind === 'spool1' ? M.slate : gl ? M.base : M.cream, 0, .06, 0);
    if (gl) { add(o, new T.Cyl(.42, .42, 2.25, 48, 1, true).rotateZ(PI / 2), M.glass, 0, H, 0); for (const x of [-1.1, 1.1]) add(o, new T.Torus(.42, .018, 10, 48).rotateY(PI / 2), M.glass, x, H, 0); for (const x of [-.98, .98]) add(o, box(.1, .5, .62, .03), M.base, x, .3, 0); }
    else { const c = kind === 'spool1' ? M.slate : M.cream, s = new T.Shape(); s.moveTo(-.72, -.78); s.lineTo(.72, -.78); s.lineTo(.72, .72); s.lineTo(-.72, .72); s.closePath(); const h = new T.Hole(); h.absarc(0, 0, .345, 0, TAU, true); s.holes.push(h); for (const x of [-1, .84]) add(o, extrude(s, .1, .025).rotateY(PI / 2), c, x + .03, H, 0); add(o, new T.Cyl(.36, .36, 1.9, 40, 1, true).rotateZ(PI / 2), std('#232a35', 0, .7, { side: T.DSide }), 0, H, 0); }
    this.col = kind === 'spool1' ? 'I1' : 'I'; binding(o, -.82, .12, .53, 'black'); binding(o, .82, .12, .53, 'red'); this.w = grp(o); this.n = '';
  }
  /** Quấn từng vòng dây đồng thật sự (đường xoắn ốc). N lớn thì vẽ nhiều vòng, nhiều lớp hơn. Chiều dương: từ chốt phải, phía trước chạy xuống, ra chốt trái */
  wind(N) {
    const gl = this.kind === 'glass', f = clamp((N - 100) / 900, 0, 1), n = Math.round(gl ? 9 + 9 * f : 11 + 6 * Math.min(1, f * 2)), lay = gl ? 1 : 1 + (N > 350) + (N > 750), key = n + '|' + lay; if (key === this.n) return; this.n = key;
    const H = this.H, r = .036, L = 1.62, e = L / 2, r0 = (gl ? .425 : .37) + r, R = r0 + (lay - 1) * r * 1.9, hel = (R, d = 0) => new FnCurve(s => { const a = PI / 4 + TAU * n * s; return v3(e - 2 * e * s + d, H + R * Math.cos(a), R * Math.sin(a)); });
    this.w.children.slice().forEach(m => { m.geometry.dispose(); this.w.remove(m); }); for (let k = 0; k < lay; k++) add(this.w, new T.Tube(hel(r0 + k * r * 1.9, k === lay - 1 ? 0 : L / n / 2 * (k % 2 ? -1 : 1) * .5), n * 34, r, 9), M.cu);
    const A = smooth([v3(.82, .38, .53), v3(e + .02, .55, R * .8 + .1), v3(e, H + .02, R + .02), v3(e, H + R * .707, R * .707)]), B = smooth([v3(-e, H + R * .707, R * .707), v3(-e, H + .02, R + .02), v3(-e - .02, .55, R * .8 + .1), v3(-.82, .38, .53)]); this.ld ||= [0, 1].map(() => add(this.o, new T.Geo(), M.cu)); this.ld.forEach((m, k) => { m.geometry.dispose(); m.geometry = new T.Tube(k ? B : A, 50, .03, 10); });
    const h = hel(R + r); this.tr = track(new FnCurve(u => u < .03 ? A.getPoint(u / .03) : u > .97 ? B.getPoint((u - .97) / .03) : h.f((u - .03) / .94)), n * 30);
  }
}
function barMagnet(par, type) { // hai nửa đỏ N, xanh S, chữ trên mặt trên và mặt trước
  const o = grp(par), h = type === 'bar' ? 1.2 : .5, r = .2;
  if (type === 'bar') { add(o, box(h, .4, .4, .035), M.N, h / 2, 0, 0); add(o, box(h, .4, .4, .035), M.S, -h / 2, 0, 0); } else { add(o, cyl(r, h, 40).rotateZ(PI / 2), M.N, h / 2, 0, 0); add(o, cyl(r, h, 40).rotateZ(PI / 2), M.S, -h / 2, 0, 0); for (const x of [-h, h]) add(o, cyl(r + .004, .05, 40).rotateZ(PI / 2), M.steel, x, 0, 0); }
  o.lt = []; for (const [t, x] of [['N', h * .72], ['S', -h * .72]]) { const a = letterPanel(t, .34), b = letterPanel(t, .32), c = letterPanel(t, .32); a.position.set(x, r + .006, 0); a.rotation.x = -PI / 2; b.position.set(x, 0, r + .006); c.position.set(x, 0, -r - .006); c.rotation.y = PI; if (type === 'bar') o.add(a, b, c); else o.add(a); o.lt.push(a); } return o;
}
class Led { constructor(par) { this.o = grp(par); const o = this.o; add(o, box(2.1, .16, 1.4, .05), gloss('#1d5a47'), 0, .08, 0); binding(o, -.62, .16, .5, 'black'); binding(o, .62, .16, .5, 'red'); this.l = [['#ff2f2f', -.42], ['#22e05a', .42]].map(([c, x]) => { const m = new T.Phys({ color: c, roughness: .15, transparent: true, opacity: .8, emissive: c, emissiveIntensity: 0, clearcoat: 1 }); add(o, cyl(.2, .06, 28), M.steel, x, .19, -.2); add(o, cyl(.16, .28, 28), m, x, .34, -.2); add(o, new T.Sphere(.16, 28, 16), m, x, .48, -.2); const s = new T.Sprite(new T.SpriteMat({ map: glowTex(c), transparent: true, depthWrite: false, toneMapped: false })); s.position.set(x, .5, -.2); s.scale.setScalar(2.2); o.add(s); return { m, s }; }); const p = new Panel(1.9, .3, 512, (x, w, h) => { x.fillStyle = '#e8fff4'; x.font = `700 ${h * .62}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('LED ĐỎ', w * .27, h / 2); x.fillText('LED XANH', w * .74, h / 2); }, { alpha: true }); p.set(1); p.mesh.rotation.x = -PI / 2; p.mesh.position.set(0, .165, .18); o.add(p.mesh); } set(a, b) { [a, b].forEach((k, i) => { this.l[i].m.emissiveIntensity = k * 3; this.l[i].s.material.opacity = k; }); } }
const _gt = {}; function glowTex(c) { if (_gt[c]) return _gt[c]; const q = document.createElement('canvas'); q.width = q.height = 128; const x = q.getContext('2d'), r = x.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, c); r.addColorStop(.35, c + '88'); r.addColorStop(1, c + '00'); x.fillStyle = r; x.fillRect(0, 0, 128, 128); const t = new T.CanvasTex(q); t.colorSpace = T.SRGB; return _gt[c] = t; }
class Supply {
  constructor(par) { this.o = grp(par); const o = this.o; add(o, box(2.9, 1.35, 1.3, .07), M.body, 0, .72, 0); add(o, box(2.7, .06, 1.1, .02), M.dark, 0, .04, 0); const h = smooth([v3(-.6, 1.38, 0), v3(-.55, 1.68, 0), v3(0, 1.72, 0), v3(.55, 1.68, 0), v3(.6, 1.38, 0)]); add(o, new T.Tube(h, 30, .05, 10), M.steel);
    this.p = new Panel(2.8, 1.25, 896, (x, w, h, U, ac, pol) => { x.fillStyle = '#eef1f2'; x.fillRect(0, 0, w, h); x.fillStyle = '#0d2019'; x.beginPath(); x.roundRect(w * .05, h * .1, w * .42, h * .36, 14); x.fill(); x.fillStyle = '#76ffb0'; x.font = `700 ${h * .27}px Consolas,"Courier New",monospace`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(U + ' V', w * .26, h * .29); x.fillStyle = '#1a2530'; x.font = `800 ${h * .085}px ${FONT}`; x.fillText('NGUỒN ĐIỆN', w * .78, h * .12); for (let k = 0; k <= 12; k++) { const t = (-225 + 22.5 * k) * D2R; x.lineWidth = 4; x.strokeStyle = '#1a2530'; x.beginPath(); x.moveTo(w * .78 + Math.cos(t) * h * .31, h * .55 + Math.sin(t) * h * .31); x.lineTo(w * .78 + Math.cos(t) * h * .36, h * .55 + Math.sin(t) * h * .36); x.stroke(); } x.font = `800 ${h * .11}px ${FONT}`; x.fillStyle = ac === 'true' || ac === true ? '#8896a0' : '#c81e1e'; x.fillText('DC', w * .44, h * .9); x.fillStyle = ac === true ? '#c81e1e' : '#8896a0'; x.fillText('AC', w * .57, h * .9); x.fillStyle = '#1a2530'; x.font = `800 ${h * .15}px ${FONT}`; x.fillText(ac ? '~' : pol > 0 ? '−' : '+', w * .1, h * .57); x.fillText(ac ? '~' : pol > 0 ? '+' : '−', w * .29, h * .57); }); this.p.mesh.position.set(0, .73, .656); o.add(this.p.mesh);
    this.k = grp(o, .78, .66, .66); add(this.k, cyl(.3, .16, 40).rotateX(PI / 2), M.dark, 0, 0, .08); add(this.k, cyl(.25, .12, 40).rotateX(PI / 2), M.steel, 0, 0, .2); add(this.k, box(.05, .2, .03, .01), M.red, 0, .13, .265); add(o, box(.42, .15, .06, .03), M.dark, .02, .43, .67); this.s = add(o, box(.17, .13, .12, .03), M.white, -.08, .43, .7);
    add(o, box(1, .12, .34, .03), M.body, -.85, .13, .82); binding(o, -1.12, .19, .84, 'black'); binding(o, -.58, .19, .84, 'red'); }
  set(U, ac, pol, max = 12) { this.p.set(fmt(U, max > 12 ? 0 : 1), ac, pol); this.k.rotation.z = -(-135 + 270 * U / max) * D2R; this.s.position.x = ac ? .12 : -.08; }
}
class Knife { constructor(par) { this.o = grp(par); const o = this.o; add(o, box(1.9, .16, .8, .05), M.base, 0, .08, 0); for (const x of [-.42, .42]) add(o, box(.14, .26, .2, .03), M.brass, x, .28, -.1); this.b = grp(o, -.42, .34, -.1); add(this.b, box(1.05, .05, .1, .02), M.brass, .5, 0, 0); add(this.b, cyl(.08, .42, 20).rotateZ(PI / 2), M.red, 1.2, 0, 0); binding(o, -.78, .16, .2, 'red'); binding(o, .78, .16, .2, 'black'); } set(t) { this.b.rotation.z = lerp(58, 1, t) * D2R; } }
class Rheo { constructor(par) { this.o = grp(par); const o = this.o; add(o, box(2.6, .12, .9, .04), M.base, 0, .06, 0); for (const x of [-1.05, 1.05]) add(o, box(.12, .85, .6, .04), M.dark, x, .48, -.1); add(o, cyl(.2, 2, 32).rotateZ(PI / 2), M.ceramic, 0, .45, -.1); const n = 46, c = new FnCurve(t => v3(-.92 + 1.84 * t, .45 + .215 * Math.cos(TAU * n * t), -.1 + .215 * Math.sin(TAU * n * t))); add(o, new T.Tube(c, n * 12, .016, 5), M.ni); add(o, cyl(.04, 2.1, 16).rotateZ(PI / 2), M.steel, 0, .82, -.1); this.s = grp(o, 0, .82, -.1); add(this.s, box(.42, .26, .34, .05), M.red, 0, .05, 0); add(this.s, box(.08, .2, .05, .01), M.brass, 0, -.14, 0); binding(o, -1.15, .12, .28, 'black'); binding(o, 1.15, .12, .28, 'red'); } set(f) { this.s.position.x = -.78 + 1.56 * f; } }
/** Bóng đèn sợi đốt (dựng theo mô hình máy phát điện cũ) */
class Bulb {
  constructor(par, k = 1, bare = false) { this.o = grp(par); const o = grp(this.o); o.scale.setScalar(k); this.in = o; if (!bare) add(o, box(.95, .14, .8, .05), M.base, 0, .07, 0); add(o, cyl(.16, .3, 28), M.brass, 0, .3, 0); for (const y of [.24, .31, .38]) add(o, new T.Torus(.16, .018, 8, 30).rotateX(PI / 2 + .08), M.brass, 0, y, 0);
    const pf = [[.12, .4], [.15, .5], [.24, .64], [.33, .8], [.36, .95], [.33, 1.1], [.23, 1.23], [.1, 1.29], [.001, 1.305]], pc = smooth(pf.map(([x, y]) => v3(x, y))), pv = pc.getPoints(70).map(q => new T.V2(Math.max(.001, q.x), q.y)); this.gm = new T.Phys({ color: '#fff', transparent: true, opacity: .32, roughness: .06, depthWrite: false, side: T.DSide, emissive: '#ffc640', emissiveIntensity: 0 }); add(o, new T.Lathe(pv, 96), this.gm); this.fm = new T.Basic({ color: '#5a4030', toneMapped: false }); add(o, new T.Tube(smooth([v3(-.05, .42, 0), v3(-.14, .84, 0), v3(-.05, .93, 0), v3(0, .85, 0), v3(.05, .93, 0), v3(.14, .84, 0), v3(.05, .42, 0)]), 60, .013, 6), this.fm);
    this.gl = new T.Sprite(new T.SpriteMat({ map: glowTex('#ffd45a'), transparent: true, depthWrite: false, toneMapped: false })); this.gl.position.y = .92; o.add(this.gl); this.pt = new T.Point('#ffc65c', 0, 6, 1.6); this.pt.position.y = .95; o.add(this.pt); if (!bare) { binding(o, -.34, .14, .28, 'black'); binding(o, .34, .14, .28, 'red'); } }
  set(b, burnt) { this.fm.color.setRGB(.35 + 5 * b, .2 + 3.6 * b, .08 + 1.6 * b); this.gl.material.opacity = Math.min(1, b); this.gl.scale.setScalar(1.6 + 1.4 * b); this.gm.emissiveIntensity = .7 * b; this.gm.color.set(burnt ? '#1a1512' : '#ffffff'); this.gm.opacity = burnt ? .85 : .3 + .25 * b; this.pt.intensity = 5 * b; }
}

/** Dây nối tự do: hai đầu cắm được vào bất kì chốt nào, hoặc nằm rời trên bàn */
class FreeWire extends Wire {
  constructor(root, col, a = null, b = null) { const q = grp(root); super(q, M[col], null, false); this.par = q; this.col = col; this.at = [a, b]; this.home = [a, b]; this.on = [!!a, !!b]; this.k = [a ? 1 : 0, b ? 1 : 0]; this.loose = [v3(), v3()]; this.ph = 0; this.Is = 0; this.I = 0; this.free = true; }
  plug(i, t) { this.at[i] = t; this.on[i] = !!t; if (t) this.home[i] = t; }
}

/* ============================================================
   3. KHUNG NHÌN: một camera cố định, tự canh vừa màn hình
   ============================================================ */
const View = {
  ok: false, w: 1, h: 1, half: 14,
  /** 2D: ống kính rất hẹp đặt thật xa nên hình gần như phẳng, không đổ bóng */
  flat(v) { this.half = v ? 1.5 : 14; this.sun.castShadow = !v; },
  init(cv) {
    try { this.r = new T.Renderer({ canvas: cv, antialias: true, alpha: true }); } catch (e) { return false; }
    this.r.toneMapping = T.Tone; this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.SoftShadow; const s = this.s = new T.Scene(); s.environment = T.env(this.r); this.cam = new T.PCam(28, 1, .5, 120);
    const L = this.sun = new T.Dir('#fff6ea', 2.2); L.position.set(-4, 13, 7); L.castShadow = true; L.shadow.mapSize.set(4096, 4096); Object.assign(L.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 34 }); L.shadow.bias = -5e-4; L.shadow.normalBias = .025; s.add(L); const f = new T.Dir('#bfdcff', .9); f.position.set(6, 4, -7); s.add(f);
    this.floor = new T.Mesh(new T.Plane(60, 60).rotateX(-PI / 2), new T.ShadowMat({ opacity: .3 })); this.floor.receiveShadow = true; s.add(this.floor); this.grid = new T.Mesh(new T.Plane(24, 24).rotateX(-PI / 2), new T.Basic({ transparent: true, depthWrite: false, toneMapped: false })); s.add(this.grid); return this.ok = true;
  },
  theme(d) { skin(d); const Z = 2048, c = document.createElement('canvas'); c.width = c.height = Z; const x = c.getContext('2d'); x.strokeStyle = C.grid; for (let k = 0; k <= 48; k++) { const p = k * Z / 48; x.globalAlpha = (k % 2 ? .09 : .24) * (d ? 1 : 1.25); x.lineWidth = k % 2 ? 1 : 1.5; x.beginPath(); x.moveTo(p, 0); x.lineTo(p, Z); x.moveTo(0, p); x.lineTo(Z, p); x.stroke(); } x.globalAlpha = 1; x.globalCompositeOperation = 'destination-in'; const q = x.createRadialGradient(Z / 2, Z / 2, Z * .1, Z / 2, Z / 2, Z * .49); q.addColorStop(0, '#000'); q.addColorStop(1, 'transparent'); x.fillStyle = q; x.fillRect(0, 0, Z, Z); const t = new T.CanvasTex(c); t.colorSpace = T.SRGB; t.anisotropy = 16; this.grid.material.map?.dispose(); this.grid.material.map = t; this.grid.material.needsUpdate = true; this.s.environmentIntensity = d ? .5 : .75; this.r.toneMappingExposure = d ? .95 : 1.05; this.floor.material.opacity = d ? .42 : .24; },
  size(w, h, dpr) { this.w = w; this.h = h; this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); },
  /** Đặt camera sao cho mọi điểm mốc của cảnh nằm gọn trong vùng trống m = {t,r,b,l} */
  fit(sc, m) {
    const { yaw, pitch } = sc, P = sc.fitPts(), D = v3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), R = v3(Math.cos(yaw), 0, -Math.sin(yaw)), U = D.clone().cross(R), c = P.reduce((a, b) => a.add(b), v3()).multiplyScalar(1 / P.length), f = this.h / 2 / Math.tan(this.half * D2R), aw = this.w - m.l - m.r, ah = this.h - m.t - m.b;
    const bb = d => { let a = 1e9, b = -1e9, e = 1e9, h = -1e9; for (const p of P) { const q = p.clone().sub(c), z = d - q.dot(D), x = q.dot(R) / z * f, y = q.dot(U) / z * f; if (z < .5) return null; a = Math.min(a, x); b = Math.max(b, x); e = Math.min(e, y); h = Math.max(h, y); } return [a, b, e, h]; };
    let lo = 4, hi = 1500; for (let k = 0; k < 36; k++) { const d = (lo + hi) / 2, q = bb(d); q && q[1] - q[0] <= aw && q[3] - q[2] <= ah ? hi = d : lo = d; } const q = bb(hi) || [0, 0, 0, 0];
    this.cam.fov = this.half * 2; this.cam.near = Math.max(.5, hi - 45); this.cam.far = hi + 70; this.cam.aspect = this.w / this.h; this.cam.position.copy(c).addScaledVector(D, hi); this.cam.up.set(0, 1, 0); this.cam.lookAt(c); this.cam.setViewOffset(this.w, this.h, (q[0] + q[1]) / 2 - (m.l - m.r) / 2, -(q[2] + q[3]) / 2 - (m.t - m.b) / 2, this.w, this.h); this.cam.updateMatrixWorld(); this.D = D; this.px = f / hi;
  },
  p(v) { const q = _p.copy(v).project(this.cam); return { x: (q.x + 1) / 2 * this.w, y: (1 - q.y) / 2 * this.h }; },
  ray(x, y) { const o = this.cam.position.clone(), d = v3(x / this.w * 2 - 1, 1 - y / this.h * 2, .5).unproject(this.cam).sub(o).normalize(); return { o, d }; },
  /** Giao với mặt phẳng qua q, pháp tuyến n */
  hit(p, q, n) { const { o, d } = this.ray(p.x, p.y), k = d.dot(n); return Math.abs(k) < 1e-4 ? null : o.addScaledVector(d, q.clone().sub(o).dot(n) / k); },
  /** Giao với hộp [min,max] trong hệ toạ độ gốc c, quay a quanh trục đứng */
  box(r, c, b, e, ang = 0) { const co = Math.cos(ang), sn = Math.sin(ang), rot = v => [v.x * co + v.z * sn, v.y, -v.x * sn + v.z * co], o = rot(r.o.clone().sub(c)), d = rot(r.d); let t0 = 0, t1 = 1e9; for (let k = 0; k < 3; k++) { if (Math.abs(d[k]) < 1e-7) { if (o[k] < b[k] || o[k] > e[k]) return null; continue; } let u = (b[k] - o[k]) / d[k], v = (e[k] - o[k]) / d[k]; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return null; } return t0; }
};

const vec = (s, c = '') => `<span class="v ${c}">${s}</span>`, it = s => `<span class="m">${s}</span>`;
const Bc = `<span class="v cC">B</span><sub class="cC">c</sub>`, B_ = vec('B', 'cB'), Phi = it('Φ'), ec_ = it('e') + '<sub>c</sub>', ic_ = it('i') + '<sub>c</sub>';
/** Khung chung cho mọi thí nghiệm */
class Scene {
  constructor() { this.layers = {}; this.done = new Set(); this.hist = []; this.t = 0; this.W = 1080; this.H = 520; this.por = false; this.touched = false; this.rows = []; this.yaw = this.yaw0 = -16 * D2R; this.pitch = this.pit0 = 39 * D2R; this.floorY = 0; this.wires = []; this.root = new T.Group(); this.root.visible = false; View.s.add(this.root); }
  resize() { this.por = View.w < View.h * .92; }
  push(a, b) { this.hist.push([this.t, a, b]); while (this.hist.length && this.hist[0][0] < this.t - 8.2) this.hist.shift(); }
  on(k) { return this.layers[k].on; }
  hover() { return null; }
  /** Góc nhìn cho chế độ 2D: bàn thí nghiệm nhìn từ trên, còn lại nhìn chính diện */
  view() { if (this.mode === App.d2) return; this.mode = App.d2; this.lk = this.rk = this.fk = this.xk = null; if (App.d2) { this.yaw = 0; this.pitch = { flux: 0, gen: .34, trafo: .5 }[this.id] ?? 1.5605; } else { this.yaw = this.yaw0; this.pitch = this.pit0; } }
  /** Đi lại dây khi thiết bị đổi chỗ; dây trượt êm sang đường mới. L: [{w, E:[đầu a, đầu b]}] */
  wireUp(L, rects, dt, lim) {
    L = L.filter(q => q.w.vis); if (!L.length) return; const G = L.map(({ w, E }) => E.map((e, i) => e.p.clone().addScaledVector(e.d, w.on[i] ? e.r || .5 : 1.12))), key = [...G.flat().flatMap(p => [p.x, p.z]), ...rects.flat()].map(x => x.toFixed(1)).join();
    if (key !== this.rk && !(this.t - this.rt < .07)) { this.rk = key; this.rt = this.t; route(G, rects, lim).forEach((r, k) => { const w = L[k].w; w.goal = r; w.mid ||= r.map(p => p.clone()); }); this.cross = route.cross; }
    const f = 1 - Math.exp(-dt / .07); for (const { w, E } of L) { if (w.goal) w.mid.forEach((p, q) => p.lerp(w.goal[q], f)); w.update(E[0], E[1], 0, dt, w.mid); }
  }
  /** Vòng nhấp nháy gợi ý chỗ có thể kéo, tắt sau lần chạm đầu tiên */
  tip(q, s) { if (this.touched) return; const k = (performance.now() / 1400) % 1; g.globalAlpha = 1 - k; g.strokeStyle = C.ink; g.lineWidth = 3; g.beginPath(); g.arc(q.x, q.y, 9 + 17 * k, 0, TAU); g.stroke(); g.globalAlpha = 1; }
  /** Nhãn có đường dẫn tới bộ phận */
  tag(s, p, dx, dy) { const q = View.p(p), k = View.px / 62, sm = View.w < 560, hw = s.length * (sm ? 3.3 : 3.9) + (sm ? 24 : 34), x = clamp(q.x + dx * k, hw, View.w - hw), y = Math.max(58, q.y + dy * k); g.strokeStyle = C.ink; g.globalAlpha = .75; g.lineWidth = 1.3; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(x, y); g.stroke(); g.globalAlpha = 1; g.fillStyle = C.ink; g.beginPath(); g.arc(q.x, q.y, 2.6, 0, TAU); g.fill(); text(s, x, y + (dy < 0 ? -9 : 9), View.w < 560 ? 11.5 : 13.5); }
  /* Nút tháo, lắp ở mỗi đầu dây */
  plugs() { const o = []; for (const w of this.wires) if (w.vis && w.tip) for (const i of [0, 1]) if (!w.fix?.[i]) { const q = View.p(w.btn[i]); o.push({ w, i, x: q.x, y: q.y }); } return o; }
  /** Nút tròn mặt trắng, viền màu, kí hiệu xanh đen */
  knobBtn(x, y, r, ring, draw) { g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.arc(x, y + 1.6, r + .8, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.strokeStyle = ring; g.lineWidth = r * .26; g.beginPath(); g.arc(x, y, r * .87, 0, TAU); g.stroke(); g.strokeStyle = g.fillStyle = '#1b2542'; g.lineWidth = r * .2; g.lineCap = g.lineJoin = 'round'; g.beginPath(); draw(r); g.stroke(); }
  drawPlugs() { if (!App.plug) return; const r = View.w < 560 ? 9 : 10.5; for (const { w, i, x, y } of this.plugs()) this.knobBtn(x, y, r, w.on[i] ? '#25a25a' : '#e2442f', r => { if (w.on[i]) { g.moveTo(x - r * .38, y + r * .02); g.lineTo(x - r * .08, y + r * .32); g.lineTo(x + r * .4, y - r * .28); } else { g.moveTo(x - r * .4, y); g.lineTo(x + r * .4, y); g.moveTo(x, y - r * .4); g.lineTo(x, y + r * .4); } }); }
  pickPlug(p, tch) { if (!App.plug) return null; let b = null, d = tch ? 19 : 14; for (const q of this.plugs()) { const l = Math.hypot(p.x - q.x, p.y - q.y); if (l < d) { d = l; b = q; } } if (b && d > 9 && this.pick?.(p)?.k === 'magnet') return null; return b; }
  setPlug(q) { q.w.on[q.i] = !q.w.on[q.i]; this.touched = true; Snd.plug(q.w.on[q.i]); toast(q.w.on[q.i] ? 'Đã lắp dây vào thiết bị' : 'Đã tháo dây khỏi thiết bị'); }
  allPlugs(v) { for (const w of this.wires) for (const i of [0, 1]) if (!w.fix?.[i]) w.on[i] = v; Snd.plug(v); }
  get wired() { return this.wires.filter(w => w.vis).every(w => w.on[0] && w.on[1]); }
}

/* ---------- 3.1 Từ thông ---------- */
class FluxScene extends Scene {
  constructor() {
    super(); this.id = 'flux';
    this.layers = { B: { c: 'B', t: 'Từ trường, vectơ B', on: true }, n: { c: 'n', t: 'Vectơ pháp tuyến n', on: true }, a: { c: 'a', t: 'Góc α', on: true }, hit: { c: 'B', t: 'Giao điểm với khung', on: true } };
    this.missions = [['Đặt khung dây để Φ đạt giá trị dương lớn nhất', () => Math.cos(this.a) > .9985], ['Đặt khung dây để Φ = 0 (không đường sức nào xuyên qua)', () => Math.abs(Math.cos(this.a)) < .01], ['Làm cho Φ mang giá trị âm', () => Math.cos(this.a) < -.05], ['Chỉnh B, S, N hoặc α để Φ = 10 mWb (sai số 0,1 mWb)', () => Math.abs(this.phi - .01) < 1e-4]];
    this.build(); this.reset();
  }
  reset() { this.B = .2; this.S = .05; this.N = 1; this.a = 40 * D2R; this.beta = 0; this.shape = 'tron'; this.spin = false; }
  get phi() { return PhysicsEngine.flux(this.B, this.S, this.a, this.N); }
  setA(a) { this.a = ((a % TAU) + TAU) % TAU; }
  step(dt) { this.t += dt; if (this.spin) this.setA(this.a + dt * .7); }
  size() { return this.shape === 'tron' ? Math.sqrt(this.S / PI) * 100 : Math.sqrt(this.S) * 50; }
  build() { const r = this.root; this.ln = new Lines(r, 520); this.lp = grp(r); this.dm = new T.Basic({ color: '#fff', transparent: true, side: T.DSide, toneMapped: false, depthWrite: false }); this.disc = new T.Mesh(new T.Geo(), this.dm); this.disc.renderOrder = 4; this.lp.add(this.disc); this.rg = grp(this.lp); this.dots = new T.Inst(new T.Sphere(.085, 14, 10), new T.Basic({ color: '#fff', toneMapped: false, transparent: true }), 200); this.dots.frustumCulled = false; this.dots.renderOrder = 6; r.add(this.dots); this.aB = new Arr(r, .065); this.aN = new Arr(r, .065); this.yaw = this.yaw0 = 30 * D2R; this.pitch = this.pit0 = 17 * D2R; this.floorY = null; }
  fitPts() { const x = this.por ? 4.3 : 5.6, y = 4.35; return [v3(-x, 0, 0), v3(x, 0, 0), v3(0, y, 0), v3(0, -y, 0)]; }
  shapeGeo() {
    const R = this.size() / 5, n = this.N < 2 ? 1 : Math.round(3 + 21 * (this.N - 1) / 199), key = [R.toFixed(3), n, this.shape].join(); if (key === this.sk) return; this.sk = key; this.rg.children.slice().forEach(m => { m.geometry.dispose(); this.rg.remove(m); }); this.disc.geometry.dispose();
    const rr = n > 1 ? .034 : .055, sq = (Q) => { const c = .16, p = []; for (const [a, b, s] of [[Q - c, Q - c, 0], [c - Q, Q - c, 1], [c - Q, c - Q, 2], [Q - c, c - Q, 3]]) for (let k = 0; k <= 5; k++) { const t = (s + k / 5) * PI / 2; p.push(v3(0, b + c * Math.sin(t), a + c * Math.cos(t))); } return new T.Catmull(p, true, 'centripetal'); }; this.disc.geometry = this.shape === 'tron' ? new T.Circle(R, 128).rotateY(PI / 2) : new T.Plane(2 * R, 2 * R).rotateY(PI / 2);
    // nhiều vòng: bó sợi mảnh, dày dần theo N
    const col = Math.min(4, n); for (let k = 0; k < n; k++) { const Q = R + Math.floor(k / col) * rr * 2.1; add(this.rg, this.shape === 'tron' ? new T.Torus(Q, rr, 14, 160).rotateY(PI / 2) : new T.Tube(sq(Q), 260, rr, 12, true), M.cu, (k % col - (Math.min(col, n) - 1) / 2) * rr * 2, 0, 0); }
  }
  sync() {
    this.shapeGeo(); const { a, beta: be } = this, th = a + be, u = v3(Math.cos(be), Math.sin(be), 0), v = v3(-u.y, u.x, 0), n = v3(Math.cos(th), Math.sin(th), 0), e = v3(-n.y, n.x, 0), R = this.size() / 5, k = Math.cos(a); this.lp.rotation.z = th;
    const zero = Math.abs(k) < .01; this.dm.color.set(zero ? '#9fb0bd' : k > 0 ? C.pos : C.neg); this.dm.opacity = zero ? .1 : .07 + .15 * Math.abs(k);
    // từ trường đều phủ kín vùng không gian đang nhìn thấy
    const key = [this.B, a, be, R, this.shape, C.B, this.por, this.on('B'), App.d2].join(); if (key !== this.lk) { this.lk = key; const f = this.B / .5, sp = lerp(1.5, .78, f), L = [], H = [], X = 24, D = App.d2 ? 0 : 6; if (f > 0) for (let i = -16; i <= 16; i++) for (let j = -D; j <= D; j++) { const y = i * sp, w = j * sp * 1.15; if (Math.abs(y) > 10 || Math.abs(w) > 5.6) continue; const nv = n.dot(v) * y; let ok = false; if (Math.abs(k) > .02) { const t = -nv / k, p = u.clone().multiplyScalar(t).addScaledVector(v, y); p.z = w; const h = p.dot(e); ok = Math.abs(t) < X && (this.shape === 'tron' ? h * h + w * w < R * R : Math.abs(h) < R && Math.abs(w) < R); if (ok) H.push(p); } const c = v.clone().multiplyScalar(y); c.z = w; L.push([c.clone().addScaledVector(u, -X), c.clone().addScaledVector(u, X), ok]); } this.ln.set(this.on('B') ? L : [], C.L, .016 + .008 * f, [.43, .61]); this.H_ = H; H.forEach((p, q) => this.dots.setMatrixAt(q, _m.makeTranslation(p.x, p.y, p.z))); this.dots.count = H.length; this.dots.instanceMatrix.needsUpdate = true; }
    this.dots.visible = this.on('hit') && this.on('B') && this.dots.count > 0; this.dots.material.color.set(C.L);
    this.tn = n.clone().multiplyScalar(3.5); this.tb = u.clone().multiplyScalar(3.5); this.on('B') && this.B > 0 ? this.aB.set(v3(), this.tb, C.B) : this.aB.hide(); this.on('n') ? this.aN.set(v3(), this.tn, C.n) : this.aN.hide();
  }
  over() {
    const { a, beta: be } = this, P = (t, r) => View.p(v3(Math.cos(t) * r, Math.sin(t) * r, 0));
    if (this.on('a')) { const o = P(0, 0), m = Math.max(2, Math.ceil(a / .06)); const path = () => { for (let i = 0; i <= m; i++) { const q = P(be + a * i / m, 1.25); i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); } }; g.beginPath(); path(); g.lineTo(o.x, o.y); g.closePath(); g.globalAlpha = .25; g.fillStyle = C.a; g.fill(); g.globalAlpha = 1; g.beginPath(); path(); g.strokeStyle = C.halo; g.lineWidth = 6; g.stroke(); g.strokeStyle = C.a; g.lineWidth = 3; g.stroke(); const q = P(be + a / 2, 2); text('α = ' + fmt(a / D2R, 0) + '°', q.x, q.y, 19, C.a); }
    if (this.on('B') && this.B > 0) { const q = P(be, 3.95); vlabel('B', q.x, q.y, C.B, 32); } if (this.on('n')) { const q = P(be + a, 3.95); vlabel('n', q.x, q.y, C.n, 32); } this.tip(View.p(this.tn), 'Kéo để xoay khung');
  }
  angAt(p) { const h = View.hit(p, v3(), v3(0, 0, 1)); return h ? Math.atan2(h.y, h.x) : 0; }
  pick(p) { if (!this.tn) return null; const n = View.p(this.tn), b = View.p(this.tb), o = View.p(v3()), D = q => Math.hypot(p.x - q.x, p.y - q.y); if (D(n) < 30) return 'loop'; if (D(b) < 30) return 'src'; return D(o) < View.px * Math.max(2, this.size() / 5) * 1.1 ? 'loop' : null; }
  hover(p) { return this.pick(p) ? 'grab' : null; }
  down(p) { const k = this.pick(p); if (!k) return null; this.touched = true; this.spin = false; let l = this.angAt(p); return { move: q => { const n = this.angAt(q), d = Math.atan2(Math.sin(n - l), Math.cos(n - l)); l = n; if (k === 'loop') this.setA(this.a + d); else { this.beta += d; this.setA(this.a - d); } } }; }
  controls() {
    const s = this; return [
      { t: 'r', l: 'Cảm ứng từ ' + it('B'), u: 'T', min: 0, max: .5, step: .01, d: 2, get: () => s.B, set: v => s.B = v },
      { t: 'r', l: 'Diện tích khung ' + it('S'), u: 'm²', min: .01, max: .07, step: .001, d: 3, get: () => s.S, set: v => s.S = v },
      { t: 'r', l: 'Số vòng dây ' + it('N'), u: 'vòng', min: 1, max: 200, step: 1, d: 0, get: () => s.N, set: v => s.N = v },
      { t: 'r', l: 'Góc ' + it('α'), u: '°', min: 0, max: 360, step: 1, d: 0, get: () => s.a / D2R, set: v => { s.spin = false; s.a = v * D2R; } },
      { t: 's', l: 'Hình dạng khung', o: [['tron', 'Tròn'], ['vuong', 'Vuông']], get: () => s.shape, set: v => s.shape = v },
      { t: 's', l: 'Đặt nhanh góc α', o: [0, 60, 90, 120, 180].map(x => [x, x + '°']), get: () => Math.round(s.a / D2R), set: v => { s.spin = false; s.a = v * D2R; } },
      { t: 'b', o: [{ l: () => s.spin ? 'Dừng quay' : 'Tự quay', on: () => s.spin, f: () => { s.spin = !s.spin; s.touched = true; }, hot: 1 }, { l: () => 'Đặt lại', f: () => s.reset() }] }];
  }
  gauge() { const m = this.N * .5 * .07, k = Math.cos(this.a) * (this.B * this.S * this.N) / m; return { k, max: m, c: k >= 0 ? C.pos : C.neg }; }
  formula() { return `${Phi} = ${it('N·B·S·')}cos${it('α')} = ${this.N} × ${fmt(this.B)} × ${fmt(this.S, 3)} × cos ${fmt(this.a / D2R, 0)}° = <b class="${this.phi < -1e-9 ? 'dn' : 'up'}">${si(this.phi, 'Wb')}</b>`; }
  reads() { return [[Phi, si(this.phi, 'Wb'), 'Từ thông'], [it('α'), fmt(this.a / D2R, 0) + '°', 'Góc giữa vectơ pháp tuyến n và B'], ['cos' + it('α'), fmt(Math.cos(this.a), 3), 'Cos của góc α']]; }
  hint() {
    const k = Math.cos(this.a); if (this.B < 1e-6) return `Không có từ trường nên ${Phi} = 0.`;
    if (Math.abs(k) < .01) return `${vec('n')} vuông góc với ${B_}, mặt khung song song với đường sức: không có đường sức xuyên qua khung → ${Phi} = 0.`;
    if (k > .9985) return `${vec('n')} cùng chiều ${B_}, mặt khung vuông góc với đường sức → ${Phi} lớn nhất.`;
    if (k < -.9985) return `${vec('n')} ngược chiều ${B_} → ${Phi} âm, độ lớn đạt cực đại.`;
    return k > 0 ? `${it('α')} nhọn → cos${it('α')} > 0 → ${Phi} dương. ${it('α')} càng gần 90° thì càng ít đường sức xuyên qua khung.` : `${it('α')} tù → cos${it('α')} < 0 → ${Phi} âm: đường sức đi vào từ mặt trước của khung (mặt mà ${vec('n')} đi ra).`;
  }
  plot() { return { kind: 'curve', x: this.a / D2R, y: this.phi, amp: this.N * this.B * this.S, f: x => this.N * this.B * this.S * Math.cos(x * D2R) }; }
  record() { return { 'N': this.N, 'B (T)': fmt(this.B), 'S (m²)': fmt(this.S, 3), 'α (°)': fmt(this.a / D2R, 0), 'Φ (mWb)': fmt(this.phi * 1e3) }; }
  notes() { return ['Từ trường đều phủ kín vùng không gian hiển thị. Φ = N·B·S·cosα; với N = 1 ta có công thức cho một vòng dây.', 'Số đường sức vẽ ra chỉ mang tính biểu diễn: B càng lớn thì vẽ càng dày.', 'Chiều pháp tuyến do ta tự chọn; đổi chiều pháp tuyến thì Φ đổi dấu.']; }
}

/* ---------- 3.2 Bàn thí nghiệm: nam châm, cuộn dây, nguồn, điện kế ---------- */
const PX = 2000; // 2000 px = 1 m (20 px = 1 cm)
const TRAY = [['bar', 'Nam châm thẳng'], ['neo', 'Nam châm đất hiếm'], ['glass', 'Ống dây'], ['spool', 'Cuộn dây 2'], ['g', 'Điện kế G'], ['led', 'Đèn LED'], ['coil1', 'Cuộn dây 1'], ['core', 'Lõi sắt non'], ['supply', 'Nguồn điện'], ['sw', 'Khoá K'], ['rheo', 'Biến trở']];
class BenchScene extends Scene {
  constructor(id) {
    super(); this.id = id; this.poly = new Map();
    this.layers = { lines: { c: 'L', t: 'Đường sức từ', on: true }, B: { c: 'B', t: 'Vectơ B', on: true }, dB: { c: 'dB', t: 'Độ biến thiên ΔB', on: true }, Bc: { c: 'Bc', t: 'Cảm ứng từ cảm ứng Bc', on: true }, I: { c: 'I', t: 'Dòng điện cảm ứng Ic', on: true }, lb: { c: 'mute', t: 'Tên thiết bị', on: false } };
    this.der = new FluxDerivative(); this.nd = new Needle(); this.der1 = new FluxDerivative(); this.build(); this.reset();
    const still = () => Math.abs(this.i) < .012 * this.range;
    const L = this.nd, R = ['Làm kim điện kế lệch sang phải', () => this.has('g') && L.p > .12], Le = ['Làm kim điện kế lệch sang trái', () => this.has('g') && L.p < -.12];
    this.missions = {
      tn1: [R, Le, ['Để nam châm nằm yên trong lòng ống dây: Φ lớn nhưng kim vẫn chỉ 0', () => this.hold(still() && !this.auto && Math.abs(this.phi) > .5 * (this.mag().phi || 1), 1)], ['Giữ yên nam châm, kéo ống dây mà vẫn tạo được dòng điện', () => this.dragging === 'coil' && Math.abs(L.p) > .12], ['Rút nam châm ra, đảo cực rồi đưa vào lại', () => this.flipped && Math.abs(L.p) > .12 && Math.abs(this.item.magnet.x - this.item.coil.x) < 200]],
      tn2: [['Đóng khoá K: quan sát kim lệch rồi trở về 0', () => this.lastSw === 1 && Math.abs(L.p) > .08], ['Ngắt khoá K: kim lệch theo chiều ngược lại', () => this.lastSw === -1 && Math.abs(L.p) > .08], ['Khoá K đóng, dòng điện I₁ không đổi: kim chỉ 0', () => this.hold(this.I1 && Math.abs(this.I1) > .1 && still() && !this.ac, 1.2)], ['Kéo con chạy biến trở để tạo dòng điện cảm ứng', () => this.dragging === 'rheo' && Math.abs(L.p) > .04], ['Rút lõi sắt ra, chọn thang ±30 µA: dòng cảm ứng yếu đi bao nhiêu lần?', () => !this.item.core.on && this.lastSw && Math.abs(this.i) > 1e-6]],
      free: [['Dùng hai sợi dây lắp một mạch kín có dòng điện cảm ứng', () => this.closed() && Math.abs(this.i) > .02 * this.range], ['Tạo dòng điện cảm ứng mà không cần nam châm vĩnh cửu', () => !this.item.magnet.on && this.closed() && Math.abs(this.i) > .02 * this.range], ['Làm đèn LED loé sáng (cần suất điện động trên 1,8 V)', () => this.has('led') && Math.abs(this.i) > 1e-4], ['Dùng cả lõi sắt và nguồn AC để kim dao động liên tục', () => this.item.core.on && this.ac && Math.abs(this.i) > .02 * this.range]]
    }[id];
  }
  /** Trả về true khi điều kiện giữ liên tục đủ s giây */
  hold(ok, s) { if (!ok) { this.h0 = this.t; return false; } return this.t - (this.h0 ?? this.t) > s; }
  reset() {
    this.select?.(null); this.hot = null; const on = { tn1: ['magnet', 'coil', 'ind'], tn2: ['coil', 'ind', 'coil1', 'core', 'supply', 'sw', 'rheo'], free: [] }[this.id];
    this.item = {}; for (const k of ['magnet', 'coil', 'ind', 'coil1', 'core', 'supply', 'sw', 'rheo']) this.item[k] = { on: on.includes(k), x: 0, y: 0 };
    Object.assign(this.item.magnet, { type: 'bar', ang: PI, B: .5 }); this.item.coil.type = this.id === 'tn2' ? 'spool' : 'glass'; this.item.ind.type = 'g';
    this.N = 600; this.R = 50; this.range = this.id === 'tn2' ? 1.5e-3 : 3e-3; this.N1 = 400; this.U = 6; this.ac = false; this.pol = 1; this.f = .4; this.k = 0; this.kp = 0; this.I1 = 0;
    this.auto = false; this.mix = 0; this.freq = .25; this.who = 'magnet'; this.act = null; this.target = {}; this.dragging = null; this.flipped = false; this.lastSw = 0;
    this.phi = this.dphi = this.e = this.i = this.Bm = 0; this.pk = { i: 0, e: 0 }; this.Is = {}; this.I2 = this.ie = this.iC = this.iC1 = 0; this.short = false; this.der1.reset(); this.preset(); this.ph = 0; this.ph1 = 0; this.der.reset(); this.nd.p = this.nd.v = 0; this.hist = []; this.dist = null; this.vd = 0; this.lab = []; this.layout();
  }
  has(t) { const o = this.item.ind; return o.on && o.type === t; }
  layout() {
    const A = this.por ? { ind: [140, 110], supply: [540, 110], sw: [580, 390], rheo: [220, 385], coil: [140, 660], coil1: [470, 660], magnet: [250, 820] } : { ind: [215, 100], supply: [950, 100], sw: [940, 370], rheo: [590, 95], coil: [205, 410], coil1: [575, 410], magnet: [800, 500] };
    if (this.id === 'tn1') Object.assign(A, this.por ? { ind: [260, 100], coil: [200, 410], magnet: [480, 410] } : { ind: [400, 65], coil: [375, 390], magnet: [710, 390] });
    for (const k in A) { this.item[k].x = A[k][0]; this.item[k].y = A[k][1]; } this.target = {}; this.der.hold();
  }
  resize() { const p = this.por; super.resize(); const t1 = this.id === 'tn1'; this.W = this.por ? (t1 ? 630 : 720) : t1 ? 900 : 1130; this.H = this.por ? (t1 ? 560 : 890) : t1 ? 500 : 560; if (p !== this.por) this.layout(); }
  /** Lấy ra hoặc cất dụng cụ trong khay */
  active(k) { const o = this.item; return k === 'bar' || k === 'neo' ? o.magnet.on && o.magnet.type === k : k === 'glass' || k === 'spool' ? o.coil.on && o.coil.type === k : k === 'g' || k === 'led' ? o.ind.on && o.ind.type === k : o[k].on; }
  toggle(k, at) {
    if (k === 'wr' || k === 'wk') { if (this.wires.length >= 10) return toast('Đã lấy đủ 10 sợi dây.'); const w = this.addWire(k === 'wr' ? 'red' : 'black'), n = this.wires.length, q = at ? { x: (at.x - this.W / 2) / 100, z: (at.y - this.H / 2) / 100 } : { x: -3.4 + n * .55, z: this.H / 200 + .1 }; w.loose[0].set(q.x - .9, .1, q.z + .15); w.loose[1].set(q.x + .9, .1, q.z - .15); this.touched = true; return; } this.select(null); const o = this.item, slot = k === 'bar' || k === 'neo' ? 'magnet' : k === 'glass' || k === 'spool' ? 'coil' : k === 'g' || k === 'led' ? 'ind' : k, q = o[slot];
    if (this.active(k) && !at) this.remove(slot); else { q.on = true; if (slot !== k) q.type = k; if (k === 'neo') q.B = 1.3; if (k === 'bar') q.B = .5; if (at && slot !== 'core') { q.x = at.x; q.y = at.y; } if (k === 'core') { o.coil1.on = true; if (Math.abs(o.coil.y - o.coil1.y) < 101) o.coil.y = o.coil1.y; } }
    if (!o.magnet.on && !o.sw.on) this.auto = false; this.target = {}; this.act = null; this.der.hold(); this.touched = true;
  }
  /* --- mô hình nam châm và nam châm điện --- */
  half() { return this.item.magnet.type === 'bar' ? 120 : 50; }
  mag() { const m = this.item.magnet; return { x: m.x / PX, y: -m.y / PX, ang: -m.ang, len: this.half() * 1.86 / PX, phi: m.on ? m.B * PI * 1e-4 : 0 }; }
  emag(I = this.I1) { const c = this.item.coil1, core = this.item.core.on, len = core ? .297 : .08; return { x: (c.x - (core ? 184 : 0)) / PX, y: -c.y / PX, ang: 0, len, phi: c.on ? PhysicsEngine.solenoidB(this.N1, I, .08, core ? 15 : 1) * PI * 4e-4 : 0 }; }
  coilG(k = 'coil') { const c = this.item[k]; return { x: c.x / PX, y: -c.y / PX, a: .023, len: .08 }; }
  /** Ngưỡng suất điện động coi như bằng 0, theo thang đo đang dùng */
  get th() { return clamp(.012 * this.range * this.R, 3e-5, 2e-3); }
  emag2() { const c = this.item.coil; return { x: c.x / PX, y: -c.y / PX, ang: 0, len: .08, phi: c.on ? PhysicsEngine.solenoidB(this.N, this.I2, .08) * PI * 4e-4 : 0 }; }
  Rb() { return this.item.rheo.on ? 50 * this.f : 0; }
  /* --- va chạm: nam châm không xuyên qua thành cuộn dây --- */
  walls() { const o = this.item, w = []; for (const k of ['coil', 'coil1']) { const c = o[k]; if (!c.on) continue; if (k === 'coil1' && o.core.on) w.push([c.x - 108, c.y - 74, c.x + 108, c.y + 74], [c.x - 490, c.y - 29, c.x + 122, c.y + 29]); else w.push([c.x - 108, c.y - 72, c.x + 108, c.y - 34], [c.x - 108, c.y + 34, c.x + 108, c.y + 72]); } return w; }
  hitTest() {
    const o = this.item, m = o.magnet, c = o.coil, d = o.coil1;
    if (c.on && d.on && Math.abs(c.x - d.x) < 206 && Math.abs(c.y - d.y) < 146) return true;
    if (c.on && o.core.on && c.x + 108 > d.x - 490 && c.x - 108 < d.x + 122 && Math.abs(c.y - d.y) > 5 && Math.abs(c.y - d.y) < 101) return true; // cuộn 2 lồng trên lõi sắt
    if (!m.on) return false; const W = this.walls(), h = this.half(), co = Math.cos(m.ang), sn = Math.sin(m.ang);
    for (let s = -h; s <= h; s += 10) for (const t of [-20, 0, 20]) { const x = m.x + s * co - t * sn, y = m.y + s * sn + t * co; for (const r of W) if (x > r[0] && x < r[2] && y > r[1] && y < r[3]) return true; }
    for (const r of W) for (const x of [r[0], r[2]]) for (const y of [r[1], r[3]]) { const dx = x - m.x, dy = y - m.y; if (Math.abs(dx * co + dy * sn) < h && Math.abs(-dx * sn + dy * co) < 20) return true; }
    return false;
  }
  /** Dịch chuyển từng bước nhỏ, trượt dọc theo vật cản */
  slide(o, nx, ny) { const free = !this.hitTest(), n = Math.max(1, Math.ceil(Math.hypot(nx - o.x, ny - o.y) / 7)), dx = (nx - o.x) / n, dy = (ny - o.y) / n; for (let k = 0; k < n; k++) { const x = o.x, y = o.y; o.x += dx; if (free && this.hitTest()) o.x = x; o.y += dy; if (free && this.hitTest()) o.y = y; } }
  turn(a) { const m = this.item.magnet, o = m.ang, free = !this.hitTest(); let d = Math.atan2(Math.sin(a - o), Math.cos(a - o)); const n = Math.max(1, Math.ceil(Math.abs(d) / .08)); for (let k = 0; k < n; k++) { const p = m.ang; m.ang += d / n; if (free && this.hitTest()) { m.ang = p; return false; } } return true; }
  flip() { const o = this.item; if (!o.magnet.on) return toast('Hãy lấy nam châm từ khay dụng cụ trước.'); if (!this.act) this.act = { a: Math.cos(o.magnet.ang) > 0 ? PI : 0, t: 0, from: null, was: this.auto }; }
  /** Đảo cực: nếu đang trong ống thì rút ra trước rồi mới quay */
  runFlip(dt) {
    const A = this.act, m = this.item.magnet, c = this.item.coil; A.t += dt;
    if (A.from === null) {
      const need = this.half() + 125, clear = !c.on || Math.hypot(m.x - c.x, 0) > need || Math.abs(m.y - c.y) > this.half() + 80 || A.t > 1.6;
      if (clear) A.from = m.ang; else { const sd = c.x < this.W / 2 ? 1 : -1; this.slide(m, m.x + sd * 520 * dt, m.y); return; }
    }
    A.k = Math.min(1, (A.k || 0) + dt / .55); m.ang = A.from + PI * (A.k * A.k * (3 - 2 * A.k)); if (A.k >= 1) { m.ang = A.a; this.act = null; this.flipped = true; this.mix = 0; }
  }
  step(dt) {
    this.t += dt; const o = this.item, m = o.magnet, c = o.coil, kf = 1 - Math.exp(-dt / .045);
    if (this.act) this.runFlip(dt);
    else if (this.auto && m.on && c.on) { // dao động điều hoà
      this.mix = Math.min(1, this.mix + dt / .8); this.w = (this.w || 0) + TAU * this.freq * dt;
      const sd = c.x < this.W / 2 ? 1 : -1, X = sd * (150 + 175 * Math.cos(this.w)), k = Math.min(1, kf * (.15 + this.mix * this.mix * 3)); m.ang = Math.cos(m.ang) > 0 ? 0 : PI;
      if (this.who === 'magnet') { m.y = lerp(m.y, c.y, k); m.x = this.mix >= 1 ? c.x + X : lerp(m.x, c.x + X, k * this.mix); } else { c.y = lerp(c.y, m.y, k); const x = clamp(m.x - X, 60, this.W - 60); c.x = this.mix >= 1 ? lerp(c.x, x, .6) : lerp(c.x, x, k * this.mix); }
    } else if (this.auto && o.sw.on) { this.w = (this.w || 0) + dt * this.freq * 2; const s = Math.floor(this.w) % 2; if (s !== this.k) this.setK(s); }
    for (const [id, tg] of Object.entries(this.target)) { // vật được kéo bám theo con trỏ, có lọc rung
      const q = o[id]; if (!q) continue; let { x, y } = tg; const p = id === 'magnet' ? c : id === 'coil' ? m : null;
      if (p && p.on && m.on && c.on) { const near = Math.abs(x - p.x) < 108 + this.half() + 50 || Math.abs(q.x - p.x) < 108 + this.half() + 30; if (near && Math.abs(y - p.y) < 44 && Math.abs(Math.sin(m.ang)) < .6) { y = p.y; const s = Math.cos(m.ang) > 0 ? 0 : PI; this.turn(m.ang + Math.atan2(Math.sin(s - m.ang), Math.cos(s - m.ang)) * kf * 2); } }
      if (o.core.on && c.on && (id === 'coil' || id === 'coil1')) { const r = id === 'coil' ? o.coil1 : c; if (Math.abs(y - r.y) < 70 && Math.abs(x - r.x) < 610) y = r.y; }
      this.slide(q, lerp(q.x, x, kf), lerp(q.y, y, kf));
      if (!tg.held && Math.hypot(q.x - x, q.y - y) < .5) delete this.target[id]; else if (!tg.held && (tg.n = (tg.n || 0) + 1) > 40) delete this.target[id];
    }
    // mạch sơ cấp: hằng số thời gian được làm chậm để mắt kịp quan sát
    this.kp += ((this.k ? 1 : 0) - this.kp) * (1 - Math.exp(-dt / .05)); this.short = false; const u = this.ac ? this.U * Math.sin(TAU * .5 * this.t) : this.U * this.pol, lag = 1 - Math.exp(-dt / .07), ids = ['coil', 'coil1', 'ind', 'supply', 'sw', 'rheo'];
    // 1) phần dòng điện do nguồn cấp; quá 2,5 A thì nguồn tự ngắt
    let P = o.supply.on ? this.solve({ supply: u }) : { w: new Map() }; if (Math.abs(P.supply || 0) > 2.5) { this.short = true; P = { w: new Map() }; }
    for (const k of ids) { const v = this.Is[k] || 0; this.Is[k] = v + ((P[k] || 0) - v) * lag; if (Math.abs(this.Is[k]) < 2e-8) this.Is[k] = 0; } for (const w of this.wires) { w.Is += ((P.w.get(w) || 0) - w.Is) * lag; if (Math.abs(w.Is) < 2e-8) w.Is = 0; } this.I1 = -this.Is.coil1; this.I2 = -this.Is.coil;
    // 2) từ thông qua mỗi vòng của từng cuộn và suất điện động cảm ứng
    const S = this.S, flux = (k, m2) => PhysicsEngine.coilFlux(this.mag(), this.coilG(k)) + (m2 ? PhysicsEngine.coilFlux(m2, this.coilG(k)) : 0), dz = x => Math.abs(x) < 1e-8 ? 0 : x; let e1 = 0, e2 = 0, f1 = 0, f2 = 0, d1 = 0, d2 = 0;
    if (c.on) { f2 = flux('coil', o.coil1.on && this.I1 ? this.emag() : null); d2 = dz(this.der.step(f2, dt)); e2 = PhysicsEngine.emf(this.N, d2); } else this.der.reset(); if (o.coil1.on) { f1 = flux('coil1', c.on && this.I2 ? this.emag2() : null); d1 = dz(this.der1.step(f1, dt)); e1 = PhysicsEngine.emf(this.N1, d1); } else this.der1.reset();
    [this.phi, this.dphi, this.e] = S === 'coil' ? [f2, d2, e2] : [f1, d1, e1]; this.Bm = this.phi / (PI * .023 ** 2);
    // 3) phần dòng điện cảm ứng, chỉ có khi các dây tạo thành mạch kín
    const Q = this.solve({ coil: -e2, coil1: -e1 }); this.i = (this.Is.ind || 0) + (Q.ind || 0); this.ie = -(Q[S] || 0); this.iC = -(this.Is.coil + (Q.coil || 0)); this.iC1 = -(this.Is.coil1 + (Q.coil1 || 0));
    const rg = this.has('led') ? .01 : this.range, sh = (a, b) => Math.abs(a) > .01 ? 'b' : Math.abs(a + b) > (this.has('led') ? 1e-5 : .012 * this.range) ? 'a' : '', sp = (k, x) => k === 'b' ? 1.2 * Math.tanh(x * 1.5) : k ? 1.7 * Math.tanh(x / rg * 1.3) : 0;
    for (const w of this.wires) { const q = Q.w.get(w) || 0; w.I = w.Is + q; w.show = sh(w.Is, q); w.ph += sp(w.show, w.I) * dt; } this.show2 = sh(this.Is.coil, Q.coil || 0); this.show1 = sh(this.Is.coil1, Q.coil1 || 0); this.ph += 100 * sp(this.show2, this.iC) * dt; this.ph1 += 100 * sp(this.show1, this.iC1) * dt;
    this.nd.step(this.has('g') ? this.i / this.range : 0, dt); this.pk.i = Math.max(this.pk.i, Math.abs(this.i)); this.pk.e = Math.max(this.pk.e, Math.abs(this.e)); const cs = o[S];
    if (m.on && cs.on) { const d = Math.hypot(m.x - cs.x, m.y - cs.y); this.vd = lerp(this.vd, this.dist === null ? 0 : (d - this.dist) / dt, 1 - Math.exp(-dt / .08)); this.dist = d; }
    this.push(this.phi, this.e);
  }
  setK(v) { this.k = v; this.lastSw = v ? 1 : -1; }
  w3(k, dx = 0, y = 0, dz = 0) { const o = this.item[k]; return v3((o.x - this.W / 2) / 100 + dx, y, (o.y - this.H / 2) / 100 + dz); }
  build() {
    const r = this.root, d = this.dev = {}; d.bar = barMagnet(r, 'bar'); d.neo = barMagnet(r, 'neo'); d.glass = new Coil(r, 'glass'); d.spool = new Coil(r, 'spool'); d.coil1 = new Coil(r, 'spool1'); d.g = new Meter(r, 'G'); d.led = new Led(r); d.supply = new Supply(r); d.sw = new Knife(r); d.rheo = new Rheo(r);
    d.core = { o: grp(r) }; lamCore(d.core.o, 6.12, -1.84, .85);
    this.fl = new Flow(r, 150, .08); this.fl1 = new Flow(r, 130, .07); this.rb = new Ribbon(r, 48000); this.aB = new Arr(r, .055); this.aD = new Arr(r, .04); this.aC = new Arr(r, .055);
  }
  fitPts() { const a = this.W / 200, b = this.H / 200, o = []; if (App.d2) return [v3(-a, 0, -b), v3(a, 0, -b), v3(-a, 0, b), v3(a, 0, b)]; for (const x of [-a, a]) { o.push(v3(x, 0, b), v3(x, 0, -b), v3(x * .72, 2.1, -b * .75)); } return o; }
  /* đầu nối của từng thiết bị: vị trí chốt và hướng dây đi ra */
  term(k) { const [d, s] = k.split('.'), q = s === 'r' ? 1 : -1, n = (x, z) => v3(x, 0, z).normalize(); switch (d) { case 'coil': case 'coil1': return { p: this.w3(d, q * .82, .38, .53), d: n(q * .55, .8) }; case 'ind': return this.item.ind.type === 'g' ? { p: this.w3(d).add(laid('g', q * .62, .63, .58, 1.25)), d: n(q * .12, 1), r: App.d2 ? 1.25 : .6 } : { p: this.w3(d, q * .62, .42, .5), d: n(q * .4, 1) }; case 'supply': return { p: this.w3(d).add(laid('s', q > 0 ? -.58 : -1.12, .45, .84)), d: n(q * .15, 1), r: App.d2 ? .85 : .5 }; case 'sw': return { p: this.w3(d, q * .78, .42, .2), d: n(q * .6, .8) }; default: return { p: this.w3(d, q * 1.15, .38, .28), d: n(q * .6, .9) }; } }
  /* ---- mạch điện: mỗi chốt là một nút, giải bằng phương pháp điện thế nút ---- */
  terms() { const o = []; for (const k of ['coil', 'coil1', 'ind', 'supply', 'sw', 'rheo']) if (this.item[k].on) o.push(k + '.l', k + '.r'); return o; }
  /** Dòng điện qua từng dụng cụ (chiều trái → phải) và từng dây khi có các suất điện động E */
  solve(E, o = {}) {
    const it = this.item, B = [], add = (id, r) => it[id].on && B.push({ id, a: id + '.l', b: id + '.r', r, E: E[id] || 0 }); add('coil', Math.max(1, this.R - .58)); add('coil1', 8); add('supply', .02); if (this.k || o.sw) add('sw', .01); add('rheo', 50 * this.f + .01); const led = this.has('led'); add('ind', led ? (o.test ? 100 : 1e7) : .5);
    const ids = this.terms(), n = ids.length, ix = {}; ids.forEach((t, q) => ix[t] = q); const W = this.wires.filter(w => w.at[0] && w.at[1] && w.at[0] !== w.at[1] && w.at[0] in ix && w.at[1] in ix);
    const run = () => { const A = Array.from({ length: n }, (_, q) => { const r = new Float64Array(n + 1); r[q] = 1e-11; return r; }), put = (a, b, r, e) => { const c = 1 / r; A[a][a] += c; A[b][b] += c; A[a][b] -= c; A[b][a] -= c; A[a][n] -= e * c; A[b][n] += e * c; }; for (const e of B) put(ix[e.a], ix[e.b], e.r, e.E); for (const w of W) put(ix[w.at[0]], ix[w.at[1]], .02, 0); for (let q = 0; q < n; q++) for (let r = q + 1; r < n; r++) { const m = A[r][q] / A[q][q]; if (m) for (let c = q; c <= n; c++) A[r][c] -= m * A[q][c]; } const V = new Float64Array(n); for (let q = n - 1; q >= 0; q--) { let s = A[q][n]; for (let c = q + 1; c < n; c++) s -= A[q][c] * V[c]; V[q] = s / A[q][q]; } return V; };
    let V = run(); const L = B.find(e => e.id === 'ind'); if (led && L && !o.test) { const u = V[ix[L.a]] - V[ix[L.b]]; if (Math.abs(u) > 1.8) { L.r = .5; L.E = -Math.sign(u) * 1.8; V = run(); } }
    const cl = x => Math.abs(x) < 2e-8 ? 0 : PhysicsEngine.safe(x), I = { w: new Map() }; for (const e of B) I[e.id] = cl((V[ix[e.a]] - V[ix[e.b]] + e.E) / e.r); for (const w of W) I.w.set(w, cl((V[ix[w.at[0]]] - V[ix[w.at[1]]]) / .02)); return I;
  }
  /** Có đường dẫn kín từ dụng cụ a qua dụng cụ b không? (coi khoá K đã đóng) */
  path(a, b) { return this.item[a].on && this.item[b].on && Math.abs(this.solve({ [a]: 1 }, { sw: true, test: true })[b] || 0) > 1e-5; }
  /** Cuộn dây đang khảo sát: cuộn 2, hoặc cuộn 1 nếu trên bàn chỉ có cuộn 1 */
  get S() { return this.item.coil.on || !this.item.coil1.on ? 'coil' : 'coil1'; }
  closed() { return this.path(this.S, 'ind'); }
  prim() { return this.item.coil1.on && this.item.supply.on; }
  loop1() { return this.path('supply', 'coil1'); }
  addWire(c, a, b) { const w = new FreeWire(this.root, c, a, b); this.wires.push(w); return w; }
  dropWire(w) { this.root.remove(w.par); w.m.geometry.dispose(); this.wires = this.wires.filter(q => q !== w); }
  preset() { this.wires.slice().forEach(w => this.dropWire(w)); const A = [['black', 'coil.l', 'ind.l'], ['red', 'ind.r', 'coil.r']], B = [['red', 'supply.r', 'sw.r'], ['blue', 'sw.l', 'coil1.r'], ['black', 'coil1.l', 'rheo.l'], ['black', 'rheo.r', 'supply.l']]; if (this.id !== 'free') for (const w of this.id === 'tn1' ? A : [...A, ...B]) this.addWire(...w); }
  /** Vùng chiếm chỗ của từng thiết bị trên mặt bàn, để dây đi vòng qua */
  feet() { const S = { coil: [-1.15, -.7, 1.15, .7], coil1: [-1.05, -.7, 1.05, .7], ind: this.has('g') ? App.d2 ? [-1.45, -1.5, 1.45, 1.45] : [-1.45, -.8, 1.45, 1.02] : [-1.05, -.7, 1.05, .7], supply: App.d2 ? [-1.45, -.7, 1.45, .78] : [-1.45, -.65, 1.45, 1], sw: [-.95, -.4, .95, .4], rheo: [-1.3, -.45, 1.3, .45] }, o = []; for (const k in S) if (this.item[k].on) { const c = this.w3(k); o.push([c.x + S[k][0], c.z + S[k][1], c.x + S[k][2], c.z + S[k][3]]); } if (this.item.core.on) { const c = this.w3('coil1'); o.push([c.x - 4.9, c.z - .3, c.x + 1.2, c.z + .3, 1]); } return o; }
  spot(t, w, i) { const T0 = this.term(t); let n = 0; for (const q of this.wires) for (const j of [0, 1]) if (q.at[j] === t && !(q === w && j === i)) { if (this.wires.indexOf(q) < this.wires.indexOf(w) || q === w && j < i) n++; } if (n) { T0.p.y += .2 * n; T0.d.applyAxisAngle(UP, (n % 2 ? 1 : -1) * .75 * Math.ceil(n / 2)); } return T0; }
  unplug(w, i) { const { p, d } = this.spot(w.at[i], w, i); w.loose[i].copy(p).addScaledVector(d, .62); w.loose[i].y = .1; w.plug(i, null); }
  near(p, max) { let b = null, m = max; for (const t of this.terms()) { const q = this.term(t).p, d = Math.hypot(q.x - p.x, q.z - p.z); if (d < m) { m = d; b = t; } } return b; }
  allPlugs(v) { for (const w of this.wires) for (const i of [0, 1]) { if (v && !w.at[i] && w.home[i]) w.plug(i, w.home[i]); if (!v && w.at[i]) this.unplug(w, i); } Snd.plug(v); }
  get wired() { return this.id === 'free' || this.wires.every(w => w.at[0] && w.at[1]); }
  /** Nhấn vào nút đầu dây: tháo hoặc lắp. Kéo nút: mang đầu dây sang chốt khác */
  grabPlug({ w, i }, p0) {
    this.touched = true; let mv = false; const free = p => { const q = View.hit(p, v3(0, .3, 0), UP); if (q) w.loose[i].set(q.x, .1, q.z); };
    return { move: p => { if (!mv && Math.hypot(p.x - p0.x, p.y - p0.y) < 7) return; if (!mv) { mv = true; if (w.at[i]) this.unplug(w, i); this.hot = { w, i }; } p = App.inside(p); free(p); this.hot.t = this.snap(p); }, up: () => {
      if (mv) { const t = this.hot.t; this.hot = null; if (t && t !== w.at[1 - i]) { w.plug(i, t); Snd.plug(true); } return; }
      if (w.at[i]) { this.unplug(w, i); Snd.plug(false); return toast('Đã tháo đầu dây. Kéo nút đỏ để cắm vào chốt khác.'); } const h = w.home[i], t = h && this.item[h.split('.')[0]].on ? h : this.near(w.loose[i], 1.6); if (!t || t === w.at[1 - i]) return toast('Kéo nút đỏ ở đầu dây tới một chốt cắm.'); w.plug(i, t); Snd.plug(true); } };
  }
  snap(p) { let b = null, m = View.w < 560 ? 30 : 36; for (const t of this.terms()) { const q = View.p(this.term(t).p), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < m) { m = d; b = t; } } return b; }
  /* ---- chọn và trả thiết bị ---- */
  obj(k) { const d = this.dev, o = this.item; return k === 'magnet' ? d[o.magnet.type] : k === 'coil' ? d[o.coil.type].o : k === 'ind' ? d[o.ind.type].o : d[k].o; }
  select(k) {
    if (this.lit) { for (const [m, a] of this.lit) { m.material.dispose?.(); m.material = a; } this.lit = null; } this.sel = this.id === 'free' ? k : null; if (!this.sel) return; const L = this.lit = [], G = k.free ? k.par : this.obj(k); G.traverse(m => { if (!m.isMesh || !m.material.emissive) return; const c = m.material.clone(); L.push([m, m.material]); if (c.emissiveMap) c.emissiveIntensity = .58; else { c.emissive.copy(c.color); c.emissiveIntensity = .95; } m.material = c; });
  }
  remove(k) { if (k === 'coil1') this.item.core.on = false; if (k !== 'magnet' && k !== 'core') for (const w of this.wires) for (const i of [0, 1]) if (w.at[i]?.split('.')[0] === k) { this.unplug(w, i); w.home[i] = null; } this.item[k].on = false; this.target = {}; this.act = null; this.der.hold(); this.der1.hold(); if (!this.item.magnet.on && !this.item.sw.on) this.auto = false; }
  sync(dt) {
    const o = this.item, d = this.dev, H = .85, pos = (q, k, y = 0) => q.position.copy(this.w3(k, 0, y)); for (const [k, q] of [['bar', d.bar], ['neo', d.neo], ['glass', d.glass.o], ['spool', d.spool.o], ['g', d.g.o], ['led', d.led.o], ['coil1', d.coil1.o], ['core', d.core.o], ['supply', d.supply.o], ['sw', d.sw.o], ['rheo', d.rheo.o]]) q.visible = this.active(k);
    const mg = o.magnet.type === 'bar' ? d.bar : d.neo; pos(mg, 'magnet', H); mg.rotation.y = -o.magnet.ang; const up = Math.cos(o.magnet.ang) >= 0 ? 0 : PI; mg.lt.forEach(l => l.rotation.z = up);
    const cl = o.coil.type === 'glass' ? d.glass : d.spool; pos(cl.o, 'coil'); cl.wind(this.N); pos(d.coil1.o, 'coil1'); d.coil1.wind(this.N1); pos(d.core.o, 'coil1'); pos(d.g.o, 'ind'); d.g.o.scale.setScalar(1.25); lay(d.g.o, 'g', 1.25); pos(d.led.o, 'ind'); pos(d.supply.o, 'supply'); lay(d.supply.o, 's'); pos(d.sw.o, 'sw'); pos(d.rheo.o, 'rheo');
    if (this.has('g')) d.g.set(this.nd.p, this.range * (this.range < 1e-3 ? 1e6 : 1e3), this.range < 1e-3 ? 'µA' : 'mA', this.i); if (this.has('led')) d.led.set(clamp(this.i / .008, 0, 1) ** .6, clamp(-this.i / .008, 0, 1) ** .6); d.supply.set(this.U, this.ac, this.pol); d.sw.set(this.kp); d.rheo.set(this.f);
    // dây nối: mỗi đầu cắm vào một chốt hoặc nằm rời
    const a0 = this.W / 200 + .3, b0 = this.H / 200 + .3; this.wireUp(this.wires.map(w => { const E = [0, 1].map(i => { if (w.at[i]) return this.spot(w.at[i], w, i); const o2 = w.at[1 - i] ? this.term(w.at[1 - i]).p : w.loose[1 - i], d = v3(o2.x - w.loose[i].x, 0, o2.z - w.loose[i].z); d.lengthSq() < .01 ? d.set(1, 0, 0) : d.normalize(); return { p: w.loose[i].clone().addScaledVector(d, -.62), d }; }); if (this.hot?.w === w) w.k[this.hot.i] = 0; return { w, E }; }), this.feet(), dt, [-a0, -b0, a0, b0]);
    // các chấm vàng chỉ chiều dòng điện
    const off = (tr, q) => { if (tr.at !== q.x + ',' + q.z || !tr.w) { tr.at = q.x + ',' + q.z; tr.w = { p: tr.p.map(a => a.clone().add(v3(q.x, 0, q.z))), l: tr.l, L: tr.L }; } return tr.w; }, F = { a: this.fl, b: this.fl1 }; this.fl.begin(C.dot); this.fl1.begin(C.dot);
    if (this.on('I')) { for (const w of this.wires) if (w.show) F[w.show].run(w.tr, w.ph, Math.sign(w.I), .5); if (o.coil.on && this.show2) F[this.show2].run(off(cl.tr, cl.o.position), this.ph / 100, Math.sign(this.iC), 1.25); if (o.coil1.on && this.show1) F[this.show1].run(off(d.coil1.tr, d.coil1.o.position), this.ph1 / 100, Math.sign(this.iC1), 1.45); } this.fl.end(); this.fl1.end();
    const m = this.item.magnet, c = this.item.coil1, c2 = this.item.coil, q1 = x => Math.abs(x) > .02 ? Math.sign(x) * Math.round(Math.log2(Math.abs(x) * 50) * 2 + 1) : 0, fk = this.on('lines') ? [m.on && [m.x.toFixed(1), m.y.toFixed(1), m.ang.toFixed(3), m.B, m.type], c.on && [c.x.toFixed(1), c.y.toFixed(1), q1(this.I1), this.item.core.on], c2.on && this.I2 && [c2.x, c2.y, q1(this.I2)], this.W].join() : ''; if (fk !== this.fk || C.L !== this.fc) { this.fk = fk; this.fc = C.L; this.rb.n = 0; if (fk) this.field(H); this.rb.end(C.L); } this.vecs(cl, H);
  }
  /** Đường sức từ trong mặt phẳng nằm ngang qua trục cuộn dây */
  field(Y) {
    const S = [], add = (m, n) => { const c = Math.cos(m.ang) * m.len / 2 * PX, s = Math.sin(m.ang) * m.len / 2 * PX, x = m.x * PX, y = m.y * PX; S.push([x + c, y + s, m.phi, n], [x - c, y - s, -m.phi, n]); }; if (this.item.magnet.on) add(this.mag(), Math.round(10 + 8 * Math.min(1.2, this.item.magnet.B))); if (this.item.coil1.on && Math.abs(this.I1) > .02) add(this.emag(), Math.round(clamp(4 + Math.abs(this.emag().phi) * 1.2e5, 5, 14))); if (this.item.coil.on && Math.abs(this.I2) > .02) add(this.emag2(), 7);
    const ux = this.W / 2, uz = this.H / 2, f = (X, Y) => { let u = 0, v = 0; for (const p of S) { const dx = X - p[0], dy = Y - p[1], r = Math.hypot(dx, dy) + 1, w = p[2] / (r * r * r); u += dx * w; v += dy * w; } const l = Math.hypot(u, v) || 1; return [u / l, v / l]; };
    for (const [x0, y0, q, n] of S) { if (q <= 0) continue; for (let k = 0; k < n; k++) { const a = (k + .5) / n * TAU; let x = x0 + 9 * Math.cos(a), y = y0 + 9 * Math.sin(a); const P = []; for (let s = 0; s < 170; s++) { const h = Math.min(34, 10 + s * .4), [u, v] = f(x, y), [u2, v2] = f(x + u * h / 2, y + v * h / 2), X = x + u2 * h, Z = y + v2 * h; this.rb.seg((x - ux) / 100, (-y - uz) / 100, (X - ux) / 100, (-Z - uz) / 100, Y, .019); x = X; y = Z; P.push([x, y, u2, v2]); if (S.some(p => p[2] < 0 && Math.hypot(x - p[0], y - p[1]) < 13) || x < -900 || x > this.W + 900 || y > 1100 || y < -this.H - 700) break; } const e = P[Math.floor(P.length * .4)]; if (e) this.rb.head((e[0] - ux) / 100, (-e[1] - uz) / 100, e[2], -e[3], Y + .003, .18); } }
  }
  vecs(cl, H) {
    this.lab = []; const on = this.item[this.S].on, c = this.w3(this.S, 0, H), th = this.th, db = this.dphi / (PI * .023 ** 2), put = (A, l, y, col, s, sub) => { if (!on || Math.abs(l) < .05) return A.hide(); const a = c.clone().add(v3(-l / 2, y, 0)), b = c.clone().add(v3(l / 2, y, 0)); A.set(a, b, col); this.lab.push([b, Math.sign(l), s, col, sub]); };
    put(this.aB, this.on('B') ? Math.sign(this.Bm) * 1.9 * Math.tanh(Math.abs(this.Bm) / .06) : 0, .33, C.B, 'B'); put(this.aD, this.on('dB') && Math.abs(this.e) > th ? Math.sign(db) * (.35 + .95 * Math.tanh(Math.abs(db) / .5)) : 0, 0, C.dB, 'ΔB'); put(this.aC, this.on('Bc') && Math.abs(this.ie) > .012 * Math.min(this.range, 3e-3) ? Math.sign(this.ie) * (.45 + 1.15 * Math.tanh(Math.abs(this.ie) / this.range * 1.4)) : 0, -.33, C.Bc, 'B', 'c');
  }
  over() {
    const o = this.item, sm = View.w < 560; for (const [b, s, t, col, sub] of this.lab) { const q = View.p(b); vlabel(t, q.x + s * (sm ? 13 : 19), q.y, col, (sm ? 16 : 22) * (t === 'ΔB' ? .85 : 1), sub); }
    if (o[this.S].on && !(o.coil.on && o.coil1.on)) { const s = Math.abs(this.e) > this.th ? this.phi * this.dphi : 0, q = View.p(this.w3(this.S, 0, 0, 1.35)); text(s > 0 ? '|Φ| đang tăng ↑' : s < 0 ? '|Φ| đang giảm ↓' : 'ΔΦ = 0', q.x, q.y + 6, sm ? 12 : 15, s > 0 ? C.pos : s < 0 ? C.neg : C.mute); }
    if (o.coil1.on && Math.abs(this.I1) > .01) { const s = this.I1 > 0, c = o.core.on, a = View.p(this.w3('coil1', c ? 1.45 : 1.25, .85)), b = View.p(this.w3('coil1', c ? -5.15 : -1.25, .85)); text(s ? 'N' : 'S', a.x, a.y, 18, s ? C.N : C.S, 'center', 800); text(s ? 'S' : 'N', b.x, b.y, 18, s ? C.S : C.N, 'center', 800); }
    if (this.on('lb')) for (const [k, t, z] of [['magnet', 'Nam châm', .4], ['coil', o.coil1.on ? 'Cuộn dây 2' : 'Cuộn dây', 1.25], ['coil1', 'Cuộn dây 1', .95], ['ind', this.has('g') ? 'Điện kế' : 'Đèn LED', .95], ['supply', 'Nguồn điện', 1.15], ['sw', 'Khoá K', .65], ['rheo', 'Biến trở ' + fmt(this.Rb(), 0) + ' Ω', .65]]) if (o[k].on) { const q = View.p(this.w3(k, 0, 0, z)); text(t, q.x, q.y + 8, sm ? 11 : 13); }
    if (o.magnet.on) { const k = this.knob(); if (k) { const q = View.p(v3((k.x - this.W / 2) / 100, .85, (k.y - this.H / 2) / 100)); this.kq = q; const r = sm ? 10 : 13; this.knobBtn(q.x, q.y, r, '#4762b8', r => { g.arc(q.x, q.y, r * .42, -2.3, 1.9); const a = 1.9, x = q.x + r * .42 * Math.cos(a), y = q.y + r * .42 * Math.sin(a); g.moveTo(x + r * .3, y + r * .22); g.lineTo(x, y); g.lineTo(x + r * .22, y - r * .32); }); } else this.kq = null; } else this.kq = null;
    if (this.hot) for (const t of this.terms()) { const q = View.p(this.term(t).p), z = t === this.hot.t; g.strokeStyle = z ? '#5dff9b' : '#ffd23f'; g.lineWidth = z ? 5 : 2.5; g.beginPath(); g.arc(q.x, q.y, z ? 17 : 12, 0, TAU); g.stroke(); }
    if (!Object.values(o).some(q => q.on) && !this.wires.length) { text('BÀN THÍ NGHIỆM ĐANG TRỐNG', View.w / 2, View.h / 2 - 16, sm ? 17 : 24); text('Kéo thiết bị và dây nối từ bảng bên trái vào đây', View.w / 2, View.h / 2 + 16, 15, C.mute); }
    if (o.magnet.on) this.tip(View.p(this.w3('magnet', 0, .85)), 'Kéo nam châm'); else if (o.sw.on) this.tip(View.p(this.w3('sw', .3, .6)), 'Chạm để đóng khoá K');
  }
  /* --- thao tác chuột / cảm ứng --- */
  knob() { const m = this.item.magnet, c = this.item.coil; if (c.on && Math.abs(m.x - c.x) < 108 + this.half() && Math.abs(m.y - c.y) < 60) return null; const s = Math.cos(m.ang) >= 0 ? 1 : -1; return { x: m.x - s * Math.sin(m.ang) * 62, y: m.y + s * Math.cos(m.ang) * 62, s }; }
  pick(p) {
    const o = this.item, r = View.ray(p.x, p.y), pad = View.w < 560 ? .12 : .04; let best = null, bt = 1e9; if (this.kq && Math.hypot(p.x - this.kq.x, p.y - this.kq.y) < (View.w < 560 ? 15 : 20)) return { k: 'rot', y: .85 }; if (this.id === 'free') for (const w of this.wires) if (w.tr) for (let q = 6; q < w.tr.p.length - 6; q++) { const z = View.p(w.tr.p[q]); if (Math.hypot(z.x - p.x, z.y - p.y) < (View.w < 560 ? 9 : 7)) return { k: w, y: .1, wire: true }; }
    const B = (k, item, a, b, ang = 0, bias = 0) => { if (!o[item].on) return; const t = View.box(r, this.w3(item), a, b, ang); if (t !== null && t - bias < bt) { bt = t - bias; best = { k, t }; } }, h = this.half() / 100;
    B('magnet', 'magnet', [-h - pad, .6, -.25 - pad], [h + pad, 1.1, .25 + pad], o.magnet.ang, .9); if (App.d2) { B('knob', 'supply', [.42, 1.2, -.32], [1.14, 1.7, .45], 0, .2); B('dcac', 'supply', [-.3, 1.2, .1], [.36, 1.6, .52], 0, .2); } else { B('knob', 'supply', [.42, .32, .6], [1.14, 1.05, 1], 0, .2); B('dcac', 'supply', [-.3, .25, .6], [.36, .62, .85], 0, .2); } B('sw', 'sw', [-.95, 0, -.4], [1.4, 1.2, .4]); const x = -.78 + 1.56 * this.f; B('rheoS', 'rheo', [x - .3 - pad, .5, -.4], [x + .3 + pad, 1.1, .25], 0, .4);
    B('coil1', 'coil1', [-1.05, 0, -.75], [1.05, 1.6, .75]); B('coil', 'coil', [-1.15, 0, -.7], [1.15, 1.5, .7]); B('rheo', 'rheo', [-1.3, 0, -.45], [1.3, .9, .45]); B('supply', 'supply', [-1.45, 0, -.65], [1.45, 1.6, .95]); B('ind', 'ind', [-1.42, 0, App.d2 ? -1.5 : -.8], [1.42, this.has('g') ? App.d2 ? 1.3 : 2.5 : .7, App.d2 ? 1.45 : 1]); if (o.core.on) { const t = View.box(r, this.w3('coil1', -1.84), [-3.06, .55, -.3], [3.06, 1.15, .3]); if (t !== null && t + .5 < bt) best = { k: 'core', t }; } if (best) best.y = clamp(r.o.y + r.d.y * best.t, 0, 2); return best;
  }
  hover(p) { const q = this.pick(p); return q ? (q.wire ? 'pointer' : q.k === 'sw' || q.k === 'dcac' ? 'pointer' : 'grab') : null; }
  bp(p, y) { const h = View.hit(p, v3(0, y, 0), UP) || v3(); return { x: h.x * 100 + this.W / 2, y: h.z * 100 + this.H / 2 }; }
  /** Kéo thiết bị hoặc dây ra ngoài mép trái (về khay) thì cất đi */
  down(p) { const d = this.down0(p), k = this.sel; if (!d || this.id !== 'free' || !k) return d; let out = false; return { move: q => { d.move?.(q); out = q.x < 4; $('L').classList.toggle('drop', out); }, up: () => { d.up?.(); $('L').classList.remove('drop'); if (out) { this.select(null); k.free ? this.dropWire(k) : this.remove(k); Snd.plug(false); App.build(); } } }; }
  down0(s0) {
    const h = this.pick(s0); if (!h) { this.select(null); return null; } this.select({ knob: 'supply', dcac: 'supply', rheoS: 'rheo', rot: 'magnet' }[h.k] || h.k); if (h.wire || h.k === 'core') { if (h.wire) { const w = h.k, b = [0, 1].map(i => w.loose[i].clone()), a = View.hit(s0, v3(0, .1, 0), UP); return { move: q => { const e = View.hit(App.inside(q), v3(0, .1, 0), UP); if (!e || !a) return; for (const i of [0, 1]) if (!w.at[i]) w.loose[i].set(b[i].x + e.x - a.x, .1, b[i].z + e.z - a.z); } }; } return {}; } const { k, y } = h, o = this.item, p = this.bp(s0, y); this.touched = true;
    if (k === 'rot') { const m = o.magnet, s = this.knob().s; this.auto = false; return { move: q0 => { const q = this.bp(q0, y); let a = Math.atan2(q.y - m.y, q.x - m.x) - s * PI / 2; for (const t of [0, PI, PI / 2, -PI / 2]) if (Math.abs(Math.atan2(Math.sin(a - t), Math.cos(a - t))) < .09) a = t; this.turn(a); } }; }
    if (k === 'knob') { const c = View.p(App.d2 ? this.w3('supply', .78, 1.5, .09) : this.w3('supply', .78, .66, .8)); return { move: q => { const a = Math.atan2(q.x - c.x, -(q.y - c.y)) / D2R; this.U = Math.round(clamp((a + 135) / 270, 0, 1) * 24) / 2; } }; }
    if (k === 'dcac') { this.ac = !this.ac; Snd.click(); return {}; }
    if (k === 'rheoS') { this.dragging = 'rheo'; const d = this.f - (p.x - o.rheo.x + 78) / 156; return { move: q => this.f = clamp((this.bp(q, y).x - o.rheo.x + 78) / 156 + d, 0, 1), up: () => this.dragging = null }; }
    const q0 = o[k], d = { x: q0.x - p.x, y: q0.y - p.y }; let mv = false; if (k === 'magnet' || k === 'coil') { this.auto = false; this.act = null; this.dragging = k; }
    const T0 = { x: q0.x, y: q0.y, held: true }; if (k !== 'sw') this.target[k] = T0;
    return { item: true, move: q => { if (!mv && Math.hypot(q.x - s0.x, q.y - s0.y) < (k === 'sw' ? 8 : 2)) return; if (!mv) { mv = true; this.target[k] = T0; } const b = this.bp(App.inside(q), y); T0.x = b.x + d.x; T0.y = b.y + d.y; }, up: () => { T0.held = false; if (this.dragging === k) this.dragging = null; if (k === 'sw' && !mv) { this.setK(this.k ? 0 : 1); Snd.click(); } } };
  }
  controls() {
    const s = this, o = s.item, L = [];
    L.push({ t: 'b', o: [{ l: () => s.auto ? 'Tạm dừng' : o.magnet.on || !o.sw.on ? 'Tự chuyển động' : 'Tự đóng ngắt K', on: () => s.auto, hot: 1, f: () => { if (!(o.magnet.on && o.coil.on) && !o.sw.on) return toast('Cần nam châm và cuộn dây, hoặc khoá K trên bàn.'); s.auto = !s.auto; s.mix = 0; s.w = 0; s.touched = true; } }, ...(o.magnet.on ? [{ l: () => 'Đảo cực nam châm', f: () => s.flip() }] : []), { l: () => 'Đặt lại', f: () => { s.reset(); App.build(); } }] });
    if (o.magnet.on) L.push({ t: 's', l: 'Vật tự chuyển động', o: [['magnet', 'Nam châm'], ['coil', 'Ống dây']], get: () => s.who, set: v => { s.who = v; s.mix = 0; } }, { t: 'r', l: 'Tần số chuyển động', u: 'Hz', min: .1, max: 2.5, step: .1, d: 1, get: () => s.freq, set: v => s.freq = v }, { t: 'r', l: 'Độ mạnh nam châm (B ở cực)', u: 'T', min: .1, max: 1.4, step: .05, d: 2, get: () => o.magnet.B, set: v => { o.magnet.B = v; s.der.hold(); } });
    L.push({ t: 'r', l: 'Số vòng cuộn dây ' + it('N'), u: 'vòng', min: 100, max: 1000, step: 50, d: 0, get: () => s.N, set: v => s.N = v }, { t: 'r', l: 'Điện trở mạch ' + it('R'), u: 'Ω', min: 20, max: 500, step: 10, d: 0, get: () => s.R, set: v => s.R = v });
    if (s.has('g')) L.push({ t: 's', l: 'Thang đo điện kế', o: [[3e-5, '±30 µA'], [3e-4, '±300 µA'], [1.5e-3, '±1,5 mA'], [3e-3, '±3 mA'], [3e-2, '±30 mA']], get: () => s.range, set: v => s.range = v });
    if (o.supply.on) L.push({ t: 'r', l: 'Điện áp nguồn ' + it('U'), u: 'V', min: 0, max: 12, step: .5, d: 1, get: () => s.U, set: v => s.U = v }, { t: 's', l: 'Loại nguồn', o: [['dc', 'DC (+)'], ['rv', 'DC đảo cực'], ['ac', 'AC 0,5 Hz']], get: () => s.ac ? 'ac' : s.pol > 0 ? 'dc' : 'rv', set: v => { s.ac = v === 'ac'; if (v !== 'ac') s.pol = v === 'dc' ? 1 : -1; } });
    if (o.sw.on) L.push({ t: 's', l: 'Khoá K', o: [[0, 'Mở'], [1, 'Đóng']], get: () => s.k, set: v => s.setK(v) });
    if (o.rheo.on) L.push({ t: 'r', l: 'Biến trở', u: 'Ω', min: 0, max: 50, step: 1, d: 0, get: () => 50 * s.f, set: v => { s.f = v / 50; } });
    if (o.coil1.on) L.push({ t: 'r', l: 'Số vòng cuộn 1', u: 'vòng', min: 100, max: 800, step: 50, d: 0, get: () => s.N1, set: v => { s.N1 = v; s.der.hold(); } });
    return L;
  }
  formula() { return `${it('e')}<sub>c</sub> = −${it('N')}·ΔΦ/Δ${it('t')} = −${this.S === 'coil' ? this.N : this.N1} × (${fmt(this.dphi * 1e6, 0)} µWb/s) = <b>${si(this.e, 'V')}</b> &nbsp; ${it('i')}<sub>c</sub> = ${this.has('led') ? `(|${it('e')}<sub>c</sub>| − 1,8 V)/${it('R')}` : `${it('e')}<sub>c</sub>/${it('R')}`} = <b class="cI">${si(this.i, 'A')}</b>`; }
  reads() { return [[Phi, si(this.phi, 'Wb'), 'Từ thông qua một vòng dây'], [B_, si(this.Bm, 'T'), 'Cảm ứng từ trung bình qua cuộn dây'], [ec_, si(this.e, 'V'), 'Suất điện động cảm ứng'], [ic_, si(this.i, 'A'), 'Dòng điện cảm ứng'], [`|${ic_}|<sub>max</sub>`, si(this.pk.i, 'A'), 'Dòng điện cảm ứng lớn nhất đã đo']]; }
  hint() {
    const o = this.item, r = '→'; if (!Object.values(o).some(q => q.on)) return 'Hãy chọn dụng cụ để lắp thí nghiệm: cần một <b>nguồn từ trường biến thiên</b>, một <b>cuộn dây</b> và một <b>dụng cụ phát hiện dòng điện</b>.';
    if (this.short) return '<b class="cC">Nguồn đã tự ngắt vì đoản mạch:</b> dòng điện quá lớn do dây nối thẳng hai cực nguồn hoặc nối nguồn trực tiếp vào điện kế. Hãy nối nguồn qua cuộn dây 1.';
    if (this.has('g') && Math.abs(this.Is.ind || 0) > this.range) return '<b class="cC">Điện kế đang nằm trong mạch của nguồn</b> nên kim lệch quá thang. Hãy nối điện kế với cuộn dây 2 thành một mạch riêng.';
    if (!o.coil.on && !o.coil1.on) return 'Còn thiếu cuộn dây để từ thông gửi qua. Hãy lấy ống dây trong suốt hoặc cuộn dây 2.'; if (!o.magnet.on && !this.prim()) return 'Chưa có nguồn từ trường: hãy lấy nam châm, hoặc cuộn dây 1 cùng nguồn điện và khoá K.';
    const s = Math.abs(this.e) > this.th ? this.phi * this.dphi : 0;
    if (!s && this.prim() && !this.loop1() && (this.k || !o.sw.on)) return 'Mạch cuộn dây 1 đang hở hoặc nối chưa đúng. Nguồn, khoá K, biến trở và cuộn dây 1 phải nối tiếp thành một vòng kín.';
    if (!s && o.ind.on && !this.closed()) return 'Mạch cuộn dây và điện kế chưa kín nên thí nghiệm chưa hoạt động. Dùng hai sợi dây nối hai chốt của cuộn dây với hai chốt của dụng cụ đo.';
    if (!s) return Math.abs(this.phi) > 2e-7 ? `Từ thông <b>không đổi</b> (ΔΦ = 0) ${r} không có dòng điện cảm ứng, dù ${Phi} có thể rất lớn.` : o.magnet.on ? 'Kéo nam châm lại gần hoặc xuyên qua cuộn dây, hay kéo cuộn dây, rồi quan sát kim điện kế.' : this.lastSw || this.k ? `Mạch cuộn 1 chưa có dòng điện nên ${Phi} qua cuộn 2 bằng 0.` : 'Đóng khoá K rồi quan sát kim điện kế.';
    let why = 'Từ trường qua cuộn dây thay đổi'; const mv = o.magnet.on && Math.abs(this.vd) > 8, obj = this.dragging === 'coil' || this.auto && this.who === 'coil' ? 'Ống dây' : 'Nam châm';
    if (this.act && this.act.from !== null) why = 'Nam châm quay đổi cực'; else if (mv && (this.vd < 0) === (s > 0)) why = `${obj} ${this.vd < 0 ? 'lại gần ' + (obj === 'Ống dây' ? 'nam châm' : 'ống dây') : 'ra xa ' + (obj === 'Ống dây' ? 'nam châm' : 'ống dây')}`; else if (!mv && this.loop1()) why = `Dòng điện ${it('I')}₁ trong cuộn 1 ${s > 0 ? 'tăng' : 'giảm'}`;
    const len = s > 0 ? `|${Phi}| <b class="up">tăng</b> ${r} ${Bc} <b>ngược chiều</b> ${B_}` : `|${Phi}| <b class="dn">giảm</b> ${r} ${Bc} <b>cùng chiều</b> ${B_}`;
    if (!this.closed()) return `${why} ${r} |${Phi}| ${s > 0 ? 'tăng' : 'giảm'} ${r} có suất điện động, nhưng mạch hở nên không có dòng điện. ${o.ind.on ? 'Hãy nối hai chốt cuộn dây với hai chốt dụng cụ đo.' : 'Hãy lấy điện kế hoặc đèn LED.'}`;
    if (this.has('led')) return Math.abs(this.e) < 1.8 ? `${why} ${r} ${len}. Suất điện động ${si(Math.abs(this.e), 'V')} chưa đủ 1,8 V để LED sáng: tăng ${it('N')}, dùng nam châm mạnh hoặc chuyển động nhanh hơn.` : `${why} ${r} ${len} ${r} LED ${this.i > 0 ? 'đỏ' : 'xanh'} loé sáng.`;
    const over = Math.abs(this.i) > this.range * 1.05 ? ' <b class="cC">Kim vượt thang đo, hãy chọn thang lớn hơn.</b>' : ''; return `${why} ${r} ${len} ${r} kim lệch ${this.i > 0 ? 'phải' : 'trái'}.${over}`;
  }
  plot() { return { kind: 'time', a: 'Φ', b: 'e', ca: 'B', cb: 'I', ua: 'Wb', ub: 'V', ma: 2e-6, mb: .02 }; }
  record() { const p = this.pk; this.pk = { i: 0, e: 0 }; return { 'Nguồn từ': this.item.magnet.on ? 'Nam châm ' + fmt(this.item.magnet.B) + ' T' : this.loop1() ? 'Cuộn 1' + (this.item.core.on ? ' + lõi' : '') : 'không', 'N': this.N, 'R (Ω)': this.R, '|e| max (V)': fmt(p.e, 3), '|i| max (mA)': fmt(p.i * 1e3, 3) }; }
  notes() { return ['Nam châm được mô tả bằng hai cực từ, từ thông mỗi cực bằng B·S của tiết diện (đường kính 2 cm). Từ thông qua từng vòng dây (bán kính 2,3 cm) tính bằng góc khối rồi lấy trung bình dọc ống.', 'Kích thước theo tỉ lệ thật: nam châm thẳng dài 12 cm, cuộn dây dài khoảng 10 cm.', 'Lõi sắt non dài khoảng 31 cm, ghép từ nhiều lá thép mỏng cách điện để giảm dòng điện Foucault, xuyên qua cả hai cuộn, làm từ trường cuộn 1 mạnh lên khoảng 15 lần và dẫn từ thông sang cuộn 2 (lõi hở, giá trị ước lượng). Điện trở cuộn 1 là 8 Ω.', 'Thời gian dòng I₁ tăng, giảm khi đóng, ngắt K được kéo dài lên khoảng 0,07 s để kịp quan sát; thực tế nhanh hơn nhiều.', 'Bỏ qua độ tự cảm của cuộn thứ cấp. LED chỉ dẫn điện khi điện áp vượt 1,8 V.', 'Các vectơ B, ΔB, Bc không vẽ cùng tỉ lệ: Bc thật rất nhỏ so với B.']; }
}

/* ---------- 3.3 Thanh dẫn MN trượt trên hai ray ---------- */
class RailScene extends Scene {
  constructor() {
    super(); this.id = 'rail';
    this.layers = { lines: { c: 'L', t: 'Đường sức từ', on: true }, B: { c: 'B', t: 'Vectơ B', on: true }, Bc: { c: 'Bc', t: 'Cảm ứng từ cảm ứng Bc', on: true }, I: { c: 'I', t: 'Dòng điện cảm ứng Ic', on: true }, v: { c: 'v', t: 'Vận tốc v', on: true }, F: { c: 'F', t: 'Lực từ cản F', on: true } };
    this.der = new FluxDerivative(.05); this.nd = new Needle(); this.missions = [['Kéo thanh MN sang phải: S tăng, dòng điện chạy từ N đến M', () => this.dS > 1e-3 && this.nd.p < -.1], ['Kéo thanh MN sang trái: dòng điện đổi chiều', () => this.dS < -1e-3 && this.nd.p > .1], ['Đảo chiều B rồi kéo lại: chiều dòng điện thay đổi ra sao?', () => this.sg < 0 && Math.abs(this.nd.p) > .1], ['Cho MN chạy đều sao cho |i| = 30 mA (sai số 1,5 mA)', () => this.auto && Math.abs(Math.abs(this.i) - .03) < .0015]]; this.build(); this.reset();
  }
  reset() { this.B = .5; this.sg = 1; this.l = 20; this.R = .7; this.range = .03; this.x = 10; this.tx = 10; this.auto = false; this.va = .2; this.dir = -1; this.held = false; this.i = this.e = this.phi = this.dphi = this.v = this.dS = 0; this.pk = { i: 0, e: 0 }; this.ph = 0; this.der.reset(); this.nd.p = this.nd.v = 0; this.hist = []; this.lab = []; }
  step(dt) {
    this.t += dt; const x0 = this.x;
    if (this.auto) { this.x += this.dir * this.va * 100 * dt; if (this.x < -12) { this.x = -12; this.dir = 1; } if (this.x > 22) { this.x = 22; this.dir = -1; } this.tx = this.x; } else this.x = lerp(this.x, this.tx, 1 - Math.exp(-dt / .05));
    const S = this.l * (this.x + 24) * 1e-4; this.phi = PhysicsEngine.flux(this.B * this.sg, S, 0); const d = this.der.step(this.phi, dt); this.dphi = Math.abs(d) < 1e-5 ? 0 : d;
    this.e = PhysicsEngine.emf(1, this.dphi); this.i = this.wired ? PhysicsEngine.current(this.e, this.R) : 0; this.v = lerp(this.v, (this.x - x0) / 100 / dt, 1 - Math.exp(-dt / .05)); if (Math.abs(this.v) < 1e-3) this.v = 0; this.dS = this.v * this.l / 100;
    this.nd.step(this.i / this.range, dt); this.pk.i = Math.max(this.pk.i, Math.abs(this.i)); this.pk.e = Math.max(this.pk.e, Math.abs(this.e)); this.ph += 170 * Math.tanh(this.i / this.range * 1.3) * dt; this.push(this.phi, this.e);
  }
  build() { const r = this.root; this.yaw = this.yaw0 = -20 * D2R; this.pitch = this.pit0 = 38 * D2R; this.am = new Meter(r, 'A'); this.rails = [0, 1].map(() => add(r, cyl(.085, 10.2, 20).rotateZ(PI / 2), M.rail)); this.rp = [binding(r, 0, 0, 0, 'white'), binding(r, 0, 0, 0, 'white')]; this.ft = [0, 1, 2, 3].map(() => add(r, box(.3, .22, .3, .03), M.dark)); this.rod = grp(r); this.bar = add(this.rod, cyl(.13, 1, 28).rotateX(PI / 2), M.blue, 0, .42, 0); this.ck = [0, 1].map(() => add(this.rod, box(.42, .3, .3, .05), M.brass, 0, .3, 0)); this.am2 = new T.Basic({ transparent: true, side: T.DSide, toneMapped: false, depthWrite: false }); this.area = new T.Mesh(new T.Plane(1, 1).rotateX(-PI / 2), this.am2); this.area.renderOrder = 1; r.add(this.area); this.ln = new Lines(r, 420); this.aB = new Arr(r, .085); this.aC = new Arr(r, .07); this.aV = new Arr(r, .06); this.aF = new Arr(r, .06); this.fl = new Flow(r, 120, .095); this.wires = [new Wire(r, M.black), new Wire(r, M.red)]; }
  fitPts() { const h = 2.6; return this.por ? [v3(-5.2, 0, h), v3(5.4, 0, h), v3(-5, 0, -h - 2.6), v3(5.4, 0, -h), v3(-2.4, 2.2, -h - 2.6), v3(4, 3.2, 0)] : [v3(-8.1, 0, 1.5), v3(-8, 1.9, -.6), v3(5.6, 0, h + .3), v3(5.6, 2.8, -h), v3(-4.8, 0, h + .5), v3(-3, 3, -h)]; }
  sync(dt) {
    const h = this.l / 10, X = this.x / 5, L = -4.8, y = .2, m = this.por ? v3(-2.4, 0, -h - 2.3) : v3(-6.8, 0, -.2); this.rails.forEach((q, k) => q.position.set(.3, y, k ? h : -h)); this.rp.forEach((q, k) => q.position.set(L, .24, k ? h : -h)); this.ft.forEach((q, k) => q.position.set(k > 1 ? 5.1 : L, .1, k % 2 ? h : -h)); this.am.o.position.copy(m); lay(this.am.o, 'g'); this.am.set(this.nd.p, this.range * 1e3, 'mA', this.i);
    this.rod.position.x = X; this.bar.scale.z = 2 * h + 1; this.ck.forEach((q, k) => q.position.z = k ? h : -h); this.area.position.set((X + L) / 2, .06, 0); this.area.scale.set(X - L, 1, 2 * h); this.am2.color.set(this.sg > 0 ? C.pos : C.neg); this.am2.opacity = .07 + .16 * Math.min(1, Math.abs(this.phi) / .06);
    const [a, b] = this.wires, n = (x, z) => v3(x, 0, z).normalize(); const rr = App.d2 ? 1 : .5, t = q => ({ p: m.clone().add(laid('g', q * .62, .63, .58)), d: n(q * .15, 1), r: rr }); this.wireUp([{ w: a, E: [{ p: v3(L, .5, h), d: n(-1, .1) }, t(-1)] }, { w: b, E: [t(1), { p: v3(L, .5, -h), d: n(-1, -.1) }] }], [[m.x - 1.18, m.z - (App.d2 ? 1.2 : .65), m.x + 1.18, m.z + (App.d2 ? 1.16 : .82)], [L - .15, -h - .15, 5.4, h + .15]], dt);
    const key = [this.B, this.sg, h, C.B, this.on('lines'), App.d2].join(); if (key !== this.lk) { this.lk = key; const o = []; if (this.on('lines') && this.B > 0 && !App.d2) { const sp = lerp(2.3, 1.45, this.B); for (let x = -13; x <= 13; x += sp) for (let z = -8; z <= 6; z += sp) { const t = v3(x, 6.5, z), u = v3(x, .03, z); o.push(this.sg > 0 ? [t, u] : [u, t]); } } this.ln.set(o, C.L, .015, [.5]); }
    const vis = Math.abs(this.i) > .012 * this.range, cx = Math.max((X + L) / 2, -3), S = 1 + 1.7 * Math.tanh(this.B * 1.6), up = this.i < 0; this.lab = []; const put = (A, ok, p, q, col, s, sub) => { if (ok && A.set(p, q, col)) this.lab.push([p.clone().lerp(q, .6), s, col, sub, q.x - p.x]); else A.hide(); }; const lo = v3(cx + .6, .1, 0), hi = v3(cx + .6, S, 0); put(this.aB, this.on('B') && this.B > 0, this.sg > 0 ? hi : lo, this.sg > 0 ? lo : hi, C.B, 'B'); const k = .7 + 1.5 * Math.tanh(Math.abs(this.i) / this.range), l2 = v3(cx - .7, .1, .2), h2 = v3(cx - .7, k, .2); put(this.aC, this.on('Bc') && vis, up ? l2 : h2, up ? h2 : l2, C.Bc, 'B', 'c');
    const s = Math.sign(this.v), vL = s * (.7 + 1.5 * Math.tanh(Math.abs(this.v) * 2)), fL = -s * (.6 + 1.2 * Math.tanh(this.i ** 2 / this.range ** 2)); put(this.aV, this.on('v') && Math.abs(this.v) > .01, v3(X, .45, h * .5), v3(X + vL, .45, h * .5), C.v, 'v'); put(this.aF, this.on('F') && vis, v3(X, .45, -h * .45), v3(X + fL, .45, -h * .45), C.F, 'F');
    this.fl.begin(C.dot); if (vis && this.on('I')) { const P = [v3(L, .3, -h), v3(X, .3, -h), v3(X, .58, -h), v3(X, .58, h), v3(X, .3, h), v3(L, .3, h)], l = [0]; for (let q = 1; q < P.length; q++) l.push(l[q - 1] + P[q].distanceTo(P[q - 1])); const sg = Math.sign(this.i), ph = this.ph / 90; this.fl.run({ p: P, l, L: l.at(-1) }, ph, sg, .5); this.fl.run(a.tr, ph, sg, .5); this.fl.run(b.tr, ph, sg, .5); } this.fl.end();
  }
  /** 2D nhìn từ trên: ⊗ là từ trường hướng vào, ⊙ là hướng ra khỏi mặt bàn */
  marks() { const s = View.px * lerp(1.7, 1.05, this.B), r = Math.min(9, s * .16), o = View.p(v3(.3, 0, 0)); g.save(); g.strokeStyle = g.fillStyle = C.L; g.globalAlpha = .34; g.lineWidth = 1.6; for (let x = o.x % s; x < View.w; x += s) for (let y = o.y % s; y < View.h; y += s) { g.beginPath(); g.arc(x, y, r, 0, TAU); if (this.sg > 0) { const d = r * .7; g.moveTo(x - d, y - d); g.lineTo(x + d, y + d); g.moveTo(x + d, y - d); g.lineTo(x - d, y + d); g.stroke(); } else { g.stroke(); g.beginPath(); g.arc(x, y, r * .28, 0, TAU); g.fill(); } } g.restore(); }
  over() { const h = this.l / 10, X = this.x / 5, sm = View.w < 560; if (App.d2 && this.on('lines') && this.B > 0) this.marks(); for (const [p, s, col, sub, dx] of this.lab) { if (App.d2 && s === 'B' && !sub) continue; const q = View.p(p); vlabel(s, q.x + (Math.abs(dx) > .1 ? Math.sign(dx) * 10 : 21), q.y - (Math.abs(dx) > .1 ? 24 : 0), col, sm ? 19 : 26, sub); } for (const [t, x, z, dx, dy] of [['M', X, -h - .6, 0, -16], ['N', X, h + .6, 0, 20], ['Q', -4.8, -h, -4, -46], ['P', -4.8, h, 8, 24]]) { const q = View.p(v3(x, .4, z)); text(t, q.x + dx, q.y + dy, sm ? 17 : 22, C.ink, 'center', 800); } this.tip(View.p(v3(X, .5, 0)), 'Kéo thanh MN'); }
  pick(p) { const h = this.l / 10, w = View.w < 560 ? .6 : .4; return View.box(View.ray(p.x, p.y), v3(this.x / 5, 0, 0), [-w, 0, -h - .8], [w, .9, h + .8]) !== null; }
  px(p) { return (View.hit(p, v3(0, .45, 0), UP)?.x || 0) * 5; }
  hover(p) { return this.pick(p) ? 'ew-resize' : null; }
  down(p) { if (!this.pick(p)) return null; this.touched = true; this.auto = false; this.tx = this.x; const d = this.x - this.px(p); return { move: q => this.tx = clamp(this.px(q) + d, -12, 22) }; }
  controls() {
    const s = this; return [{ t: 'b', o: [{ l: () => s.auto ? 'Tạm dừng' : 'Chạy đều', on: () => s.auto, hot: 1, f: () => { s.auto = !s.auto; s.touched = true; } }, { l: () => 'Đảo chiều B', f: () => { s.sg *= -1; s.der.hold(); } }, { l: () => 'Đặt lại', f: () => s.reset() }] },
      { t: 'r', l: 'Tốc độ khi chạy đều ' + it('v'), u: 'm/s', min: .05, max: 1, step: .05, d: 2, get: () => s.va, set: v => s.va = v }, { t: 'r', l: 'Cảm ứng từ ' + it('B'), u: 'T', min: 0, max: 1, step: .05, d: 2, get: () => s.B, set: v => { s.B = v; s.der.hold(); } }, { t: 'r', l: 'Chiều dài thanh ' + it('l'), u: 'cm', min: 10, max: 30, step: 1, d: 0, get: () => s.l, set: v => { s.l = v; s.der.hold(); } }, { t: 'r', l: 'Điện trở mạch ' + it('R'), u: 'Ω', min: .5, max: 5, step: .1, d: 1, get: () => s.R, set: v => s.R = v }, { t: 's', l: 'Thang đo ampe kế', o: [[.03, '±30 mA'], [.3, '±300 mA']], get: () => s.range, set: v => s.range = v }];
  }
  formula() { return `|${it('e')}<sub>c</sub>| = ${it('B·l·v')} = ${fmt(this.B)} × ${fmt(this.l / 100)} × ${fmt(Math.abs(this.v))} = <b>${si(this.B * this.l / 100 * Math.abs(this.v), 'V')}</b> &nbsp; ${it('F')} = ${it('B·i·l')} = <b>${si(Math.abs(this.B * this.i * this.l / 100), 'N')}</b>`; }
  reads() { return [[it('S'), fmt(this.l * (this.x + 24), 0) + ' cm²', 'Diện tích mạch kín'], [Phi, si(this.phi, 'Wb'), 'Từ thông qua mạch'], [ec_, si(this.e, 'V'), 'Suất điện động cảm ứng'], [ic_, si(this.i, 'A'), 'Dòng điện cảm ứng'], [`|${ic_}|<sub>max</sub>`, si(this.pk.i, 'A'), 'Dòng điện cảm ứng lớn nhất đã đo']]; }
  hint() { if (this.B === 0) return 'Không có từ trường nên không có dòng điện cảm ứng.'; if (!this.wired) return Math.abs(this.v) > .01 ? 'MN chuyển động nên có suất điện động cảm ứng, nhưng mạch hở nên không có dòng điện. Bấm nút đỏ để lắp dây.' : 'Mạch đang hở. Bấm nút tròn đỏ ở đầu dây để lắp dây vào ampe kế và ray.'; if (Math.abs(this.i) < .012 * this.range) return `Thanh MN đứng yên → S không đổi → ${Phi} không đổi → không có dòng điện cảm ứng. Hãy kéo thanh MN.`; const u = this.v > 0; return `MN sang ${u ? 'phải' : 'trái'} → S ${u ? 'tăng' : 'giảm'} → |${Phi}| <b class="${u ? 'up' : 'dn'}">${u ? 'tăng' : 'giảm'}</b> → ${Bc} <b>${u ? 'ngược' : 'cùng'} chiều</b> ${B_} → dòng điện trong thanh chạy từ ${this.i > 0 ? 'M đến N' : 'N đến M'}. Lực từ ${vec('F')} cản chuyển động.${Math.abs(this.i) > this.range * 1.05 ? ' <b class="cC">Kim vượt thang đo.</b>' : ''}`; }
  plot() { return { kind: 'time', a: 'Φ', b: 'e', ca: 'B', cb: 'I', ua: 'Wb', ub: 'V', ma: 1e-3, mb: 2e-3 }; }
  record() { const p = this.pk; this.pk = { i: 0, e: 0 }; return { 'B (T)': fmt(this.B * this.sg), 'l (cm)': this.l, 'v (m/s)': this.auto ? fmt(this.va) : 'kéo tay', 'R (Ω)': fmt(this.R, 1), '|i| max (mA)': fmt(p.i * 1e3, 1) }; }
  notes() { return ['Từ trường đều, thẳng đứng. Pháp tuyến của mạch chọn hướng xuống nên Φ > 0 khi B hướng xuống.', 'Bỏ qua ma sát và điện trở tiếp xúc; R là điện trở của toàn mạch, coi như không đổi.', 'Lực từ F = B·i·l luôn ngược chiều chuyển động, đúng tinh thần định luật Lenz.']; }
}

/* ---------- 3.4 Máy phát điện xoay chiều ---------- */
class GenScene extends Scene {
  constructor() { super(); this.id = 'gen'; this.layers = { lines: { c: 'L', t: 'Đường sức từ', on: true }, B: { c: 'B', t: 'Vectơ B', on: true }, n: { c: 'n', t: 'Vectơ pháp tuyến n', on: true }, I: { c: 'I', t: 'Chiều dòng điện', on: true }, lb: { c: 'mute', t: 'Tên bộ phận', on: false } }; this.nd = new Needle(20, .8); this.missions = [['Kéo khung dây quay bằng tay để đèn loé sáng', () => this.held && this.br > .06], ['Tăng tần số để suất điện động cực đại vượt 15 V', () => this.auto && this.E0 > 15], ['Quay tay qua vị trí Φ = 0: tại đó |e| lớn nhất', () => this.held && Math.abs(Math.cos(this.a)) < .12 && Math.abs(this.e) > .95 * this.E0 && this.E0 > 1], ['Đổi sang cổ góp bán khuyên: dòng qua đèn chỉ còn một chiều', () => this.dc && Math.abs(this.i) > .05]]; this.build(); this.reset(); }
  reset() { this.B = .4; this.S = .04; this.N = 100; this.f = .6; this.R = 24; this.auto = true; this.dc = false; this.a = 30 * D2R; this.w = 0; this.held = false; this.e = this.i = this.x = this.phi = this.br = 0; this.ph = this.ph2 = 0; this.hist = []; }
  get E0() { return this.N * this.B * this.S * Math.abs(this.auto ? TAU * this.f : this.w); }
  step(dt) {
    this.t += dt; if (this.auto) { this.w = TAU * this.f; this.a += this.w * dt; } else if (this.held) { const w = (this.a - (this.a0 ?? this.a)) / dt; this.w = lerp(this.w, PhysicsEngine.safe(w), 1 - Math.exp(-dt / .06)); } else { this.w *= Math.exp(-dt / .9); if (Math.abs(this.w) < .02) this.w = 0; this.a += this.w * dt; } this.a0 = this.a;
    this.phi = PhysicsEngine.flux(this.B, this.S, this.a, this.N); // e = −dΦ/dt = NBSω·sinα
    this.e = PhysicsEngine.emf(1, -this.N * this.B * this.S * Math.sin(this.a) * this.w); this.i = this.wireOK ? PhysicsEngine.current(this.e, this.R) : 0; this.x = this.dc ? Math.abs(this.i) : this.i;
    this.br = lerp(this.br, clamp((this.i * this.i * this.R) / 6, 0, 1.4), 1 - Math.exp(-dt / .03)); this.nd.step(this.x / 1.5, dt); this.ph += 190 * Math.tanh(this.i * 2) * dt; this.ph2 += 190 * Math.tanh(this.x * 2) * dt; this.push(this.phi, this.dc ? Math.abs(this.e) : this.e);
  }
  /* Mô hình dựng theo ứng dụng "Máy phát điện" trước đây: hai cực cong, khung nhiều vòng, vành khuyên, chổi quét, bóng đèn */
  build() {
    const r = this.root; this.floorY = -1.75; this.yaw = this.yaw0 = .6; this.pitch = this.pit0 = .6; const mt = .85, z = Math.asin(mt / 1.6), t = Math.asin(mt / 2.3);
    for (const [s, m, c] of [[-1, M.N, 'N'], [1, M.S, 'S']]) { const q = new T.Shape(); if (s > 0) { q.absarc(0, 0, 2.3, -t, t, false); q.absarc(0, 0, 1.6, z, -z, true); } else { q.absarc(0, 0, 2.3, PI - t, PI + t, false); q.absarc(0, 0, 1.6, PI + z, PI - z, true); } q.closePath(); add(r, extrude(q, 1.7, .04), m, 0, 0, -.95); const l = letterPanel(c, .62); l.position.set(s * 1.93, 0, .8); r.add(l); }
    this.rot = grp(r); this.cl = grp(this.rot); const ax = new T.Basic({ color: '#b9cde0', toneMapped: false }); for (let k = -3.4; k < 3.2; k += .2) add(r, cyl(.012, .12, 8).rotateX(PI / 2), ax, 0, 0, k).castShadow = false; this.ax = ax;
    this.halo = add(r, new T.Torus(4.1, .022, 8, 140).rotateX(PI / 2), new T.Basic({ color: '#4cc9ff', toneMapped: false, transparent: true, opacity: .75 }), .9, this.floorY + .02, .5); this.halo2 = add(r, new T.Ring(3.95, 4.25, 140).rotateX(-PI / 2), new T.Basic({ color: '#4cc9ff', toneMapped: false, transparent: true, opacity: .16, depthWrite: false }), .9, this.floorY + .015, .5);
    this.dm = new T.Basic({ transparent: true, side: T.DSide, toneMapped: false, depthWrite: false }); this.face = new T.Mesh(new T.Plane(1, 1).rotateY(PI / 2), this.dm); this.face.renderOrder = 4; this.rot.add(this.face); this.gA = grp(this.rot); this.gD = grp(this.rot);
    const ring = (o, i, a, b, d, zc, par) => { const q = new T.Shape(); q.absarc(0, 0, o, a, b, false); q.absarc(0, 0, i, b, a, true); add(par, extrude(q, d, .01), M.brass, 0, 0, zc - d / 2); }; for (const k of [1.85, 2.5]) { ring(.42, .29, 0, TAU - 1e-4, .3, k, this.gA); } const e = 9 * D2R; ring(.42, .29, e, PI - e, .44, 2.2, this.gD); ring(.42, .29, PI + e, TAU - e, .44, 2.2, this.gD);
    const br = (par, s, k) => { add(par, box(.08, .2, .2, .015), M.ni, s * .46, 0, k); add(par, box(.4, .3, .3, .035), M.dark, s * .69, 0, k); for (const q of [.6, .78]) add(par, box(.04, .33, .33, .012), M.brass, s * q, 0, k); add(par, cyl(.075, .16, 20).rotateZ(PI / 2), M.steel, s * .95, 0, k); }; this.bA = grp(r); br(this.bA, 1, 1.85); br(this.bA, 1, 2.5); this.bD = grp(r); br(this.bD, -1, 2.2); br(this.bD, 1, 2.2);
    this.ln = new Lines(r, 60); this.aB = new Arr(r, .06); this.aN = new Arr(r, .06); this.fl = new Flow(r, 140, .085); this.lamp = new Bulb(r, 1.35, true); this.wv = [0, 1].map(() => add(r, new T.Geo(), M.cu));
  }
  fitPts() { return [...(this.dc ? [v3(-1.9, -1.6, 2.4), v3(-1.9, .1, 2.4), v3(3, -1.7, 2.4)] : []), v3(-2.4, .9, -.9), v3(-2.4, -1, .8), v3(2.3, 1.1, -1), v3(0, .5, 3.1), v3(0, -.6, 3.1), v3(4.3, 0, 2.7), v3(4.2, 1.4, .5), v3(1.5, -1.5, 3)]; }
  get wireOK() { return true; }
  /** Dây mạch ngoài: hai thanh đồng gọn, bo góc, từ chổi quét thẳng tới bóng đèn */
  ext() { if (this.xk === this.dc) return; this.xk = this.dc; const V = (...p) => p.map(q => v3(...q)), P = this.dc ? [V([-1, 0, 2.2], [-1.6, 0, 2.2], [-1.6, -1.45, 2.2], [2.3, -1.45, 2.2], [2.3, -1.2, 2.2]), V([2.42, -.98, 2.2], [2.9, -.98, 2.2], [2.9, 0, 2.2], [1, 0, 2.2])] : [V([1, 0, 1.85], [3, 0, 1.85], [3, .06, .55], [3.62, .06, .55]), V([3.75, -.12, .55], [3.75, -.12, 2.5], [3.75, 0, 2.5], [1, 0, 2.5])]; this.lamp.o.position.copy(this.dc ? v3(2.3, -1.25, 2.2) : v3(3.75, -.2, .55));
    this.wt = P.map((p, k) => { const o = [p[0]]; for (let q = 1; q < p.length - 1; q++) { const a = p[q - 1], b = p[q], c = p[q + 1], r = Math.min(.22, b.distanceTo(a) / 2, b.distanceTo(c) / 2), s = b.clone().lerp(a, r / b.distanceTo(a)), e = b.clone().lerp(c, r / b.distanceTo(c)); for (let m = 0; m <= 6; m++) { const t = m / 6; o.push(s.clone().lerp(b, t).lerp(b.clone().lerp(e, t), t)); } } o.push(p.at(-1)); const cv = new T.Catmull(o, false, 'centripetal'); this.wv[k].geometry.dispose(); this.wv[k].geometry = new T.Tube(cv, 220, .05, 24); return track(cv, 90); }); }
  coil() {
    const B0 = lerp(.78, 1.2, clamp((this.S - .02) / .035, 0, 1)), n = Math.round(3 + 17 * (this.N - 10) / 290), key = [B0.toFixed(3), n, this.dc].join(); if (key === this.ck) return; this.ck = key; this.cl.children.slice().forEach(m => { m.geometry.dispose(); this.cl.remove(m); }); const zt = s => this.dc ? 2.05 : s > 0 ? 1.85 : 2.5;
    // đường dây bo góc: từ vành trong, ra khung, vòng qua phía sau, trở lại vành ngoài
    const path = (x, f = 0) => { const B = B0 + f, P = [[-.31, zt(-1)], [-.2, zt(-1) - .1], [-.2, 1.32], [-B, 1.32], [-B, -1.15], [B, -1.15], [B, 1.32], [.2, 1.32], [.2, zt(1) - .1], [.31, zt(1)]], o = [], R = .2; P.forEach((p, k) => { if (!k || k === P.length - 1) return o.push(v3(x, p[0], p[1])); const a = P[k - 1], b = P[k + 1], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), r = Math.min(R, la / 2, lb / 2), s = [p[0] + (a[0] - p[0]) / la * r, p[1] + (a[1] - p[1]) / la * r], e = [p[0] + (b[0] - p[0]) / lb * r, p[1] + (b[1] - p[1]) / lb * r]; for (let q = 0; q <= 5; q++) { const t = q / 5, u = 1 - t; o.push(v3(x, u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1])); } }); return o; };
    for (let k = 0; k < n; k++) add(this.cl, new T.Tube(new T.Catmull(path((k % 5 - 2) * .068, Math.floor(k / 5) * .06), false, 'centripetal'), 210, .029, 9), M.cu); const top = Math.floor((n - 1) / 5) * .06; this.ct = track(new T.Catmull(path(0, top), false, 'centripetal'), 160); this.face.scale.set(1, 2 * B0, 2.4); this.face.position.z = .085; this.hB = B0;
  }
  sync(dt) {
    this.coil(); this.ext(); const a = this.a, k = Math.cos(a), F = -1.95; this.rot.rotation.z = a; this.gA.visible = this.bA.visible = !this.dc; this.gD.visible = this.bD.visible = this.dc; this.dm.color.set(k >= 0 ? C.pos : C.neg); this.dm.opacity = .05 + .15 * Math.abs(k); this.lamp.set(Math.min(1, this.br)); this.ax.color.set(C.mute);
    const key = [this.B, C.B, this.on('lines')].join(); if (key !== this.lk) { this.lk = key; const o = [], m = Math.round(3 + 4 * this.B); if (this.on('lines')) for (let q = 0; q < m; q++) for (const z of [-.7, 0, .6]) { const y = -.76 + 1.52 * q / (m - 1), X = Math.sqrt(2.56 - y * y) - .02; o.push([v3(-X, y, z), v3(X, y, z)]); } this.ln.set(o, C.L, .02, [.34]); }
    this.on('B') ? this.aB.set(v3(), v3(1.45, 0, 0), C.B) : this.aB.hide(); this.nt = v3(Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0); this.on('n') ? this.aN.set(v3(), this.nt, C.n) : this.aN.hide();
    this.fl.begin(C.dot); if (this.on('I') && Math.abs(this.i) > .008) { this.rot.updateMatrixWorld(); if (!this.cw || this.cwk !== this.ck) { this.cwk = this.ck; this.cw = { p: this.ct.p.map(p => p.clone()), l: this.ct.l, L: this.ct.L }; } this.cw.p.forEach((p, q) => p.copy(this.ct.p[q]).applyMatrix4(this.rot.matrixWorld)); this.fl.run(this.cw, this.ph / 90, Math.sign(this.i), .6); for (const w of this.wt) this.fl.run(w, this.ph2 / 90, Math.sign(this.x), .55); } this.fl.end();
  }
  over() { if (this.on('B')) { const q = View.p(v3(1.45, 0, 0)); vlabel('B', q.x + 6, q.y + 22, C.B, 25); } if (this.on('n')) { const q = View.p(this.nt.clone().multiplyScalar(1.17)); vlabel('n', q.x, q.y, C.n, 25); } if (this.on('lb') && !App.d2) { this.rot.updateMatrixWorld(); const _l = 0, w = v3(0, this.hB, -.2).applyMatrix4(this.rot.matrixWorld), w2 = v3(0, -this.hB, -.2).applyMatrix4(this.rot.matrixWorld); this.tag('Khung dây', w.y > w2.y ? w : w2, 26, -44 - 30 * (1 - Math.abs(Math.cos(this.a)))); this.tag(this.dc ? 'Bán khuyên (cổ góp)' : 'Vành khuyên', v3(-.3, .3, 2.15), -120, -8); this.tag('Chổi quét', v3(this.dc ? -.7 : .72, -.05, this.dc ? 2.2 : 2.5), this.dc ? -110 : -128, 118); } if (!App.d2) this.inset(); this.tip(View.p(v3(-Math.sin(this.a) * this.hB, Math.cos(this.a) * this.hB, .9)), 'Kéo khung để quay'); }
  /** Sơ đồ mặt cắt nhìn dọc trục quay: hai cạnh P, Q của khung, vectơ B và n */
  inset() {
    const sm = View.w < 620, S = sm ? 104 : 142, x0 = 10, y0 = $('formula').offsetTop + $('formula').offsetHeight + 8, cx = x0 + S / 2, cy = y0 + S / 2, a = this.a, R = S * .27; g.save(); g.fillStyle = App.dark ? 'rgba(8,16,30,.8)' : 'rgba(255,255,255,.86)'; g.strokeStyle = C.mute; g.lineWidth = 1; g.beginPath(); g.roundRect(x0, y0, S, S, 12); g.fill(); g.stroke();
    for (const [x, c, t] of [[x0, '#d42a2a', 'N'], [x0 + S - S * .1, '#1f5fd6', 'S']]) { g.fillStyle = c; g.fillRect(x + (x === x0 ? 1 : -1), cy - S * .27, S * .1, S * .54); text(t, x + S * .05, cy, 11, '#fff', 'center', 800, false); } g.strokeStyle = C.L; g.fillStyle = C.L; g.globalAlpha = .7; for (const d of [-.2, .2]) { const y = cy + d * S; g.beginPath(); g.moveTo(x0 + S * .13, y); g.lineTo(x0 + S * .85, y); g.stroke(); g.beginPath(); g.moveTo(x0 + S * .87, y); g.lineTo(x0 + S * .81, y - 3.5); g.lineTo(x0 + S * .81, y + 3.5); g.fill(); } g.globalAlpha = 1;
    const px = -Math.sin(a) * R, py = -Math.cos(a) * R; g.strokeStyle = '#d0702f'; g.lineWidth = 5; g.beginPath(); g.moveTo(cx + px, cy + py); g.lineTo(cx - px, cy - py); g.stroke(); for (const [s, t] of [[1, 'P'], [-1, 'Q']]) { const x = cx + px * s, y = cy + py * s; g.fillStyle = App.dark ? '#0b1626' : '#fff'; g.strokeStyle = '#d0702f'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fill(); g.stroke(); if (Math.abs(this.i) > .008) { const out = s * this.i > 0; g.fillStyle = C.I; g.strokeStyle = C.I; if (out) { g.beginPath(); g.arc(x, y, 2.6, 0, TAU); g.fill(); } else { g.lineWidth = 1.8; g.beginPath(); g.moveTo(x - 3, y - 3); g.lineTo(x + 3, y + 3); g.moveTo(x + 3, y - 3); g.lineTo(x - 3, y + 3); g.stroke(); } g.strokeStyle = '#d0702f'; } text(t, x + px * s * .42 + (Math.abs(px) < 6 ? 11 : 0), y + py * s * .42, 11.5); }
    const v = (t, c, L) => { const x = cx + Math.cos(t) * L, y = cy - Math.sin(t) * L; g.strokeStyle = g.fillStyle = c; g.lineWidth = 2.4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); g.save(); g.translate(x, y); g.rotate(-t); g.beginPath(); g.moveTo(5, 0); g.lineTo(-4, -4); g.lineTo(-4, 4); g.fill(); g.restore(); }; v(0, C.B, S * .24); v(a, C.n, S * .24); g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 3.5, 0, TAU); g.fill(); g.restore();
  }
  ang(p, z) { const h = View.hit(p, v3(0, 0, z), v3(0, 0, 1)); return h ? Math.atan2(h.y, h.x) : 0; }
  pick(p) { const o = View.p(v3(0, 0, .3)); return Math.hypot(p.x - o.x, p.y - o.y) < 1.4 * View.px ? 1.3 : null; }
  hover(p) { return this.pick(p) === null ? null : 'grab'; }
  down(p) { const z = this.pick(p); if (z === null) return null; this.touched = true; this.auto = false; this.held = true; let l = this.ang(p, z); return { move: q => { const n = this.ang(q, z); this.a += Math.atan2(Math.sin(n - l), Math.cos(n - l)); l = n; }, up: () => { this.held = false; } }; }
  controls() { const s = this; return [{ t: 'b', o: [{ l: () => s.auto ? 'Dừng máy' : 'Quay đều', on: () => s.auto, hot: 1, f: () => s.auto = !s.auto }, { l: () => 'Đặt lại', f: () => s.reset() }] }, { t: 'r', l: 'Tần số quay ' + it('f'), u: 'Hz', min: .1, max: 3, step: .1, d: 1, get: () => s.f, set: v => { s.f = v; s.auto = true; } }, { t: 'r', l: 'Cảm ứng từ ' + it('B'), u: 'T', min: .1, max: 1, step: .05, d: 2, get: () => s.B, set: v => s.B = v }, { t: 'r', l: 'Diện tích khung ' + it('S'), u: 'm²', min: .02, max: .055, step: .005, d: 3, get: () => s.S, set: v => s.S = v }, { t: 'r', l: 'Số vòng dây ' + it('N'), u: 'vòng', min: 10, max: 300, step: 10, d: 0, get: () => s.N, set: v => s.N = v }, { t: 'r', l: 'Điện trở mạch ' + it('R'), u: 'Ω', min: 10, max: 100, step: 2, d: 0, get: () => s.R, set: v => s.R = v }, { t: 's', l: 'Bộ phận góp điện', o: [[0, 'Vành khuyên (AC)'], [1, 'Bán khuyên (DC)']], get: () => +s.dc, set: v => { s.dc = !!v; App.fit(); } }]; }
  formula() { return `${it('E')}<sub>0</sub> = ${it('N·B·S·ω')} = ${this.N} × ${fmt(this.B)} × ${fmt(this.S, 3)} × ${fmt(Math.abs(this.w))} rad/s = <b>${si(this.E0, 'V')}</b> &nbsp; ${it('e')}<sub>c</sub> = ${it('E')}<sub>0</sub>sin${it('α')} = <b class="cI">${si(this.e, 'V')}</b>`; }
  reads() { const d = ((this.a / D2R) % 360 + 360) % 360; return [[it('α'), fmt(d, 0) + '°', 'Góc giữa vectơ pháp tuyến n và B'], [Phi, si(this.phi, 'Wb'), 'Từ thông qua khung dây'], [ec_, si(this.e, 'V'), 'Suất điện động cảm ứng'], [it('i'), si(this.x, 'A'), 'Dòng điện qua đèn'], [it('E'), si(this.E0 / Math.SQRT2, 'V'), 'Suất điện động hiệu dụng']]; }
  hint() { if (Math.abs(this.w) < .05) return `Khung đứng yên → ${Phi} không đổi → đèn tắt. Hãy kéo khung dây hoặc bấm QUAY ĐỀU.`; if (!this.wireOK) return 'Khung quay nên vẫn có suất điện động, nhưng mạch ngoài đang hở: đèn tắt, không có dòng điện. Bấm nút đỏ để lắp dây.'; const k = Math.abs(Math.sin(this.a)); if (k > .97) return `Mặt khung song song với ${B_}: ${Phi} = 0 nhưng biến thiên <b>nhanh nhất</b> → |${it('e')}<sub>c</sub>| cực đại, đèn sáng nhất.`; if (k < .2) return `Mặt khung vuông góc với ${B_}: |${Phi}| cực đại nhưng hầu như không biến thiên → ${it('e')}<sub>c</sub> ≈ 0 và <b>dòng điện trong khung đổi chiều</b>.`; return this.dc ? 'Cổ góp bán khuyên đổi đầu nối mỗi nửa vòng → dòng điện ở mạch ngoài chỉ chạy một chiều nhưng nhấp nháy.' : `Khung quay → ${it('α')} thay đổi → ${Phi} biến thiên điều hoà → dòng điện xoay chiều, đổi chiều sau mỗi nửa vòng.`; }
  plot() { return { kind: 'time', a: 'Φ', b: 'e', ca: 'B', cb: 'I', ua: 'Wb', ub: 'V', ma: .02, mb: .5 }; }
  record() { return { 'f (Hz)': this.auto ? fmt(this.f, 1) : 'quay tay', 'B (T)': fmt(this.B), 'S (m²)': fmt(this.S, 3), 'N': this.N, 'E₀ (V)': fmt(this.E0, 2) }; }
  notes() { return ['Từ trường giữa hai cực coi là đều. Φ = N·B·S·cosα; e = N·B·S·ω·sinα.', 'Đèn 12 V – 6 W; độ sáng tỉ lệ với công suất i²R tức thời. Máy phát thật dùng f = 50 Hz nên mắt không thấy đèn nhấp nháy.', 'Khi quay tay, tốc độ góc được làm mượt nhẹ để số chỉ không bị giật.']; }
}

/* ---------- 3.5 Máy biến áp ---------- */
class TrafoScene extends Scene {
  constructor() { super(); this.id = 'trafo'; this.layers = { flux: { c: 'B', t: 'Từ thông trong lõi', on: true }, I: { c: 'I', t: 'Dòng điện', on: true } }; this.missions = [['Hạ áp 220 V xuống 12 V để đèn 12 V sáng bình thường', () => this.lamp === 12 && this.U1 > 200 && Math.abs(this.U2 - 12) < .4], ['Tạo máy tăng áp: U₂ > U₁', () => this.U2 > this.U1 * 1.05 && this.U1 > 1], ['Dùng nguồn một chiều: vì sao đèn không sáng?', () => this.dc && this.U1 > 1], ['Tìm điện áp làm đèn bị cháy rồi thay bóng khác', () => this.burnt]]; this.build(); this.reset(); }
  reset() { this.U1 = 220; this.N1 = 1100; this.N2 = 40; this.dc = false; this.lamp = 12; this.burnt = false; this.hot = 0; this.s = 0; this.ph = [0, 0, 0]; this.br = 0; this.hist = []; }
  get U2() { return this.dc || !this.okS ? 0 : this.U1 * this.N2 / this.N1; } get RL() { return this.lamp === 12 ? 12 : 807; } get I2() { return this.burnt || !this.okL ? 0 : this.U2 / this.RL; } get I1() { return !this.okS ? 0 : this.dc ? this.U1 / 40 : this.I2 * this.N2 / this.N1; }
  step(dt) { this.t += dt; const s = Math.sin(TAU * .5 * this.t); this.s = s; const cs = this.dc ? 0 : -Math.cos(TAU * .5 * this.t); this.cs = this.dc ? (this.U1 ? 1 : 0) : cs; const T = clamp((this.U2 / this.lamp) ** 2, 0, 3); this.br = lerp(this.br, this.burnt || !this.okL ? 0 : Math.min(1.2, T), 1 - Math.exp(-dt / .12)); if (this.U2 > this.lamp * 1.45 && !this.burnt && this.okL) { this.hot += dt; if (this.hot > .9) { this.burnt = true; toast('Bóng đèn bị cháy vì điện áp vượt quá định mức.'); } } else this.hot = 0; const v = this.dc ? 1 : s; this.ph[0] += 130 * v * Math.tanh(this.I1 * 6 + (this.U1 ? .25 : 0)) * dt; this.ph[1] += 130 * (this.dc ? 0 : s) * Math.tanh(this.I2 * 3) * dt; this.ph[2] += 110 * (this.dc ? 0 : cs) * dt; const k = Math.SQRT2; this.push(this.dc ? this.U1 : this.U1 * k * s, this.U2 * k * s); }
  build() {
    const r = this.root; this.yaw = this.yaw0 = -24 * D2R; this.pitch = this.pit0 = 26 * D2R; const s = polyShape([[-2.2, 0], [2.2, 0], [2.2, 3.6], [-2.2, 3.6]]), h = new T.Hole(); [[-1.1, .85], [-1.1, 2.75], [1.1, 2.75], [1.1, .85]].forEach(([x, y], k) => k ? h.lineTo(x, y) : h.moveTo(x, y)); h.closePath(); s.holes.push(h); // lõi ghép từ 17 lá thép mỏng, xen kẽ hai sắc thép để thấy rõ từng lá
    { const n = 17, p = .9 / n, ge = extrude(s, p * .7, 0); for (let k = 0; k < n; k++) add(r, ge, k % 2 ? M.sheetB : M.sheetA, 0, .12, -.45 + k * p); }
add(r, box(4.9, .12, 1.9, .04), M.slate, 0, .06, 0);
    const lp = (() => { const a = .61, b = .51, c = .12, p = []; for (const [x, z, q] of [[a - c, b - c, 0], [c - a, b - c, 1], [c - a, c - b, 2], [a - c, c - b, 3]]) for (let k = 0; k <= 4; k++) { const t = (q + k / 4) * PI / 2; p.push(v3(x + c * Math.cos(t), 0, z + c * Math.sin(t))); } return new T.Tube(new T.Catmull(p, true, 'centripetal'), 100, .044, 10, true); })(); this.cu = [M.cu, std('#ffc65a', .5, .3)].map(m => { const i = new T.Inst(lp, m, 100); i.castShadow = true; i.frustumCulled = false; r.add(i); return i; });
    for (const x of [-1.65, 1.65]) { add(r, box(1.2, .2, .42, .04), M.dark, x, .22, .95); binding(r, x - .36, .32, .95, x < 0 ? 'red' : 'black'); binding(r, x + .36, .32, .95, x < 0 ? 'black' : 'red'); } for (const [x, m] of [[-1.65, M.cu], [1.65, this.cu[1].material]]) { add(r, new T.Tube(smooth([v3(x - .36, .36, .95), v3(x - .4, .7, .7), v3(x - .3, .98, .58)]), 20, .035, 7), m); add(r, new T.Tube(smooth([v3(x + .36, .36, .95), v3(x + .62, .8, 1.04), v3(x + .62, 2, 1.04), v3(x + .5, 2.86, .8), v3(x + .4, 2.8, .52)]), 40, .035, 7), m); }
    this.sp = new Supply(r); this.lampO = new Bulb(r, 1.55); this.dm = [0, 1].map(k => { const o = grp(r), f = grp(o, 0, .5, 0); f.rotation.x = -.5; add(f, box(1.9, 1.15, .32, .1), gloss('#f0b429'), 0, 0, 0); add(f, box(1.74, 1, .06, .05), M.dark, 0, 0, .15); const p = new Panel(1.66, .92, 512, (x, w, h, v, dc) => { x.fillStyle = '#1b2228'; x.fillRect(0, 0, w, h); x.fillStyle = '#c4d8bf'; x.beginPath(); x.roundRect(w * .05, h * .07, w * .9, h * .55, 12); x.fill(); x.fillStyle = '#122014'; x.font = `700 ${h * .42}px Consolas,"Courier New",monospace`; x.textAlign = 'right'; x.textBaseline = 'middle'; x.fillText(v, w * .72, h * .36); x.font = `700 ${h * .15}px ${FONT}`; x.textAlign = 'left'; x.fillText('V', w * .75, h * .24); x.fillText(dc === true ? 'DC' : 'AC', w * .75, h * .46); x.fillStyle = '#fff'; x.font = `800 ${h * .21}px ${FONT}`; x.textAlign = 'center'; x.fillText(k ? 'VÔN KẾ U₂' : 'VÔN KẾ U₁', w / 2, h * .81); }); p.mesh.position.z = .185; f.add(p.mesh); return { o, p }; });
    this.fl = new Flow(r, 120, .085); this.fx = new Flow(r, 60, .13); this.wires = [new Wire(r, M.red), new Wire(r, M.black), new Wire(r, M.blue), new Wire(r, M.black)]; const P = [v3(-1.65, .5, .5), v3(-1.65, 3.2, .5), v3(1.65, 3.2, .5), v3(1.65, .5, .5), v3(-1.65, .5, .5)], l = [0]; for (let q = 1; q < 5; q++) l.push(l[q - 1] + P[q].distanceTo(P[q - 1])); this.ft = { p: P, l, L: l[4] };
    this.vw = [M.red, M.black, M.black, M.red].map(m => new Wire(r, m));
  }
  fitPts() { const a = this.pos(); return [...Object.values(a).flatMap(p => [p.clone().add(v3(-1.3, 0, .9)), p.clone().add(v3(1.3, 0, .9))]), v3(-2.2, 3.8, -.5), v3(2.2, 3.8, -.5), a.lamp.clone().add(v3(0, 2, 0))]; }
  pos() { return this.por ? { src: v3(-2.1, 0, 4.1), lamp: v3(2.6, 0, 3), m1: v3(-1.2, 0, 6.2), m2: v3(1.4, 0, 6) } : { src: v3(-5.3, 0, .3), lamp: v3(5.2, 0, .4), m1: v3(-2.6, 0, 3.6), m2: v3(2.6, 0, 3.6) }; }
  get okS() { return !this.wires[0] || this.wires[0].ok && this.wires[1].ok; } get okL() { return !this.wires[2] || this.wires[2].ok && this.wires[3].ok; }
  sync(dt) {
    const A = this.pos(), n = (x, z) => v3(x, 0, z).normalize(); this.sp.o.position.copy(A.src); this.sp.set(this.U1, this.dc ? false : true, 1, 240); this.lampO.o.position.copy(A.lamp); this.lampO.set(Math.min(1, this.br), this.burnt); const V1 = this.okS ? this.U1 : 0; this.dm[0].o.position.copy(A.m1); this.dm[1].o.position.copy(A.m2); this.dm[0].p.set(fmt(V1, V1 < 100 ? 1 : 0), this.dc); this.dm[1].p.set(fmt(this.U2, this.U2 < 100 ? 1 : 0), false);
    // mỗi vòng dây vẽ thành một vòng đồng riêng, 17 vòng một lớp; số vòng vẽ tỉ lệ với N
    [this.N1, this.N2].forEach((N, k) => { const c = clamp(Math.round(N / 22), 3, 90), i = this.cu[k]; if (i.nn === c) return; i.nn = c; for (let q = 0; q < c; q++) { const l = Math.floor(q / 17), m = Math.min(17, c - l * 17), f = l * .084; i.setMatrixAt(q, _m.compose(v3(k ? 1.65 : -1.65, 1.92 + (q % 17 - (m - 1) / 2) * .098, 0), _q.identity(), v3(1 + f / .61, 1, 1 + f / .51))); } i.count = c; i.instanceMatrix.needsUpdate = true; });
    const t = (x, y = .58, z = .95) => v3(x, y, z), [a, b, c, d] = this.wires, sr = q => A.src.clone().add(v3(q, .45, .84)), lm = q => A.lamp.clone().add(v3(q * 1.55, .62, .44)); const E = (p, x = 0) => ({ p, d: n(x, 1) }), back = p => ({ p, d: n(0, -1) }), mt = (m, q) => m.clone().add(v3(q, .3, -.5)), hi = x => E(t(x, .8, .97)), [e, f, k, o] = this.vw;
    this.wireUp([{ w: e, E: [hi(-2.01), back(mt(A.m1, -.36))] }, { w: f, E: [hi(-1.29), back(mt(A.m1, .36))] }, { w: k, E: [hi(1.29), back(mt(A.m2, -.36))] }, { w: o, E: [hi(2.01), back(mt(A.m2, .36))] }, { w: a, E: [E(sr(-.58), .1), E(t(-2.01), -.6)] }, { w: b, E: [E(t(-1.29), .5), E(sr(-1.12), -.1)] }, { w: c, E: [E(t(2.01), .6), E(lm(-.34), -.1)] }, { w: d, E: [E(lm(.34), .1), E(t(1.29), -.5)] }],
      [[A.src.x - 1.45, A.src.z - .65, A.src.x + 1.45, A.src.z + 1], [-2.45, -.95, 2.45, 1.2], [A.lamp.x - .75, A.lamp.z - .62, A.lamp.x + .75, A.lamp.z + .62], ...[A.m1, A.m2].map(m => [m.x - .95, m.z - .5, m.x + .95, m.z + .6])], dt);
    this.fl.begin(C.dot); if (this.on('I')) { const s = this.dc ? 1 : Math.sign(this.s); if (V1 > 0) { this.fl.run(a.tr, this.ph[0] / 90, s, .45); this.fl.run(b.tr, this.ph[0] / 90, s, .45); } if (this.I2 > 1e-4) { this.fl.run(c.tr, this.ph[1] / 90, s, .45); this.fl.run(d.tr, this.ph[1] / 90, s, .45); } } this.fl.end(); this.fx.begin(C.B); if (this.on('flux') && V1 > 0) this.fx.run(this.ft, this.ph[2] / 80, Math.abs(this.cs) < .06 ? 0 : Math.sign(this.cs), .55); this.fx.end();
  }
  over() { const sm = View.w < 560, a = View.p(v3(-1.65, 3.95, 0)), b = View.p(v3(1.65, 3.95, 0)); text('N₁ = ' + this.N1, a.x, a.y, sm ? 14 : 17); text('N₂ = ' + this.N2, b.x, b.y, sm ? 14 : 17); const q = View.p(this.pos().lamp.clone().add(v3(0, 2.3, 0))); text(this.burnt ? 'Đèn đã cháy' : this.lamp === 12 ? 'Đèn 12 V – 12 W' : 'Đèn 220 V – 60 W', q.x, q.y - 6, sm ? 12 : 14, this.burnt ? C.N : C.ink); this.tip(View.p(v3(-1.65, 1.9, .6)), 'Kéo lên xuống để đổi số vòng'); }
  pick(p) { const r = View.ray(p.x, p.y), A = this.pos(); if (View.box(r, A.src, [.42, .32, .6], [1.14, 1.05, 1]) !== null) return 'knob'; if (View.box(r, A.src, [-.3, .2, .6], [.4, .62, .9]) !== null) return 'dcac'; if (View.box(r, v3(-1.65, 1.9, 0), [-.75, -1, -.65], [.75, 1, .65]) !== null) return 'N1'; return View.box(r, v3(1.65, 1.9, 0), [-.75, -1, -.65], [.75, 1, .65]) !== null ? 'N2' : null; }
  hover(p) { const k = this.pick(p); return k ? (k[0] === 'N' ? 'ns-resize' : 'pointer') : null; }
  down(p) { const k = this.pick(p); if (!k) return null; this.touched = true; if (k === 'dcac') { this.dc = !this.dc; Snd.click(); return {}; } if (k === 'knob') { const c = View.p(this.pos().src.clone().add(v3(.78, .66, .8))); return { move: q => { const a = Math.atan2(q.x - c.x, -(q.y - c.y)) / D2R; this.U1 = Math.round(clamp((a + 135) / 270, 0, 1) * 120) * 2; } }; } const v = this[k], lo = k === 'N1' ? 100 : 20; return { move: q => this[k] = clamp(Math.round(v * Math.exp((p.y - q.y) / 80) / 10) * 10, lo, 2000) }; }
  controls() { const s = this, P = (a, b, c, d) => () => { s.U1 = a; s.N1 = b; s.N2 = c; s.lamp = d; s.burnt = false; s.dc = false; }; return [{ t: 'r', l: 'Điện áp vào ' + it('U') + '₁', u: 'V', min: 0, max: 240, step: 2, d: 0, get: () => s.U1, set: v => s.U1 = v }, { t: 'r', l: 'Số vòng sơ cấp ' + it('N') + '₁', u: 'vòng', min: 100, max: 2000, step: 10, d: 0, get: () => s.N1, set: v => s.N1 = v }, { t: 'r', l: 'Số vòng thứ cấp ' + it('N') + '₂', u: 'vòng', min: 20, max: 2000, step: 10, d: 0, get: () => s.N2, set: v => s.N2 = v }, { t: 's', l: 'Nguồn cấp cho cuộn sơ cấp', o: [[0, 'Xoay chiều'], [1, 'Một chiều']], get: () => +s.dc, set: v => s.dc = !!v }, { t: 's', l: 'Bóng đèn', o: [[12, '12 V'], [220, '220 V']], get: () => s.lamp, set: v => { s.lamp = v; s.burnt = false; s.hot = 0; } }, { t: 'b', l: 'Máy có sẵn', o: [{ l: () => 'Hạ áp 220 → 12 V', f: P(220, 1100, 60, 12) }, { l: () => 'Tăng áp 12 → 220 V', f: P(12, 100, 1830, 220) }] }, { t: 'b', o: [{ l: () => 'Thay bóng đèn', f: () => { s.burnt = false; s.hot = 0; } }, { l: () => 'Đặt lại', f: () => s.reset() }] }]; }
  formula() { return this.dc ? `Nguồn một chiều: ΔΦ/Δ${it('t')} = 0 → ${it('U')}₂ = <b>0 V</b>` : `${it('U')}₂ = ${it('U')}₁·${it('N')}₂/${it('N')}₁ = ${fmt(this.U1, 0)} × ${this.N2}/${this.N1} = <b class="cI">${fmt(this.U2, 1)} V</b>`; }
  reads() { return [[`${it('N')}<sub>1</sub>/${it('N')}<sub>2</sub>`, fmt(this.N1 / this.N2, 2), 'Tỉ số vòng dây'], [it('U') + '<sub>2</sub>', fmt(this.U2, 1) + ' V', 'Điện áp ra'], [it('I') + '<sub>1</sub>', si(this.I1, 'A'), 'Dòng điện sơ cấp'], [it('I') + '<sub>2</sub>', si(this.I2, 'A'), 'Dòng điện thứ cấp'], [Phi + '<sub>0</sub>', this.dc ? 'không đổi' : si(this.U1 * Math.SQRT2 / (TAU * 50 * this.N1), 'Wb'), 'Từ thông cực đại trong lõi']]; }
  hint() { if (!this.U1) return 'Tăng điện áp vào U₁ để máy biến áp hoạt động.'; if (!this.okS) return 'Cuộn sơ cấp chưa nối với nguồn. Bấm nút tròn đỏ ở đầu dây để lắp.'; if (!this.okL) return 'Mạch thứ cấp đang hở: vẫn có điện áp U₂ nhưng không có dòng điện, đèn tắt. Bấm nút đỏ để lắp dây.'; if (this.dc) return `Dòng điện một chiều tạo từ thông <b>không đổi</b> trong lõi → cuộn thứ cấp không có suất điện động → đèn tắt. Cuộn sơ cấp thật còn nóng lên rất nhanh.`; if (this.burnt) return 'Bóng đèn đã cháy: U₂ vượt quá điện áp định mức. Giảm U₂ rồi bấm THAY BÓNG ĐÈN.'; const k = this.U2 / this.lamp, m = this.N2 > this.N1 ? 'N₂ > N₁ → máy <b>tăng áp</b>' : this.N2 < this.N1 ? 'N₂ < N₁ → máy <b>hạ áp</b>' : 'N₂ = N₁ → điện áp giữ nguyên'; return `Dòng điện xoay chiều → ${Phi} trong lõi biến thiên → cuộn thứ cấp có suất điện động cảm ứng. ${m}. ${k > 1.45 ? '<b class="cC">Quá áp, đèn sắp cháy!</b>' : k > 1.12 ? 'Đèn sáng quá mức định mức.' : k > .9 ? 'Đèn sáng bình thường.' : k > .3 ? 'Đèn sáng yếu.' : 'Điện áp quá thấp, đèn gần như không sáng.'}`; }
  plot() { return { kind: 'time', a: 'u₁', b: 'u₂', ca: 'a', cb: 'I', ua: 'V', ub: 'V', ma: 1, mb: 1, note: 'chậm 100 lần' }; }
  record() { return { 'U₁ (V)': this.U1, 'N₁': this.N1, 'N₂': this.N2, 'U₂ (V)': fmt(this.U2, 1), 'U₁/U₂': this.U2 ? fmt(this.U1 / this.U2, 2) : '–' }; }
  notes() { return ['Lõi ghép từ nhiều lá thép mỏng cách điện với nhau để giảm hao phí do dòng điện Foucault.', 'Máy biến áp lí tưởng: mọi đường sức chạy trong lõi, bỏ qua hao phí nên U₁/U₂ = N₁/N₂ và U₁I₁ = U₂I₂ khi có tải.', 'Vôn kế chỉ giá trị hiệu dụng. Đồ thị u₁(t), u₂(t) của dòng 50 Hz được làm chậm 100 lần.', 'Chỉ thí nghiệm với điện áp 220 V trong mô phỏng, không tự làm với mạng điện gia đình.']; }
}

/* ============================================================
   5. ỨNG DỤNG: menu, bảng bên, hộp cất đồ, đồ thị, âm thanh, vòng lặp
   ============================================================ */
const $ = id => document.getElementById(id), cv = $('cv'), ov = $('ov'); let toastT;
function toast(s) { const t = $('toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); }
const put = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } }; // chỉ ghi DOM khi nội dung đổi
const mem = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { } } };
const ic = p => `<svg class="i" viewBox="0 0 24 24">${p}</svg>`, ln = d => `<path class="s" d="${d}"/>`, IC = {
  sun: '<circle cx="12" cy="12" r="4.6"/>' + ln('M12 2.2v2.300M12 19.500v2.300M2.200 12h2.300M19.500 12h2.300M5 5l1.700 1.700M17.300 17.300 19 19M5 19l1.700-1.700M17.300 6.700 19 5'), moon: '<path d="M20.500 14.800A8.800 8.800 0 0 1 9.200 3.500a8.900 8.900 0 1 0 11.300 11.300z"/>',
  snd: '<path d="M3 9v6h4l6 4.700V4.300L7 9z"/>' + ln('M16 9a4.300 4.300 0 0 1 0 6M18.700 6.200a8.200 8.200 0 0 1 0 11.600'), mute: '<path d="M3 9v6h4l6 4.700V4.300L7 9z"/>' + ln('m16.500 9.500 5 5M21.500 9.500l-5 5'),
  lock: '<rect x="4.500" y="10.500" width="15" height="10.500" rx="2.300"/>' + ln('M8 10.500V7.700a4 4 0 0 1 8 0v2.800'), unlock: '<rect x="4.500" y="10.500" width="15" height="10.500" rx="2.300"/>' + ln('M8 10.500V7.700a4 4 0 0 1 7.700-1.500'), full: ln('M3.500 9V3.500H9M20.500 9V3.500H15M3.500 15v5.500H9M20.500 15v5.500H15'), exit: ln('M9 3.500V9H3.500M15 3.500V9h5.500M9 20.500V15H3.500M15 20.500V15h5.500'), help: ln('M8.300 8.600a3.800 3.800 0 1 1 5.600 3.500c-1.300.7-1.900 1.400-1.900 2.900') + '<circle cx="12" cy="19.300" r="1.700"/>', down: ln('m6 9 6 6 6-6'),
  play: '<path d="M7 4.200v15.600a.9.9 0 0 0 1.400.7l11.800-7.800a.9.9 0 0 0 0-1.500L8.400 3.500A.9.9 0 0 0 7 4.200z"/>', pause: '<rect x="5.500" y="4" width="4.700" height="16" rx="1.400"/><rect x="13.800" y="4" width="4.700" height="16" rx="1.400"/>', reset: ln('M5 12a7.300 7.300 0 1 0 2.400-5.400') + '<path d="M3.200 3.500v6.200h6.200z"/>', flip: ln('M4 8.500h14M20 15.500H6') + '<path d="m16 4 5.500 4.500L16 13zM8 11l-5.500 4.500L8 20z"/>',
  plug: ln('M12 16v5.500M9 2.500v4M15 2.500v4') + '<path d="M5.500 7h13v3.500a6.500 6.500 0 0 1-13 0z"/>', un: ln('M12 16v5.500M9 2.500v4M15 2.500v4M3 3l18 18') + '<path d="M5.500 7h13v3.500a6.500 6.500 0 0 1-13 0z" opacity=".55"/>', bulb: '<path d="M12 2.500a7 7 0 0 0-4 12.700c.7.500 1 1.200 1 1.800h6c0-.6.300-1.300 1-1.800a7 7 0 0 0-4-12.700zM9 18.500h6v1.200a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2z"/>',
  flux: '<path d="M12 4.500a4 7.500 0 1 0 0 15 4 7.500 0 1 0 0-15zm0 2.700a1.700 4.800 0 1 1 0 9.600 1.700 4.800 0 1 1 0-9.600z" fill-rule="evenodd"/>' + ln('M2 9h5M17 9h5M2 15h5M17 15h5'), mag: '<path d="M4 3.500h5V12a3 3 0 0 0 6 0V3.500h5V12a8 8 0 0 1-16 0z"/>', coils: ln('M4 6v12M7.300 6v12M10.600 6v12M14 6v12M17.300 6v12M20.600 6v12'), rail: ln('M3 6h18M3 18h18M14 3.500v17') + '<path d="m9 8.500-5 3.500 5 3.500z"/>', tool: '<path d="M21 6.600a5.300 5.300 0 0 1-7.200 5l-7 7.700a2.300 2.300 0 0 1-3.300-3.300l7.700-7a5.300 5.300 0 0 1 6.300-7L14.300 5.200l.6 3.700 3.700.600z"/>', gen: '<path d="M13.500 2 4.500 13.500h6L9.500 22l9.500-12h-6.500z"/>', traf: ln('M4 4h16v16H4zM9.500 9h5v6h-5z') + ln('M2 9h5M2 12h5M2 15h5M17 9h5M17 12h5M17 15h5'),
  g: ln('M3.500 3.500v17h17M7 15c2-9 4-9 6 0 1.300 5 3.500 5 6.500-6'), h: '<path d="M12 5C6.500 5 3 9.500 1.700 12 3 14.500 6.500 19 12 19s9-4.500 10.300-7C21 9.500 17.500 5 12 5zm0 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z" fill-rule="evenodd"/>', m: ln('M4 12.500 9.500 18 20.500 6'), s: '<path d="M5 2.500h11l4 4v15H5zm3 7v2.200h9V9.500zm0 5v2.200h9v-2.200z" fill-rule="evenodd"/>', side: ln('M4 6.500h16M4 12h16M4 17.500h16') + '<circle cx="9" cy="6.500" r="2.500"/><circle cx="15" cy="12" r="2.500"/><circle cx="8" cy="17.500" r="2.500"/>', left: ln('m15 5-7 7 7 7'), right: ln('m9 5 7 7-7 7'),
  lines: ln('M12 5C7 1.500 2.500 6 5 10M12 5c5-3.500 9.500 1 7 5M12 19c-5 3.500-9.500-1-7-5M12 19c5 3.500 9.500-1 7-5') + '<rect x="9.700" y="6.500" width="4.600" height="11" rx="1"/>', lb: '<path d="M3 4h9l9 9-8 8-10-9zm4.500 2.700a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600z" fill-rule="evenodd"/>', hit: '<circle cx="12" cy="12" r="3.600"/>' + ln('M12 2.500V6M12 18v3.500M2.500 12H6M18 12h3.500')
};
/** Kí hiệu của từng lớp hiển thị */
const SYM = { B: vec('B'), dB: 'Δ' + vec('B'), Bc: vec('B') + '<sub class="m">c</sub>', I: it('I') + '<sub class="m">c</sub>', n: vec('n'), a: it('α'), v: vec('v'), F: vec('F'), flux: Phi, lines: ic(IC.lines), hit: ic(IC.hit), lb: ic(IC.lb), plug: ic(IC.plug) };
Object.assign(IC, {
  gear: '<path d="M10.200 2h3.600l.5 2.700 1.700.7 2.300-1.600 2.500 2.500-1.600 2.300.7 1.700 2.700.5v3.600l-2.700.5-.7 1.700 1.600 2.300-2.500 2.500-2.300-1.600-1.700.7-.5 2.700h-3.600l-.5-2.700-1.700-.7-2.300 1.600-2.500-2.500 1.600-2.300-.7-1.700-2.700-.5v-3.600l2.700-.5.7-1.700-1.600-2.300 2.500-2.500 2.300 1.600 1.700-.7zM12 8.300a3.700 3.700 0 1 0 0 7.400 3.700 3.700 0 0 0 0-7.400z" fill-rule="evenodd"/>',
  book: ln('M12 6.500C9.500 4.500 6 4.300 3 5v13.500c3-.7 6.500-.5 9 1.500 2.500-2 6-2.200 9-1.500V5c-3-.7-6.500-.5-9 1.500zM12 6.500V20'), lab: ln('M9 3h6M10 3v6L4.500 18.500A1.700 1.700 0 0 0 6 21h12a1.700 1.700 0 0 0 1.500-2.500L14 9V3') + '<path d="M8 15h8l2.500 4.500h-13z"/>', say: '<path d="M4 4h16a1.500 1.500 0 0 1 1.500 1.500v10A1.500 1.500 0 0 1 20 17h-8l-5 4.500V17H4a1.500 1.500 0 0 1-1.500-1.500v-10A1.500 1.500 0 0 1 4 4z"/>'
});
/** Hình kí hiệu của từng thí nghiệm, vẽ màu trong khung 48 x 48 */
const cw = (x, n, c = '#e8843c', y = 13, h = 22) => Array.from({ length: n }, (_, k) => `<ellipse cx="${x + k * 4}" cy="${y + h / 2}" rx="2.600" ry="${h / 2}" fill="none" stroke="${c}" stroke-width="2.200"/>`).join(''), st = (d, w = 2.4, c = 'currentColor') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`, pic = s => `<svg viewBox="0 0 48 48" aria-hidden="true">${s}</svg>`;
const PIC = {
  tn1: pic(cw(26, 5) + '<path d="M2 19h10v10H2z" fill="#2b6be0"/><path d="M12 19h10v10H12z" fill="#e03131"/>' + st('M6 38h13M15 34l4 4-4 4')),
  tn2: pic('<path d="M3 20h42v8H3z" fill="#8c99a8"/><path d="M3 22.700h42M3 25.300h42" stroke="#4d5966" stroke-width="1"/>' + cw(9, 3) + cw(31, 3, '#f2b134') + st('M31 35v6h-4M39 35v6h-4M27 38v6M35 36.500v9', 2)),
  rail: pic(st('M4 12h40M4 36h40M4 12v24', 2.6, '#d3453c') + st('M27 7v34', 4, '#2b6be0') + st('M32 24h11M39 20l4 4-4 4') + st('M12 20l6 6M18 20l-6 6', 2, '#1fa557')),
  free: pic(st('M8 34c0-14 14-2 14-14 0-6 4-9 9-9', 3, '#e03131') + '<path d="M31 6h6v10h-6z" fill="currentColor"/>' + st('M37 9h5M37 13h5', 2.2) + '<path d="M4 34h8v9H4z" fill="currentColor"/>' + st('M34 26v14M27 33h14', 3.4)),
  gen: pic('<path d="M3 13h9v22H3z" fill="#e03131"/><path d="M36 13h9v22h-9z" fill="#2b6be0"/>' + st('M17 33 31 15', 4, '#e8843c') + st('M15 10a16 16 0 0 1 17-1M32 4v5h-5')),
  trafo: pic('<path d="M7 7h34v34H7zM16 16v16h16V16z" fill="#8c99a8" fill-rule="evenodd"/>' + st('M4 15h15M4 20h15M4 25h15M4 30h15', 2.6, '#e8843c') + st('M29 18h15M29 24h15M29 30h15', 2.6, '#f2b134'))
};
/* ---------- Lí thuyết của từng chương ---------- */
const TH = [
  `<h2>Từ thông cho biết từ trường gửi qua một diện tích mạnh hay yếu</h2><p>Khung dây phẳng diện tích ${it('S')} đặt trong từ trường đều ${B_}. Gọi ${it('α')} là góc giữa ${B_} và vectơ pháp tuyến ${vec('n', '')} của mặt khung.</p><div class="eq">${Phi} = ${it('B·S·')}cos${it('α')}</div><p>Khung có ${it('N')} vòng dây: ${Phi} = ${it('N·B·S·')}cos${it('α')}. Đơn vị là vêbe: 1 Wb = 1 T·m².</p><h3>Dấu của từ thông</h3><ul><li>${it('α')} nhọn: ${Phi} &gt; 0.</li><li>${it('α')} = 90°, mặt khung song song với đường sức: ${Phi} = 0.</li><li>${it('α')} tù: ${Phi} &lt; 0.</li></ul><h3>Ba cách làm từ thông biến thiên</h3><ul><li>Thay đổi độ lớn cảm ứng từ ${it('B')}.</li><li>Thay đổi diện tích ${it('S')} của mạch trong từ trường.</li><li>Thay đổi góc ${it('α')}, chẳng hạn quay khung dây.</li></ul>`,
  `<h2>Từ thông qua mạch kín biến thiên thì trong mạch có dòng điện cảm ứng</h2><p>Dòng điện cảm ứng chỉ tồn tại trong thời gian từ thông qua mạch kín biến thiên. Nam châm nằm yên trong ống dây thì từ thông có thể rất lớn, nhưng không có dòng điện cảm ứng.</p><h3>Định luật Lenz: chiều dòng điện cảm ứng</h3><p>Dòng điện cảm ứng có chiều sao cho từ trường ${Bc} do nó sinh ra chống lại sự biến thiên của từ thông ban đầu.</p><ul><li>|${Phi}| tăng: ${Bc} ngược chiều ${B_}.</li><li>|${Phi}| giảm: ${Bc} cùng chiều ${B_}.</li></ul><h3>Định luật Faraday: độ lớn suất điện động cảm ứng</h3><div class="eq">${ec_} = −${it('N')} · Δ${Phi}/Δ${it('t')}</div><p>Từ thông biến thiên càng nhanh thì |${ec_}| càng lớn. Dấu trừ thể hiện định luật Lenz.</p><h3>Thanh dẫn chuyển động trong từ trường</h3><p>Khi thanh dài ${it('l')}, vận tốc ${vec('v')} và ${B_} vuông góc với nhau từng đôi một:</p><div class="eq">|${ec_}| = ${it('B·l·v')}</div>`,
  `<h2>Máy phát điện và máy biến áp đều hoạt động nhờ cảm ứng điện từ</h2><h3>Máy phát điện xoay chiều</h3><p>Khung dây ${it('N')} vòng quay đều với tốc độ góc ${it('ω')} trong từ trường. Từ thông biến thiên điều hoà nên trong khung có suất điện động xoay chiều:</p><div class="eq">${it('e')} = ${it('E')}<sub>0</sub>sin(${it('ωt')} + ${it('φ')}), &nbsp; ${it('E')}<sub>0</sub> = ${it('N·B·S·ω')}</div><p>Hai vành khuyên và chổi quét đưa dòng điện xoay chiều ra mạch ngoài. Thay bằng cổ góp bán khuyên thì dòng điện ở mạch ngoài chỉ chạy một chiều.</p><h3>Máy biến áp</h3><p>Hai cuộn dây quấn trên cùng một lõi thép. Dòng điện xoay chiều ở cuộn sơ cấp tạo từ thông biến thiên trong lõi, làm xuất hiện suất điện động ở cuộn thứ cấp.</p><div class="eq">${it('U')}<sub>1</sub>/${it('U')}<sub>2</sub> = ${it('N')}<sub>1</sub>/${it('N')}<sub>2</sub></div><p>Lõi được ghép từ nhiều lá thép mỏng cách điện với nhau để giảm hao phí do dòng điện Foucault. Máy biến áp không làm việc với dòng điện một chiều không đổi.</p><h3>Ứng dụng khác</h3><ul><li>Bếp từ làm nóng đáy nồi bằng dòng điện Foucault.</li><li>Phanh điện từ, đàn ghi ta điện, micrô điện động, sạc không dây.</li></ul>`
];
const actIcon = l => /dừng/i.test(l) ? 'pause' : /^(Tự|Chạy|Quay)/.test(l) ? 'play' : /^Đảo/.test(l) ? 'flip' : /^Đặt lại/.test(l) ? 'reset' : /^Tháo/.test(l) ? 'un' : /^Lắp/.test(l) ? 'plug' : /^Thay/.test(l) ? 'bulb' : 'reset';

/* ---------- Âm thanh (tự tổng hợp, không cần tệp) ---------- */
const Snd = {
  on: mem.get('cu-snd') !== '0', x: null,
  ctx() { if (!this.on) return null; try { this.x ||= new (window.AudioContext || window.webkitAudioContext)(); if (this.x.state === 'suspended') this.x.resume(); return this.x; } catch { return null; } },
  note(f, t = .08, v = .08, ty = 'triangle', d = 0, f2 = f) { const x = this.ctx(); if (!x) return; const o = x.createOscillator(), a = x.createGain(), s = x.currentTime + d; o.type = ty; o.frequency.setValueAtTime(f, s); o.frequency.exponentialRampToValueAtTime(f2, s + t); a.gain.setValueAtTime(v, s); a.gain.exponentialRampToValueAtTime(1e-4, s + t); o.connect(a).connect(x.destination); o.start(s); o.stop(s + t + .02); },
  click() { this.note(900, .05, .07, 'triangle', 0, 420); }, plug(on) { on ? (this.note(420, .05, .1, 'square', 0, 300), this.note(880, .08, .07, 'triangle', .05)) : this.note(640, .1, .09, 'triangle', 0, 240); }, done() { [660, 880, 1175].forEach((f, k) => this.note(f, .2, .07, 'triangle', k * .1)); },
  /** Tiếng máy: v 0…1 độ lớn, f tần số */
  hum(v, f) { if (!this.x || !this.on) { if (this.h) this.h.a.gain.value = 0; return; } if (!this.h) { const x = this.x, o = x.createOscillator(), l = x.createBiquadFilter(), a = x.createGain(); o.type = 'sawtooth'; l.type = 'lowpass'; l.frequency.value = 260; a.gain.value = 0; o.connect(l).connect(a).connect(x.destination); o.start(); this.h = { o, a }; } this.h.a.gain.setTargetAtTime(v * .035, this.x.currentTime, .08); this.h.o.frequency.setTargetAtTime(f, this.x.currentTime, .08); }
};
const TABS = [['TỪ THÔNG', 'tu-thong', [['flux', '']]], ['HIỆN TƯỢNG CẢM ỨNG ĐIỆN TỪ', 'cam-ung', [['tn1', 'NAM CHÂM VÀ ỐNG DÂY'], ['tn2', 'NAM CHÂM ĐIỆN, HAI CUỘN DÂY'], ['rail', 'THANH DẪN TRÊN RAY'], ['free', 'TỰ LẮP THÍ NGHIỆM']]], ['ỨNG DỤNG', 'ung-dung', [['gen', 'MÁY PHÁT ĐIỆN XOAY CHIỀU'], ['trafo', 'MÁY BIẾN ÁP']]]];
const MAKE = { flux: () => new FluxScene(), tn1: () => new BenchScene('tn1'), tn2: () => new BenchScene('tn2'), free: () => new BenchScene('free'), rail: () => new RailScene(), gen: () => new GenScene(), trafo: () => new TrafoScene() };
const SECS = [['g', 'ĐỒ THỊ', '<canvas id="pc" aria-label="Đồ thị"></canvas>'], ['m', 'NHIỆM VỤ', '<div id="mis"></div>'], ['s', 'SỔ SỐ LIỆU', '<div id="log"></div>']];
const App = {
  sc: {}, tab: 0, last: [0, 0, 0], cur: null, sync: [], drags: new Map(), open_: { g: true, h: true, m: false, s: false }, lock: true, plug: true, thumbs: {}, part: 'tn', d2: mem.get('cu-2d') === '1', tell: mem.get('cu-tell') !== '0',
  /** Đổi giữa mô hình 3D và hình 2D */
  dim(v) { this.d2 = v; mem.set('cu-2d', v ? '1' : '0'); document.documentElement.classList.toggle('d2', v); View.flat(v); this.cur?.view(); this.ground(); this.tools(); if (this.cur) this.size(true); },
  ground() { if (!this.cur) return; const f = this.cur.floorY; View.floor.visible = View.grid.visible = f !== null && !this.d2; View.floor.position.y = f || 0; View.grid.position.y = (f || 0) + .012; },
  /** Hai phần: lí thuyết (lt) và thí nghiệm (tn) */
  show(p) {
    this.part = p; const lt = p === 'lt', Y = $('theory'); Y.hidden = !lt; $('part').replaceChildren(...[['lt', 'book', 'LÍ THUYẾT'], ['tn', 'lab', 'THÍ NGHIỆM']].map(([k, i, l]) => { const b = document.createElement('button'); b.innerHTML = ic(IC[i]) + l; b.setAttribute('aria-pressed', k === p); b.onclick = () => { Snd.click(); this.show(k); if (k === 'lt' && innerWidth <= 900) { $('main').classList.add('nl'); this.handles(); } }; return b; }));
    $('toc').hidden = !lt; $('toc').replaceChildren(...TABS.map(([l, h], k) => { const b = document.createElement('button'); b.className = 'row' + (k === this.tab ? ' sel' : ''); b.innerHTML = ic(IC[['flux', 'mag', 'gen'][k]]) + l; b.onclick = () => { Snd.click(); this.open(k); try { history.replaceState(null, '', '#' + h); } catch { } }; return b; })); $('exp').hidden = $('ctlS').hidden = lt; $('kitS').hidden = lt || this.cur.id !== 'free'; if (lt) { Y.innerHTML = TH[this.tab] + '<button class="pill">MỞ THÍ NGHIỆM</button>'; Y.scrollTop = 0; Y.querySelector('.pill').onclick = () => this.show('tn'); }
  },
  open(t, m) {
    this.tab = t; if (m !== undefined) this.last[t] = m; const id = TABS[t][2][this.last[t]][0]; $('toast').classList.remove('on'); this.drags.forEach(d => d.up?.()); this.drags.clear(); if (this.cur) this.cur.root.visible = false; this.cur = this.sc[id] ||= MAKE[id](); this.cur.root.visible = true;
    const X = $('exp'), E = TABS[t][2]; X.replaceChildren(...(E.length > 1 ? E.map(([id, l], k) => { const b = document.createElement('button'); b.className = k === this.last[t] ? 'sel' : ''; b.innerHTML = PIC[id]; b.title = l; b.setAttribute('aria-label', l); b.setAttribute('aria-pressed', k === this.last[t]); b.onclick = () => { Snd.click(); this.open(t, k); if (innerWidth <= 900 && id !== 'free') { $('main').classList.add('nl'); this.handles(); } }; return b; }) : []));
    [...$('menu').querySelectorAll(':scope>button')].forEach((b, k) => { b.setAttribute('aria-pressed', k === t); b.classList.toggle('sel', k === t); }); this.cur.view(); this.ground(); this.build(); this.stats(); this.show(this.part); this.size(true);
  },
  /** Dựng bảng điều khiển, bảng thiết bị, chú giải theo thí nghiệm hiện hành */
  build() {
    const s = this.cur, C0 = $('ctl'), A = $('act'); C0.replaceChildren(); A.replaceChildren(); this.sync = []; const btn = (q, par) => { const b = document.createElement('button'), big = par === A; b.className = big ? 'sq' : 'pill'; b.onclick = () => { s.touched = true; Snd.click(); q.f(); }; par.append(b); let old; this.sync.push(() => { const l = q.l(); if (l !== old) { old = l; if (big) { b.innerHTML = ic(IC[actIcon(l)]); b.title = l; b.setAttribute('aria-label', l); } else b.textContent = l.toUpperCase(); } if (q.on) { const v = !!q.on(); b.setAttribute('aria-pressed', v); if (big) b.classList.toggle('sel', v); } }); };
    s.controls().forEach((c, n) => {
      if (c.t === 'b' && !c.l) return c.o.forEach(q => btn(q, A)); const d = document.createElement('div'); d.className = 'ctl';
      if (c.t === 'r') { const id = 'r' + n; d.innerHTML = `<label for="${id}"><span>${c.l}</span><output></output></label><input type="range" id="${id}" min="${c.min}" max="${c.max}" step="${c.step}">`; const i = d.querySelector('input'), o = d.querySelector('output'); i.oninput = () => { s.touched = true; c.set(+i.value); }; this.sync.push(() => { const v = c.get(); if (+i.value !== v) i.value = v; const x = fmt(v, c.d) + ' ' + c.u; if (o.textContent !== x) { o.textContent = x; i.setAttribute('aria-valuetext', x); i.style.setProperty('--v', (v - c.min) / (c.max - c.min) * 100 + '%'); } }); }
      if (c.t === 's') { d.innerHTML = `<div class="lb">${c.l}</div><div class="seg" role="group" aria-label="${c.l.replace(/<[^>]+>/g, '')}"></div>`; c.o.forEach(([v, l]) => { const b = document.createElement('button'); b.className = 'pill'; b.textContent = l; b.onclick = () => { s.touched = true; Snd.click(); c.set(v); }; d.lastChild.append(b); this.sync.push(() => { const p = String(c.get() === v); if (b.getAttribute('aria-pressed') !== p) b.setAttribute('aria-pressed', p); }); }); }
      if (c.t === 'b') { d.innerHTML = `<div class="lb">${c.l}</div><div class="seg"></div>`; c.o.forEach(q => btn(q, d.lastChild)); } C0.append(d);
    });
    if (s.wires.length || s.id === 'free') btn({ l: () => s.wired ? 'Tháo hết dây' : 'Lắp hết dây', f: () => { const v = !s.wired; s.allPlugs(v); } }, A);
    this.layers(); this.kit(); this.mis(); this.log();
  },
  layers() { const s = this.cur, L = $('lay'); if (!L) return; const X = Object.entries(s.layers); if (s.wires.length || s.id === 'free') X.push(['plug', { c: 'mute', t: 'Nút tháo, lắp dây', get on() { return App.plug; }, set on(v) { App.plug = v; } }]); L.replaceChildren(...X.map(([k, y]) => { const b = document.createElement('button'), p = () => { b.className = 'sq' + (y.on ? '' : ' off'); b.setAttribute('aria-pressed', y.on); }; b.style.setProperty('--c', `var(--${y.c})`); b.innerHTML = `<span>${SYM[k]}</span>`; if (SYM[k].startsWith('<svg')) b.innerHTML = SYM[k]; b.title = y.t; b.setAttribute('aria-label', y.t); p(); b.onclick = () => { y.on = !y.on; Snd.click(); p(); }; return b; })); },
  /** Kho thiết bị: chỉ có ở phần tự lắp thí nghiệm */
  kit() {
    const s = this.cur, free = s.id === 'free'; $('kitS').hidden = !free || this.part === 'lt'; this.handles(); if (!free) return; $('kit').replaceChildren(...[['wr', 'Dây nối đỏ'], ['wk', 'Dây nối đen'], ...TRAY].map(([k, l]) => { const b = document.createElement('button'), n = s.wires.filter(w => w.col === (k === 'wr' ? 'red' : 'black')).length, W = k === 'wr' || k === 'wk'; b.className = W ? (n ? 'used' : '') : s.active(k) ? 'used' : ''; b.innerHTML = `<img src="${this.thumbs[k] || ''}" alt="">${l}${W && n ? ' (' + n + ')' : ''}`; this.drag(b, k); return b; }));
  },
  inside(p) { return { x: clamp(p.x, 24, View.w - 24), y: clamp(p.y, 30, View.h - 16) }; },
  drag(b, k) {
    let st = null, dr = false; const G = $('ghost'), s = this.cur; b.onpointerdown = e => { st = [e.clientX, e.clientY]; dr = false; if (e.pointerType === 'mouse') b.setPointerCapture(e.pointerId); };
    b.onpointermove = e => { if (!st) return; const dx = Math.abs(e.clientX - st[0]), dy = Math.abs(e.clientY - st[1]); if (!dr && (e.pointerType === 'mouse' ? dx + dy > 8 : dx > 9 && dx > dy)) { dr = true; b.setPointerCapture(e.pointerId); G.src = this.thumbs[k]; G.style.display = 'block'; if (innerWidth <= 900) { $('main').classList.add('nl'); } } if (dr) { G.style.left = e.clientX + 'px'; G.style.top = e.clientY + 'px'; } };
    const end = e => { G.style.display = 'none'; const was = dr; if (!st) return; st = null; if (was && e.type === 'pointerup') { const p = pos(e); if (p.x > 0 && p.y > 0 && p.x < View.w && p.y < View.h) { const q = s.bp(p, .3); s.toggle(k, q); Snd.plug(true); } this.build(); this.handles(); } };
    b.onpointerup = end; b.onpointercancel = end; b.onclick = () => { if (dr) { dr = false; return; } s.toggle(k); Snd.plug(s.active(k)); this.build(); };
  },
  handles() { const m = $('main').classList; for (const [id, c, t, a, o] of [['hL', 'nl', 'thí nghiệm và thông số', 'left', 'side'], ['hR', 'nr', 'đồ thị và hiển thị', 'right', 'g']]) { const off = m.contains(c); put($(id), ic(IC[off ? o : a])); $(id).title = (off ? 'Mở bảng ' : 'Đóng bảng ') + t; $(id).setAttribute('aria-label', $(id).title); } },
  side(c) { const m = $('main').classList; m.toggle(c); if (innerWidth <= 900 && !m.contains(c)) m.add(c === 'nl' ? 'nr' : 'nl'); this.handles(); },
  mis() { const s = this.cur; put($('mis'), `<ul>${s.missions.map((m, k) => `<li class="${s.done.has(k) ? 'ok' : ''}">${m[0]}</li>`).join('')}</ul>`); const t = document.querySelector('[data-s=m]>button>span'); if (t) t.textContent = `NHIỆM VỤ ${s.done.size}/${s.missions.length}`; },
  log() {
    const s = this.cur, L = $('log'), R = s.rows, h = R.length ? Object.keys(R[0]) : []; L.innerHTML = `${R.length ? `<div class="sc"><table><tr><th>Lần</th>${h.map(x => `<th>${x}</th>`).join('')}</tr>${R.map((r, k) => `<tr><td>${k + 1}</td>${h.map(x => `<td>${r[x]}</td>`).join('')}</tr>`).join('')}</table></div>` : '<p>Làm thí nghiệm rồi bấm GHI để lưu thông số và giá trị lớn nhất đã đo.</p>'}<div class="seg" style="margin-top:10px"></div>`;
    const B = [['GHI', () => { R.push(s.record()); if (R.length > 30) R.shift(); this.log(); L.querySelector('.sc').scrollTop = 1e4; }]]; if (R.length) B.push(['SAO CHÉP', async () => { const t = ['Lần\t' + h.join('\t'), ...R.map((r, k) => k + 1 + '\t' + h.map(x => r[x]).join('\t'))].join('\n'); try { await navigator.clipboard.writeText(t); toast('Đã sao chép, có thể dán vào Excel.'); } catch { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); toast(ok ? 'Đã sao chép, có thể dán vào Excel.' : 'Trình duyệt không cho sao chép.'); } }], ['XOÁ', () => { s.rows = []; this.log(); }]); B.forEach(([l, f]) => { const b = document.createElement('button'); b.textContent = l; b.className = 'pill'; b.onclick = () => { Snd.click(); f(); }; L.lastChild.append(b); });
  },
  /** Dựng hình ở độ phân giải cao gấp nhiều lần màn hình rồi thu lại cho nét; máy yếu thì tự giảm dần */
  ss: 2, ema: 16, cnt: 0,
  size(force) { const S = $('stage'), w = S.clientWidth, h = S.clientHeight, dp = devicePixelRatio || 1; if (!w || !h) return; const d3 = Math.max(1, Math.min(dp * this.ss, Math.max(3, dp), Math.sqrt(1.1e7 / (w * h)))); if (!force && View.w === w && View.h === h && View.d3 === d3) return; View.d3 = d3; View.d = Math.max(2, Math.min(3, dp)); View.size(w, h, d3); ov.width = Math.round(w * View.d); ov.height = Math.round(h * View.d); this.cur.resize(); this.fit(); },
  adapt(ms) { if (this.fixQ || ms > 400) return; this.ema += (ms - this.ema) * .06; if (++this.cnt > 70 && this.ema > 34 && this.ss > .75) { this.ss -= this.ss > 1 ? .5 : .25; this.cnt = 0; this.ema = 16; this.size(true); } },
  /** Chừa chỗ cho ô số liệu, công thức và hàng nút nổi */
  fit() { const sm = innerWidth <= 900, low = View.h < 420, fh = $('formula').offsetHeight; View.fit(this.cur, sm ? { t: (low ? 54 : 62) + fh + 6, b: low ? 50 : 122, l: 18, r: 18 } : { t: this.cur.id === 'flux' ? 24 : fh + 18, b: this.cur.id === 'flux' ? 40 : 66, l: 34, r: 120 }); },
  stats() { const s = this.cur; put($('formula'), (() => { const G = s.gauge?.(); return `<div>${s.formula()}</div>` + (G ? `<div id="gauge"><i style="background:${G.k >= 0 ? 'var(--pos)' : 'var(--neg)'};left:${G.k < 0 ? 50 + 50 * G.k : 50}%;width:${Math.min(50, Math.abs(G.k) * 50)}%"></i></div><div id="gl"><span>−${si(G.max, 'Wb')}</span><span>0</span><span>+${si(G.max, 'Wb')}</span></div>` : ''); })()); put($('stats'), s.reads().map(([a, b, t]) => `<button title="${t}" aria-label="${t}: ${b}"><span>${a}</span><b>${b}</b></button>`).join('')); $('hint').hidden = !this.tell; if (this.tell) put($('hint'), `<div>${s.hint()}</div>`); },
  theme(t) { document.documentElement.dataset.theme = t; mem.set('cu-theme', t); Object.assign(C, PAL[t]); View.theme(t === 'dark'); this.dark = t === 'dark'; if (this.cur) this.cur.select?.(null); this.tools(); },
  /** Góc phải chỉ còn 2D/3D, mở rộng và cài đặt; các nút khác nằm trong bảng cài đặt */
  tools() {
    const mk = ([l, p, f, sel]) => { const b = document.createElement('button'); b.title = l; b.setAttribute('aria-label', l); b.innerHTML = ic(p); b.className = sel === undefined ? 'rb' : 'sq' + (sel ? ' sel' : ''); b.onclick = e => { Snd.click(); f(e); }; return b; };
    const D = document.createElement('div'); D.className = 'two dim'; D.append(...[false, true].map(v => { const b = document.createElement('button'); b.textContent = v ? '2D' : '3D'; b.setAttribute('aria-pressed', v === this.d2); b.onclick = () => { Snd.click(); this.dim(v); }; return b; }));
    const G = mk(['Cài đặt', IC.gear, () => { $('menu').hidden = true; $('set').hidden = !$('set').hidden; }]); G.id = 'gear'; $('tools').replaceChildren(D, mk([this.zen ? 'Thu nhỏ hình ảnh' : 'Mở rộng hình ảnh', this.zen ? IC.exit : IC.full, () => this.big(!this.zen)]), G);
    $('opt').replaceChildren(...[[this.dark ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối', this.dark ? IC.sun : IC.moon, () => this.theme(this.dark ? 'light' : 'dark'), false], [Snd.on ? 'Tắt âm thanh' : 'Bật âm thanh', Snd.on ? IC.snd : IC.mute, () => { Snd.on = !Snd.on; mem.set('cu-snd', Snd.on ? '1' : '0'); Snd.hum(0, 50); this.tools(); }, Snd.on], [this.lock ? 'Mở khoá để xoay góc nhìn' : 'Cố định góc nhìn', this.lock ? IC.lock : IC.unlock, () => { this.lock = !this.lock; this.tools(); toast(this.lock ? 'Đã cố định góc nhìn' : this.d2 ? 'Chuyển sang 3D để xoay góc nhìn' : 'Kéo vùng trống để xoay góc nhìn'); }, !this.lock], [this.tell ? 'Ẩn lời giải thích' : 'Hiện lời giải thích', IC.say, () => { this.tell = !this.tell; mem.set('cu-tell', this.tell ? '1' : '0'); this.tools(); this.stats(); }, this.tell], ['Hướng dẫn', IC.help, () => this.guide(), false]].map(mk));
  },
  guide() { $('set').hidden = true; $('help').innerHTML = `<h2>HƯỚNG DẪN</h2><ul><li>Kéo nam châm, cuộn dây, thanh dẫn, khung dây, con chạy, núm nguồn ngay trên mô hình.</li><li>Chạm vào ô số liệu để xem tên đại lượng.</li><li>Nút tròn ở đầu dây: <b>viền xanh</b> là đang cắm, <b>viền đỏ</b> là đã tháo. Nhấn để tháo hoặc lắp, kéo để cắm sang chốt khác.</li><li>Tự lắp thí nghiệm: kéo thiết bị và dây nối từ bảng bên trái vào bàn, kéo trả lại để cất.</li><li>Nút răng cưa: bật tắt từng lớp hiển thị, đổi nền sáng tối, âm thanh, mở khoá để xoay góc nhìn 3D.</li></ul><h2>MÔ HÌNH VẬT LÍ</h2><ul>${this.cur.notes().map(x => `<li>${x}</li>`).join('')}</ul><button class="pill">ĐÓNG</button>`; $('help').querySelector('button').onclick = () => $('help').close(); $('help').showModal(); },
  /** Mở rộng hình: ẩn tiêu đề và hai bảng, xin toàn màn hình nếu trình duyệt cho phép */
  big(v) { this.zen = v; $('app').classList.toggle('zen', v); const m = $('main').classList; if (v || innerWidth <= 900) { m.add('nl', 'nr'); } else m.remove('nl', 'nr'); this.handles(); this.tools(); try { v ? document.documentElement.requestFullscreen?.().catch(() => { }) : document.fullscreenElement && document.exitFullscreen(); } catch { } },
  t0: 0, fr: 0,
  frame(dt) { const s = App.cur; s.step(dt); s.sync(dt); View.r.render(View.s, View.cam); g = ov.getContext('2d'); g.setTransform(View.d, 0, 0, View.d, 0, 0); g.clearRect(0, 0, View.w, View.h); s.over(); s.drawPlugs(); },
  loop(t) {
    App.adapt(t - App.t0); const dt = clamp((t - App.t0) / 1000, .001, 1 / 25); App.t0 = t; if (App.part === 'lt') { Snd.hum(0, 50); return requestAnimationFrame(App.loop); } const s = App.cur; App.size(); App.frame(dt); App.sync.forEach(f => f());
    if (App.fr++ % 5 === 0) { App.stats(); s.missions.forEach((m, k) => { if (!s.done.has(k) && s.touched && m[1]()) { s.done.add(k); App.mis(); Snd.done(); toast('Hoàn thành: ' + m[0]); } }); if (s.id === 'gen') Snd.hum(clamp(Math.abs(s.w) / 12, 0, 1), 30 + Math.abs(s.w) * 5); else if (s.id === 'trafo') Snd.hum(s.dc || !s.U1 || !s.okS ? 0 : .3, 100); else Snd.hum(0, 50); }
    if (App.fr % 2 === 0) drawPlot(s); requestAnimationFrame(App.loop);
  }
};
/* ---------- Ảnh thu nhỏ của thiết bị: chụp từ chính mô hình 3D ---------- */
function makeThumbs() {
  const s = new T.Scene(), c = new T.PCam(26, 1.55, .1, 60); s.environment = View.s.environment; const L = new T.Dir('#fff', 2.4); L.position.set(-3, 8, 6); s.add(L); View.r.setPixelRatio(1); View.r.setSize(496, 320, false);
  const mk = { bar: r => barMagnet(r, 'bar'), neo: r => barMagnet(r, 'neo'), glass: r => { const c = new Coil(r, 'glass'); c.wind(500); return c.o; }, spool: r => { const c = new Coil(r, 'spool'); c.wind(500); return c.o; }, g: r => { const m = new Meter(r, 'G'); m.set(0, 3, 'mA', 0); return m.o; }, led: r => { const l = new Led(r); l.set(.6, .6); return l.o; }, coil1: r => { const c = new Coil(r, 'spool1'); c.wind(500); return c.o; }, core: r => { const o = grp(r); add(o, cyl(.28, 3.4, 40).rotateZ(PI / 2), M.steel); return o; }, supply: r => { const q = new Supply(r); q.set(6, false, 1); return q.o; }, sw: r => { const q = new Knife(r); q.set(0); return q.o; }, rheo: r => { const q = new Rheo(r); q.set(.4); return q.o; }, wr: r => cable(r, 'red'), wk: r => cable(r, 'black') }, cable = (r, c) => { const o = grp(r); add(o, new T.Tube(smooth([v3(-1.2, 0, .5), v3(-.6, 0, -.3), v3(.2, 0, .35), v3(1, 0, -.4)]), 60, .075, 10), M[c]); for (const [x, z, a] of [[-1.32, .62, .9], [1.15, -.52, .75]]) add(o, cyl(.12, .42, 18).rotateX(PI / 2), M[c], x, 0, z, 0, x < 0 ? -.8 : 2.2, 0); return o; }, D = { wr: [0, 5.2], wk: [0, 5.2], bar: [0, 5.6], neo: [0, 2.9], glass: [.7, 6.3], spool: [.75, 6], g: [.95, 6.6], led: [.25, 5.2], coil1: [.75, 6], core: [0, 7.2], supply: [.8, 7.6], sw: [.5, 6], rheo: [.45, 6.4] };
  for (const k of ['wr', 'wk', ...TRAY.map(q => q[0])]) { const o = mk[k](s), [y, d] = D[k]; c.position.set(-d * .42, y + d * .5, d * .78); c.lookAt(0, y, 0); View.r.render(s, c); App.thumbs[k] = cv.toDataURL('image/png'); s.remove(o); }
}
/* ---------- Đồ thị ---------- */
const scale = {};
function drawPlot(s) {
  const pc = $('pc'); if (!pc) return; const P = s.plot(), w = pc.clientWidth, h = pc.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (!w || !P) return; if (pc.width !== Math.round(w * d)) { pc.width = Math.round(w * d); pc.height = Math.round(h * d); } const o = g; g = pc.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  const L = 70, R = w - 10, line = (x1, y1, x2, y2, c, l = 1) => { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }, X_ = (t, x, y, c = C.mute, al = 'right', z = 11.5, wt = 600) => text(t, x, y, z, c, al, wt, false);
  if (P.kind === 'curve') { const y0 = h / 2 - 2, A = h / 2 - 34, X = v => L + (R - L) * v / 360; X_('Φ(α)', L + 4, 12, C.ink, 'left', 13, 700); for (let v = 0; v <= 360; v += 90) { line(X(v), 22, X(v), h - 24, C.plot); X_(v + '°', X(v), h - 11, C.mute, v === 360 ? 'right' : 'center'); } line(L, y0, R, y0, C.mute, 1.2); X_('0', L - 7, y0); X_(si(P.amp, 'Wb'), L - 7, y0 - A); X_(si(-P.amp, 'Wb'), L - 7, y0 + A); const a = P.amp || 1; for (const [f, c] of [[1, C.pos], [-1, C.neg]]) { g.save(); g.beginPath(); g.rect(L, f > 0 ? 0 : y0, R - L, f > 0 ? y0 : h); g.clip(); g.beginPath(); for (let v = 0; v <= 360; v += 3) g.lineTo(X(v), y0 - A * P.f(v) / a); g.strokeStyle = c; g.lineWidth = 3; g.stroke(); g.restore(); } const x = X(P.x), y = y0 - A * P.y / a; line(x, y0, x, y, C.a, 1.5); g.fillStyle = C.ink; g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill(); X_(si(P.y, 'Wb'), clamp(x + (x > w * .65 ? -11 : 11), L, R), clamp(y - 15, 12, h - 38), C.ink, x > w * .65 ? 'right' : 'left', 12.5, 700); }
  else { const H = s.hist, now = s.t, X = t => R - (now - t) / 8 * (R - L); [[1, P.a, C[P.ca], P.ua, P.ma, 'a'], [2, P.b, C[P.cb], P.ub, P.mb, 'b']].forEach(([k, n, c, u, mn, q], i) => { const y0 = (i + .5) * (h - 18) / 2 + 3, A = (h - 18) / 4 - 9; let m = mn; for (const r of H) m = Math.max(m, Math.abs(r[k])); const id = s.id + q; m *= 1.05; scale[id] = scale[id] ? (m > scale[id] ? m : lerp(scale[id], m, .04)) : m; const Q = scale[id]; for (let t = Math.ceil(now - 8); t <= now; t++) line(X(t), y0 - A, X(t), y0 + A, C.plot); line(L, y0, R, y0, C.mute, 1.1); X_(si(Q, u), L - 6, y0 - A + 4); X_('0', L - 6, y0); X_(si(-Q, u), L - 6, y0 + A - 4); g.strokeStyle = c; g.lineWidth = 2.3; g.lineJoin = 'round'; g.beginPath(); for (const r of H) { const x = X(r[0]); if (x >= L) g.lineTo(x, y0 - A * r[k] / Q); } g.stroke(); X_(n + (n === 'e' ? 'c' : '') + '(t)', L + 5, y0 - A + 6, c, 'left', 13, 700); }); X_('8 giây gần nhất' + (P.note ? ', ' + P.note : ''), R, h - 8, C.mute, 'right', 11); } g = o;
}
/* ---------- Chuột và cảm ứng (nhiều ngón cùng lúc) ---------- */
const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
cv.addEventListener('pointerdown', e => { if (e.button) return; if (innerWidth <= 900 && !($('main').classList.contains('nl') && $('main').classList.contains('nr'))) { $('main').classList.add('nl', 'nr'); App.handles(); return; } const s = App.cur, p = pos(e), q = s.pickPlug(p, e.pointerType !== 'mouse'); let d; if (q && !s.grabPlug) { s.setPlug(q); return; } d = q ? s.grabPlug(q, p) : s.down(p); if (!d && !App.lock && !App.d2) { const y = s.yaw, i = s.pitch; d = { move: m => { s.yaw = clamp(y - (m.x - p.x) * .006, -1.45, 1.45); s.pitch = clamp(i + (m.y - p.y) * .005, s.floorY === null ? -.6 : .08, 1.45); App.fit(); } }; } if (d) { App.drags.set(e.pointerId, d); try { cv.setPointerCapture(e.pointerId); } catch { } } });
cv.addEventListener('pointermove', e => { const p = pos(e), d = App.drags.get(e.pointerId); if (d) d.move?.(p); else if (e.pointerType === 'mouse') cv.style.cursor = App.cur.pickPlug(p) ? 'pointer' : App.cur.hover(p) || (App.lock || App.d2 ? 'default' : 'move'); });
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, e => { App.drags.get(e.pointerId)?.up?.(); App.drags.delete(e.pointerId); });
/* ---------- Khởi động ---------- */
$('set').innerHTML = '<h2>HIỂN THỊ</h2><div id="lay" class="grid"></div><h2>CÀI ĐẶT</h2><div id="opt" class="grid"></div>';
$('stats').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (b) toast(b.title); });
$('menuB').onclick = () => { Snd.click(); $('set').hidden = true; const m = $('menu'); m.hidden = !m.hidden; $('menuB').setAttribute('aria-expanded', !m.hidden); };
addEventListener('pointerdown', e => { if (!e.target.closest?.('#menu,#menuB')) $('menu').hidden = true; if (!e.target.closest?.('#set,#gear')) $('set').hidden = true; });
$('menu').append(...TABS.map(([l, h], k) => { const b = document.createElement('button'); b.className = 'row'; b.innerHTML = ic(IC[['flux', 'mag', 'gen'][k]]) + l; b.onclick = () => { Snd.click(); $('menu').hidden = true; App.open(k); if (innerWidth <= 900 && TABS[k][2].length > 1) { $('main').classList.remove('nl'); $('main').classList.add('nr'); App.handles(); } try { history.replaceState(null, '', '#' + h); } catch { } }; return b; }));
$('hL').onclick = () => { Snd.click(); App.side('nl'); }; $('hR').onclick = () => { Snd.click(); App.side('nr'); }; 
$('R').append(...SECS.map(([k, l, h]) => { const d = document.createElement('section'); d.className = 'sec'; d.dataset.s = k; d.innerHTML = `<button class="row" aria-expanded="${App.open_[k]}">${ic(IC[k])}<span>${l}</span>${ic(IC.down)}</button><div>${h}</div>`; const b = d.firstChild, c = d.lastChild; c.hidden = !App.open_[k]; b.onclick = () => { Snd.click(); App.open_[k] = !App.open_[k]; c.hidden = !App.open_[k]; b.setAttribute('aria-expanded', App.open_[k]); }; return d; }));
if (innerWidth <= 900) $('main').classList.add('nl', 'nr');
if (!View.init(cv)) $('stage').innerHTML = '<p style="padding:30px;text-align:center">Trình duyệt này chưa bật WebGL nên không hiển thị được mô hình 3D. Hãy cập nhật hoặc dùng Chrome, Edge, Safari bản mới.</p>';
else {
  makeThumbs(); App.theme(mem.get('cu-theme') === 'light' ? 'light' : 'dark'); const fromHash = () => { const k = TABS.findIndex(t => '#' + t[1] === location.hash); App.open(k < 0 ? 0 : k); }; addEventListener('hashchange', fromHash); App.dim(App.d2); fromHash(); window.App = App; window.View = View; document.fonts?.ready.then(() => App.size(true)); requestAnimationFrame(t => { App.t0 = t; App.loop(t); });
}

