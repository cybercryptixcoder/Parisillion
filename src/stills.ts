// A painted Paris whose lights can be switched one by one, using the same method as
// Living Stills: light adds up in linear RGB, so the picture with lights on is the
// lights-off picture plus each light's share of the difference. Every frame the GPU
// recomposites   base * ambient + delta * gain(light ids, weights, level table).

export interface StillLight {
  id: number;
  x: number;
  y: number;
  r: number;
  flux: number;
  kind: 'tower' | 'city';
}

export interface StillScene {
  w: number;
  h: number;
  tower: { baseY: number; topY: number; x: number } | null;
  depthPivot?: number; // depth of the tower: the plane that stays still while the camera moves
  lights: StillLight[];
}

const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
uniform vec4 uView; // x0, y0, x1, y1 of the image shown, in uv
void main() {
  vec2 t = aPos * 0.5 + 0.5;
  vUv = vec2(mix(uView.x, uView.z, t.x), mix(uView.w, uView.y, t.y));
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uBase;
uniform sampler2D uDelta;
uniform sampler2D uIds;
uniform sampler2D uW;
uniform sampler2D uTable;
uniform sampler2D uDepth;
uniform vec2 uPar;   // parallax: how far the nearest layer slides, in uv
uniform float uPivot; // the depth that stays put (the tower)
uniform vec2 uSize;
uniform float uAmbient;
uniform vec3 uNight;
uniform float uTime;

vec3 gainAt(ivec2 p) {
  vec4 ids = texelFetch(uIds, p, 0) * 255.0;
  vec4 w = texelFetch(uW, p, 0);
  vec3 g = w.x * texelFetch(uTable, ivec2(int(ids.x + 0.5), 0), 0).rgb;
  g += w.y * texelFetch(uTable, ivec2(int(ids.y + 0.5), 0), 0).rgb;
  g += w.z * texelFetch(uTable, ivec2(int(ids.z + 0.5), 0), 0).rgb;
  g += w.w * texelFetch(uTable, ivec2(int(ids.w + 0.5), 0), 0).rgb;
  return g;
}
vec3 gainSmooth(vec2 uv) {
  vec2 p = uv * uSize - 0.5;
  vec2 f = fract(p);
  ivec2 i0 = ivec2(floor(p));
  ivec2 mx = ivec2(uSize) - 1;
  vec3 a = gainAt(clamp(i0, ivec2(0), mx));
  vec3 b = gainAt(clamp(i0 + ivec2(1, 0), ivec2(0), mx));
  vec3 c = gainAt(clamp(i0 + ivec2(0, 1), ivec2(0), mx));
  vec3 d = gainAt(clamp(i0 + ivec2(1, 1), ivec2(0), mx));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
vec3 shoulder(vec3 c) {
  float m = max(c.r, max(c.g, c.b));
  const float k = 0.86;
  if (m <= k) return c;
  float mm = k + (1.0 - k) * (1.0 - exp(-(m - k) / (1.0 - k)));
  return c * (mm / m);
}
vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  // 2.5D parallax: find the picture point that lands here once each layer is shifted by its depth.
  vec2 uv = vUv;
  for (int i = 0; i < 6; i++) {
    float d = texture(uDepth, clamp(uv, 0.0, 1.0)).r;
    uv = vUv - uPar * (d - uPivot);
  }
  uv = clamp(uv, 0.0, 1.0);
  vec3 base = texture(uBase, uv).rgb;
  vec3 light = texture(uDelta, uv).rgb * gainSmooth(uv);
  vec3 c = base * uAmbient * uNight + light;
  vec3 s = toSrgb(shoulder(c));
  float lum = dot(s, vec3(0.299, 0.587, 0.114));
  s += (hash(gl_FragCoord.xy + fract(uTime * 7.31) * 911.0) - 0.5) * (0.05 - 0.03 * lum);
  o = vec4(s, 1.0);
}`;

interface Anchor {
  px: number;
  py: number;
  sx: number;
  sy: number;
  zoom: number;
}

interface Fade {
  from: number;
  to: number;
  t0: number;
  dur: number;
  bulb: boolean;
}

export class Still {
  readonly scene: StillScene;
  private gl: WebGL2RenderingContext;
  private prog!: WebGLProgram;
  private tex: Record<string, WebGLTexture> = {};
  private table = new Float32Array(256 * 4);
  private level = new Float32Array(256);
  private fades = new Map<number, Fade>();
  private raf = 0;
  private dirty = true;
  private ambient = { v: 1, from: 1, to: 1, t0: 0, dur: 1 };
  private night = [1, 1, 1];
  // The camera: picture point (px, py) in uv is held at screen point (sx, sy), at a zoom.
  private anchor: Anchor = { px: 0.5, py: 0.5, sx: 0.5, sy: 0.5, zoom: 1 };
  private cam: { from: Anchor; to: Anchor; t0: number; dur: number } | null = null;
  view = { x0: 0, y0: 0, x1: 1, y1: 1 };
  onFrame?: () => void;
  // Parallax: a crane (the camera rising), a pointer tilt, and a slow idle sway.
  private crane = { v: 0, to: 0 };
  private tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  sway = true;
  private lastDraw = 0;
  private par = [0, 0];

  private constructor(
    private canvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    scene: StillScene,
  ) {
    this.gl = gl;
    this.scene = scene;
  }

  static async open(canvas: HTMLCanvasElement, dir: string): Promise<Still | null> {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const scene = (await (await fetch(`${dir}/scene.json`)).json()) as StillScene;
    const still = new Still(canvas, gl, scene);
    await still.init(dir);
    return still;
  }

  private shader(type: number, src: string) {
    const gl = this.gl;
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    return s;
  }

  private async image(url: string): Promise<ImageBitmap> {
    const blob = await (await fetch(url)).blob();
    // Ids and weights are data, not colour: no colour management, no premultiplying.
    return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  }

  private upload(name: string, img: ImageBitmap, internal: number, filter: number) {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex[name] = t;
  }

  private async init(dir: string) {
    const gl = this.gl;
    const p = gl.createProgram()!;
    gl.attachShader(p, this.shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, this.shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    this.prog = p;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const [base, delta, ids, w, depth] = await Promise.all(
      ['base.jpg', 'delta.webp', 'ids.webp', 'weights.webp', 'depth.jpg'].map((f) => this.image(`${dir}/${f}`)),
    );
    this.upload('base', base, gl.SRGB8_ALPHA8, gl.LINEAR);
    this.upload('delta', delta, gl.SRGB8_ALPHA8, gl.LINEAR);
    this.upload('ids', ids, gl.RGBA8, gl.NEAREST);
    this.upload('w', w, gl.RGBA8, gl.NEAREST);
    this.upload('depth', depth, gl.RGBA8, gl.LINEAR);
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 256, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.tex.table = t;
    this.resize();
  }

  /** Holds picture point (px, py), in uv, at screen point (sx, sy), as fractions; zoom > 1 is closer. */
  setAnchor(px: number, py: number, sx: number, sy: number, zoom = 1, dur = 0) {
    const to = { px, py, sx, sy, zoom: Math.max(1, zoom) };
    if (dur > 0) {
      this.cam = { from: { ...this.anchor }, to, t0: performance.now(), dur };
      this.kick();
      return;
    }
    this.cam = null;
    this.anchor = to;
    this.resize();
  }

  resize() {
    const dpr = Math.min(1.75, window.devicePixelRatio || 1);
    const cw = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const ch = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    // Cover: scale so the picture fills the canvas, then slide the crop toward the focus.
    const ia = this.scene.w / this.scene.h;
    const ca = cw / ch;
    let sw = 1;
    let sh = 1;
    if (ca > ia) sh = ia / ca;
    else sw = ca / ia;
    const a = this.anchor;
    sw /= a.zoom;
    sh /= a.zoom;
    const x0 = Math.min(1 - sw, Math.max(0, a.px - a.sx * sw));
    const y0 = Math.min(1 - sh, Math.max(0, a.py - a.sy * sh));
    this.view = { x0, y0, x1: x0 + sw, y1: y0 + sh };
    this.dirty = true;
    if (!this.inFrame) this.kick();
  }
  private inFrame = false;

  /** Image pixel → CSS pixel position inside the canvas. */
  toScreen(px: number, py: number): { x: number; y: number } {
    const v = this.view;
    const u = px / this.scene.w;
    const t = py / this.scene.h;
    return {
      x: ((u - v.x0) / (v.x1 - v.x0)) * this.canvas.clientWidth,
      y: ((t - v.y0) / (v.y1 - v.y0)) * this.canvas.clientHeight,
    };
  }

  /** Fades light `id` to `to` (0–1), starting after `delay` ms, with a bulb flicker when switching on. */
  fade(id: number, to: number, delay = 0, dur = 700) {
    const now = performance.now();
    const cur = this.level[id];
    if (Math.abs(cur - to) < 0.001 && !this.fades.has(id)) return;
    this.fades.set(id, { from: cur, to, t0: now + delay, dur, bulb: to > cur + 0.5 });
    this.kick();
  }

  setNow(id: number, v: number) {
    this.fades.delete(id);
    this.level[id] = v;
    this.dirty = true;
    this.kick();
  }

  levelOf(id: number) {
    return this.level[id];
  }

  /** How far the camera has risen, 0–1: near layers slide down past the tower. */
  setCrane(c: number) {
    this.crane.to = c;
    this.kick();
  }

  /** Pointer position over the window, -1…1 on each axis, for a gentle tilt. */
  setTilt(x: number, y: number) {
    this.tilt.tx = x;
    this.tilt.ty = y;
    this.kick();
  }

  /** Night falls: overall brightness of the unlit picture, eased. */
  setAmbient(v: number, dur = 1400) {
    this.ambient = { v: this.ambient.v, from: this.ambient.v, to: v, t0: performance.now(), dur };
    this.kick();
  }

  setNight(rgb: [number, number, number]) {
    this.night = rgb;
    this.dirty = true;
    this.kick();
  }

  private kick() {
    if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private frame(now: number) {
    this.raf = 0;
    this.inFrame = true;
    let busy = false;
    for (const [id, f] of this.fades) {
      if (now < f.t0) {
        busy = true;
        continue;
      }
      const k = Math.min(1, (now - f.t0) / f.dur);
      let v: number;
      if (f.bulb) {
        // switch-on flicker: catch, dip, catch, settle
        const flick = k < 0.18 ? k / 0.18 : k < 0.3 ? 1 - ((k - 0.18) / 0.12) * 0.7 : k < 0.46 ? 0.3 + ((k - 0.3) / 0.16) * 0.7 : 1;
        v = f.from + (f.to - f.from) * flick;
      } else {
        const e = k * k * (3 - 2 * k);
        v = f.from + (f.to - f.from) * e;
      }
      this.level[id] = v;
      if (k >= 1) {
        this.level[id] = f.to;
        this.fades.delete(id);
      } else busy = true;
    }
    if (this.cam) {
      const k = Math.min(1, (now - this.cam.t0) / this.cam.dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const f = this.cam.from;
      const t = this.cam.to;
      const lerp = (a: number, b: number) => a + (b - a) * e;
      this.anchor = { px: lerp(f.px, t.px), py: lerp(f.py, t.py), sx: lerp(f.sx, t.sx), sy: lerp(f.sy, t.sy), zoom: lerp(f.zoom, t.zoom) };
      this.resize();
      if (k >= 1) this.cam = null;
      else busy = true;
    }
    // ease the crane and the tilt; sway drifts on its own
    const dc = this.crane.to - this.crane.v;
    this.crane.v += dc * 0.045;
    if (Math.abs(dc) > 0.0005) busy = true;
    else this.crane.v = this.crane.to;
    const dx = this.tilt.tx - this.tilt.x;
    const dy = this.tilt.ty - this.tilt.y;
    this.tilt.x += dx * 0.06;
    this.tilt.y += dy * 0.06;
    if (Math.abs(dx) + Math.abs(dy) > 0.001) busy = true;
    const ts = now / 1000;
    const swayX = this.sway ? 0.0045 * Math.sin(ts * 0.21) + 0.002 * Math.sin(ts * 0.53) : 0;
    const swayY = this.sway ? 0.0025 * Math.sin(ts * 0.17 + 1.3) : 0;
    this.par = [swayX + this.tilt.x * 0.012, this.crane.v * 0.034 + swayY + this.tilt.y * 0.008];
    const a = this.ambient;
    if (a.v !== a.to) {
      const k = Math.min(1, (now - a.t0) / a.dur);
      a.v = a.from + (a.to - a.from) * (k * k * (3 - 2 * k));
      if (k < 1) busy = true;
      else a.v = a.to;
    }
    // Idle sway runs at ~30 fps; anything changing runs every frame.
    if (busy || this.fades.size || now - this.lastDraw > 33) {
      this.draw(now);
      this.lastDraw = now;
    }
    this.inFrame = false;
    this.onFrame?.();
    if (busy || this.fades.size || this.sway) this.kick();
  }

  private draw(now: number) {
    const gl = this.gl;
    for (let i = 0; i < 256; i++) {
      const l = this.level[i];
      this.table[i * 4] = l;
      this.table[i * 4 + 1] = l;
      this.table[i * 4 + 2] = l;
      this.table[i * 4 + 3] = 1;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.prog);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.table);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RGBA, gl.FLOAT, this.table);
    const bind = (name: string, unit: number, tex: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(gl.getUniformLocation(this.prog, name), unit);
    };
    bind('uBase', 0, this.tex.base);
    bind('uDelta', 1, this.tex.delta);
    bind('uIds', 2, this.tex.ids);
    bind('uW', 3, this.tex.w);
    bind('uTable', 4, this.tex.table);
    bind('uDepth', 5, this.tex.depth);
    gl.uniform2f(gl.getUniformLocation(this.prog, 'uPar'), this.par[0], this.par[1]);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'uPivot'), this.scene.depthPivot ?? 0.2);
    const v = this.view;
    gl.uniform4f(gl.getUniformLocation(this.prog, 'uView'), v.x0, v.y0, v.x1, v.y1);
    gl.uniform2f(gl.getUniformLocation(this.prog, 'uSize'), this.scene.w, this.scene.h);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'uAmbient'), this.ambient.v);
    gl.uniform3f(gl.getUniformLocation(this.prog, 'uNight'), this.night[0], this.night[1], this.night[2]);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'uTime'), now / 1000);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.dirty = false;
  }
}
