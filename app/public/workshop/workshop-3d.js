// NCE Spire 2.5D — 《炉石》金卡 / 《英雄联盟》动态立绘级 WebGL 2.5D 活体原画引擎
// 实时深度视差 + 生物呼吸网格扭曲 + 六大 Boss 专属元素动效 + 四大主题流体光影 + GPU 冲击波折射（零依赖，100% 支持 file://）
window.NCEWorkshop3D = (() => {
  'use strict';

  let canvas = null;
  let gl = null;
  let shellEl = null;
  let rafId = 0;
  let lastTs = 0;
  let elapsed = 0;
  let mounted = false;

  let progWorld = null;
  let progBoss = null;
  let progFx = null;
  let progPoints = null;
  let quadBuf = null;
  let pointBuf = null;

  const glTextures = new Map();
  const loadingTex = new Set();
  let defaultTex = null;

  const cam = {
    mx: 0, my: 0,
    x: 0, y: 0,
    shake: 0,
    zoom: 0,
    flash: 0,
    flashRgb: [1.0, 0.84, 0.42]
  };

  const scene = {
    theme: 'forest',
    artBase: 'art/',
    boardFile: 'table-forest.jpg',
    bossFile: 'boss-beast.jpg',
    bossKind: 0, // 0:beast 1:dragon 2:kraken 3:clock 4:ghost 5:golem
    fever: false,
    bossDead: false,
    bossDeadT: 0,
    bossHpPct: 1,
    bossStunned: false,
    heroArmor: 0,
    bossArmor: 0,
    prevBossArmor: 0,
    dragging: false,
    bossRecoil: 0,
    bossLunge: 0,
    bossHitFlash: 0,
    shockT: 9,
    shockX: 0.5,
    shockY: 0.45,
    shockRgb: [1.0, 0.84, 0.36],
    spells: [],
    fxOverlays: [], // {kind: 0=beam|1=slash|2=ring, x, y, rgb, life, maxLife, scale, angle}
    sparks: [],
    motes: Array.from({length: 145}, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      z: 0.25 + Math.random() * 0.95, // parallax depth layer
      vx: (Math.random() - 0.5) * 0.028,
      vy: -0.022 - Math.random() * 0.048,
      size: 10 + Math.random() * 26,
      phase: i * 0.73
    }))
  };

  function resolveTheme(title = '', icon = '') {
    if (/puma|cat|lion|dog|bear|forest|village|tree|lamb|wolf|animal|spider|動物|パンダ|森|山|木|花|村/i.test(title) || /🐆|🦁|🕷️/.test(icon)) return 'forest';
    if (/sea|ship|titanic|island|ocean|water|boat|harbour|swim|海|船|島|水|津波/i.test(title) || /🐙/.test(icon)) return 'ocean';
    if (/police|crime|smash|guilty|jail|city|bank|street|double|thief|murder|ghost|blitz|東京|駅|会社|銀行|支社|工場|デパート/i.test(title) || /👻|🤖|⚡/.test(icon)) return 'city';
    return 'ancient';
  }

  function themeIndex(th) {
    return th === 'ocean' ? 1 : th === 'city' ? 2 : th === 'ancient' ? 3 : 0;
  }

  function resolveBossKind(file = '') {
    if (file.includes('dragon')) return 1;
    if (file.includes('kraken')) return 2;
    if (file.includes('clock')) return 3;
    if (file.includes('ghost')) return 4;
    if (file.includes('golem')) return 5;
    return 0; // beast
  }

  function themeColors(th, fever) {
    if (fever) return {a: [1.0, 0.76, 0.24], b: [1.0, 0.38, 0.16]};
    if (th === 'ocean') return {a: [0.30, 0.92, 1.0], b: [0.38, 0.62, 1.0]};
    if (th === 'city') return {a: [0.66, 0.84, 1.0], b: [1.0, 0.74, 0.34]};
    if (th === 'ancient') return {a: [1.0, 0.80, 0.36], b: [0.76, 0.48, 1.0]};
    return {a: [1.0, 0.82, 0.38], b: [0.32, 0.92, 0.64]};
  }

  function createProgram(vsSrc, fsSrc) {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vsSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(vs));
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(fs));
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  function uploadImageToGL(key, img) {
    if (!gl) return;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    glTextures.set(key, tex);
  }

  function ensureTexture(file) {
    if (!gl || !file) return defaultTex;
    if (glTextures.has(file)) return glTextures.get(file);
    const uri = window.NCE_WORKSHOP_TEX?.[file];
    if (uri) {
      if (!loadingTex.has(file)) {
        loadingTex.add(file);
        const img = new Image();
        img.onload = () => uploadImageToGL(file, img);
        img.src = uri;
      }
      return defaultTex;
    }
    if (!loadingTex.has(`scr:${file}`)) {
      loadingTex.add(`scr:${file}`);
      const script = document.createElement('script');
      script.src = `${scene.artBase}tex-${file.replace(/\.jpg$/i, '')}.js`;
      script.onload = () => {
        const loadedUri = window.NCE_WORKSHOP_TEX?.[file];
        if (loadedUri) {
          const img = new Image();
          img.onload = () => uploadImageToGL(file, img);
          img.src = loadedUri;
        }
      };
      document.head.append(script);
    }
    return defaultTex;
  }

  function initGL() {
    if (gl && canvas) return true;
    canvas = document.createElement('canvas');
    canvas.className = 'ws-vfx-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    gl = canvas.getContext('webgl', {alpha: false, antialias: true, powerPreference: 'high-performance'});
    if (!gl) return false;

    defaultTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, defaultTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([14, 18, 28, 255]));

    const fsVS = `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
        gl_Position = vec4(aPos, 0.0, 1.0);
      }`;

    // 1. FULL-BLEED 2.5D LIVING PAINTED WORLD SHADER (Depth Parallax + Fluid/Wind/Fire/Rain + Rotating Etched Rune + GPU UV Shockwave!)
    const worldFS = `
      precision mediump float;
      uniform sampler2D uTex;
      uniform vec2 uRes;
      uniform float uTime;
      uniform float uTheme;
      uniform vec2 uCam;
      uniform float uZoom;
      uniform float uFever;
      uniform float uDrag;
      uniform float uShockT;
      uniform vec2 uShockPos;
      uniform vec3 uShockRgb;
      uniform vec3 uAccentA;
      uniform vec3 uAccentB;
      uniform float uFlash;
      uniform vec3 uFlashRgb;
      uniform float uHeroArmor;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        return vnoise(p) * 0.55 + vnoise(p * 2.1 + 3.7) * 0.30 + vnoise(p * 4.3 - 1.9) * 0.15;
      }

      void main() {
        // Aspect-cover UV with subtle breathing zoom so edges never reveal seams
        vec2 uv = (vUv - 0.5) / (1.07 + uZoom * 0.08) + 0.5;

        // 2.5D Multi-Layer Pseudo-Depth Map (foreground rims/candles/foliage pop closer than center slab!)
        vec3 baseSample = texture2D(uTex, clamp(uv, 0.002, 0.998)).rgb;
        float lum = dot(baseSample, vec3(0.299, 0.587, 0.114));
        float edgeDepth = smoothstep(0.22, 0.68, length((uv - vec2(0.5, 0.52)) * vec2(1.1, 1.0)));
        float reliefDepth = mix(lum * 0.55, 0.85 + lum * 0.35, edgeDepth);
        // 2.5D Parallax Occlusion Shift!
        uv -= uCam * (reliefDepth - 0.42) * vec2(0.036, 0.024);

        // Live GPU UV Shockwave Distortion Ring!
        vec2 asp = vec2(uRes.x / max(1.0, uRes.y), 1.0);
        float sDist = length((uv - uShockPos) * asp);
        float sRad = uShockT * 0.95;
        float sBand = exp(-pow((sDist - sRad) * 14.0, 2.0)) * max(0.0, 1.0 - uShockT * 1.1);
        uv += normalize(uv - uShockPos + 0.0001) * sBand * 0.028;

        // Theme-specific organic living UV motion directly on the painted art!
        if (uTheme < 0.5) {
          // Forest: gentle living wind sway along mossy vines & canopy edges!
          float wind = sin(uTime * 1.35 + uv.x * 7.0 + uv.y * 4.0) * 0.0042 * edgeDepth;
          uv.x += wind;
          uv.y += cos(uTime * 1.1 + uv.x * 5.0) * 0.0024 * edgeDepth;
        } else if (uTheme < 1.5) {
          // Ocean: smooth continuous underwater wave refraction across the whole board!
          uv.x += sin(uv.y * 16.0 + uTime * 2.2) * 0.0045 + cos(uv.x * 9.0 - uTime * 1.4) * 0.0022;
          uv.y += cos(uv.x * 15.0 - uTime * 1.8) * 0.0045;
        } else if (uTheme > 2.5) {
          // Ancient Library: subtle rising candle heat-shimmer near the warm corners!
          float warmMask = smoothstep(0.55, 0.95, baseSample.r - baseSample.b * 0.5) * edgeDepth;
          uv.x += sin(uv.y * 45.0 - uTime * 9.5) * 0.0032 * warmMask;
        }

        vec3 col = texture2D(uTex, clamp(uv, 0.002, 0.998)).rgb;

        // Real-time Luminance Bump-Normal Dynamic Lighting!
        float eps = 0.0035;
        float lC = dot(col, vec3(0.3, 0.59, 0.11));
        float lX = dot(texture2D(uTex, clamp(uv + vec2(eps, 0.0), 0.0, 1.0)).rgb, vec3(0.3, 0.59, 0.11));
        float lY = dot(texture2D(uTex, clamp(uv + vec2(0.0, eps), 0.0, 1.0)).rgb, vec3(0.3, 0.59, 0.11));
        vec3 N = normalize(vec3((lC - lX) * 6.0, (lC - lY) * 6.0, 1.0));
        vec2 lightUv = vec2(0.5 + uCam.x * 0.25 + sin(uTime * 0.7) * 0.08, 0.38 + uCam.y * 0.18);
        vec3 L = normalize(vec3((lightUv - uv) * 2.2, 0.75));
        float spec = pow(max(dot(N, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 18.0) * 0.42;

        // Organic flickering 4-corner Torchlight / Candlelight!
        float flick = 0.78 + 0.13 * sin(uTime * 7.8) + 0.09 * sin(uTime * 17.3);
        float c1 = exp(-length((uv - vec2(0.11, 0.17)) * asp) * 3.8);
        float c2 = exp(-length((uv - vec2(0.89, 0.17)) * asp) * 3.8);
        float c3 = exp(-length((uv - vec2(0.09, 0.74)) * asp) * 3.6);
        float c4 = exp(-length((uv - vec2(0.91, 0.74)) * asp) * 3.6);
        float torch = (c1 + c2 + c3 + c4) * flick;
        col = col * (0.86 + 0.22 * max(dot(N, L), 0.0)) + uAccentA * (spec * 0.75 + torch * 0.34);

        // Theme-specific Living Volumetric Atmosphere!
        if (uTheme < 0.5) {
          // Forest: diagonal sunlit god-rays + rolling emerald ground mist!
          float ray = pow(max(0.0, sin((uv.x * 1.4 - uv.y * 0.55) * 9.0 + sin(uTime * 0.45) * 1.5)), 4.0);
          float rayMask = smoothstep(0.85, 0.05, uv.y);
          float mist = fbm(uv * vec2(3.5, 2.2) + vec2(uTime * 0.08, -uTime * 0.03));
          col += vec3(1.0, 0.90, 0.58) * ray * rayMask * 0.11;
          col += vec3(0.24, 0.78, 0.52) * smoothstep(0.45, 0.82, mist) * 0.14;
        } else if (uTheme < 1.5) {
          // Ocean: dancing bright underwater caustic web!
          float ca = sin(uv.x * 26.0 + uTime * 2.1 + sin(uv.y * 12.0 - uTime)) * sin(uv.y * 22.0 - uTime * 1.8);
          float cb = sin((uv.x * 18.0 - uv.y * 16.0) + uTime * 2.4);
          float caustic = pow(max(0.0, (ca + cb) * 0.5), 2.5);
          col += vec3(0.28, 0.92, 1.0) * caustic * 0.34;
        } else if (uTheme < 2.5) {
          // City: animated expanding raindrop ripples on wet stone + drifting midnight fog!
          vec2 cell = floor(uv * vec2(9.0, 6.0));
          vec2 fuv = fract(uv * vec2(9.0, 6.0)) - 0.5;
          float ph = fract(uTime * 0.85 + hash21(cell));
          float rip = exp(-pow((length(fuv) - ph * 0.44) * 28.0, 2.0)) * (1.0 - ph);
          float fog = fbm(uv * vec2(4.0, 2.5) + vec2(-uTime * 0.09, 0.0));
          col += vec3(0.58, 0.84, 1.0) * rip * 0.20 + vec3(0.32, 0.46, 0.72) * smoothstep(0.5, 0.85, fog) * 0.12;
        } else {
          // Ancient: drifting warm celestial mist + subtle sweeping gold light wave
          float mist = fbm(uv * 3.2 + vec2(uTime * 0.06, -uTime * 0.04));
          col += vec3(0.95, 0.72, 0.32) * smoothstep(0.52, 0.86, mist) * 0.13;
        }

        // Etched 2.5D Perspective Glowing Magic Rune Circle on the central tabletop!
        vec2 cp = (uv - vec2(0.5, 0.53)) * vec2(asp.x, 1.85);
        float r = length(cp);
        float ang = atan(cp.y, cp.x);
        float spin = uTime * (0.45 + uDrag * 1.5 + uFever * 1.0);
        float ring1 = exp(-pow((r - 0.38) * 75.0, 2.0));
        float ring2 = exp(-pow((r - 0.27) * 85.0, 2.0));
        float ticks = smoothstep(0.70, 0.96, cos((ang + spin) * 12.0)) * smoothstep(0.41, 0.37, r) * smoothstep(0.26, 0.30, r);
        float hex = smoothstep(0.95, 0.995, cos((ang - spin * 1.3) * 6.0)) * smoothstep(0.28, 0.06, r);
        float runeGlow = 0.26 + uDrag * 0.65 + uFever * 0.45 + 0.08 * sin(uTime * 3.0);
        col += uAccentA * (ring1 * 0.8 + ticks * 0.45) * runeGlow;
        col += uAccentB * (ring2 * 0.7 + hex * 0.5) * runeGlow;

        // Hero Armor shimmering sapphire ward along lower perimeter!
        if (uHeroArmor > 0.5) {
          float arcY = 0.80 - pow((vUv.x - 0.5) * 1.5, 2.0) * 0.12;
          float ward = exp(-pow((vUv.y - arcY) * 32.0, 2.0)) * smoothstep(0.48, 0.15, abs(vUv.x - 0.5));
          col += vec3(0.28, 0.78, 1.0) * ward * (0.45 + 0.25 * sin(uTime * 4.5));
        }

        // Shockwave burn + Fever warmth + Vignette + Impact flash
        col += uShockRgb * sBand * 1.25;
        if (uFever > 0.5) col = mix(col, col * vec3(1.16, 0.96, 0.78) + vec3(0.06, 0.025, 0.0), 0.42);
        float vig = smoothstep(0.95, 0.35, length((vUv - vec2(0.5, 0.48)) * vec2(1.05, 1.05)));
        col *= 0.62 + 0.38 * vig;
        col += uFlashRgb * uFlash * 0.38;

        gl_FragColor = vec4(col, 1.0);
      }`;

    // 2. HEARTHSTONE GOLDEN-CARD / LOL LOGIN-SCREEN 2.5D LIVING BOSS PORTRAIT SHADER!
    const bossFS = `
      precision mediump float;
      uniform sampler2D uTex;
      uniform vec2 uRes;
      uniform vec2 uCenter;
      uniform float uRadius;
      uniform float uTime;
      uniform float uKind;      // 0:beast 1:dragon 2:kraken 3:clock 4:ghost 5:golem
      uniform vec2 uCam;
      uniform float uEnrage;
      uniform float uArmor;
      uniform float uHitFlash;
      uniform float uDeadT;
      uniform vec3 uAccentA;
      uniform vec3 uAccentB;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
                   mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        vec2 px = vUv * uRes;
        vec2 d = (px - uCenter) / max(1.0, uRadius);
        float dist = length(d);
        if (dist > 1.48) discard;

        // Circular portrait local UV (0..1)
        vec2 puv = d * 0.5 + 0.5;
        float breatheRate = uEnrage > 0.5 ? 3.8 : 2.1;
        float breathe = sin(uTime * breatheRate);

        // 1. 2.5D Head/Body Relief Depth Map -> Boss genuinely TURNS to stare at cursor!
        float faceDepth = smoothstep(1.0, 0.12, dist);
        vec2 baseTex = clamp(puv, 0.01, 0.99);
        vec3 probe = texture2D(uTex, baseTex).rgb;
        float lum = dot(probe, vec3(0.299, 0.587, 0.114));
        float depth = faceDepth * (0.55 + lum * 0.55);
        vec2 uv = puv - uCam * depth * 0.068;

        // 2. Anatomical Chest Breathing Mesh Warp (torso expands & lifts smoothly!)
        vec2 chest = uv - vec2(0.5, 0.58);
        float chestMask = exp(-dot(chest, chest) * 5.2);
        uv -= chest * breathe * 0.036 * chestMask;
        uv.y -= breathe * 0.010 * faceDepth;

        // 3. Boss-Specific Living Elemental Shader Animations!
        vec3 elemGlow = vec3(0.0);
        if (uKind > 0.5 && uKind < 1.5) {
          // DRAGON: Rising fire heat-shimmer + pulsing molten breath glow!
          float fireMask = smoothstep(0.22, 0.85, probe.r - probe.b * 0.7);
          uv.x += sin(uv.y * 28.0 - uTime * 7.2) * 0.009 * fireMask;
          uv.y += cos(uv.x * 22.0 - uTime * 5.5) * 0.005 * fireMask;
          float flare = 0.5 + 0.5 * sin(uTime * 4.2 + uv.y * 6.0);
          elemGlow = vec3(1.0, 0.45, 0.12) * fireMask * (0.28 + 0.34 * flare);
        } else if (uKind > 1.5 && uKind < 2.5) {
          // KRAKEN: Live writhing underwater tentacle sine warp + cyan bioluminescence!
          float tentMask = smoothstep(0.25, 0.92, dist);
          uv.x += sin(uv.y * 14.0 + uTime * 3.1) * 0.018 * tentMask;
          uv.y += cos(uv.x * 13.0 - uTime * 2.6) * 0.014 * tentMask;
          float bio = smoothstep(0.45, 0.92, probe.g + probe.b * 0.5);
          elemGlow = vec3(0.20, 0.92, 1.0) * bio * (0.25 + 0.30 * sin(uTime * 3.4 + uv.x * 8.0));
        } else if (uKind > 2.5 && uKind < 3.5) {
          // CLOCK: Sweeping metallic brass glint + ticking concentric aura!
          float metal = smoothstep(0.42, 0.88, lum);
          float sweep = exp(-pow((uv.x * 1.2 + uv.y * 0.6 - fract(uTime * 0.32) * 2.6 + 0.6) * 5.0, 2.0));
          elemGlow = vec3(1.0, 0.84, 0.42) * (metal * sweep * 0.65);
        } else if (uKind > 3.5 && uKind < 4.5) {
          // GHOST: Undulating ethereal spectral wave + eerie cyan-violet pulse!
          float ecto = smoothstep(0.20, 0.95, dist);
          uv.x += sin(uv.y * 16.0 - uTime * 2.8) * 0.016 * ecto;
          uv.y += sin(uv.x * 12.0 + uTime * 2.2) * 0.010 * ecto;
          elemGlow = vec3(0.46, 0.76, 1.0) * smoothstep(0.35, 0.85, lum) * (0.28 + 0.25 * sin(uTime * 3.2));
        } else if (uKind > 4.5) {
          // GOLEM: Pulsing molten emerald-gold rune crevices!
          float rune = smoothstep(0.45, 0.90, probe.g + probe.r * 0.35 - probe.b * 0.4);
          elemGlow = vec3(0.42, 1.0, 0.68) * rune * (0.30 + 0.38 * sin(uTime * 3.0));
        } else {
          // BEAST: Pulsing glowing golden eyes & arcane fur runes + drifting shadow smoke!
          float goldEye = smoothstep(0.38, 0.86, probe.r * 0.8 + probe.g * 0.5 - probe.b * 0.8);
          float eyePulse = 0.55 + 0.45 * sin(uTime * 3.6);
          elemGlow = vec3(1.0, 0.72, 0.22) * goldEye * (0.38 + 0.42 * eyePulse);
          float smoke = vnoise(uv * 5.5 + vec2(uTime * 0.4, -uTime * 0.6));
          uv += (smoke - 0.5) * 0.012 * smoothstep(0.45, 0.95, dist);
        }

        vec3 art = texture2D(uTex, clamp(uv, 0.005, 0.995)).rgb * 1.06 + elemGlow;

        // Holographic Hearthstone Golden-Card diagonal specular gleam!
        float glint = exp(-pow((uv.x + uv.y * 0.55 - fract(uTime * 0.22) * 2.8 + 0.7) * 6.0, 2.0));
        art += uAccentA * glint * 0.24;

        // Enrage molten crimson pulsing veins (<52% HP)
        if (uEnrage > 0.5) {
          float cr = abs(sin(uv.x * 11.0 + sin(uv.y * 8.0) * 0.9 + uTime * 0.6));
          float vein = smoothstep(0.09, 0.0, cr) * (0.55 + 0.45 * sin(uTime * 7.5));
          art += vec3(1.0, 0.26, 0.08) * (vein * 0.75 + smoothstep(0.55, 0.96, dist) * 0.55);
        }

        // Hit white-gold impact flash (keep face clearly legible even at peak CRIT)
        art = mix(art, vec3(1.0, 0.92, 0.68), clamp(uHitFlash * 0.55, 0.0, 0.50));

        // Feathered Portrait Mask + Animated Beveled Golden Filigree Medallion Rim + Outer Living Aura!
        float portraitMask = smoothstep(0.99, 0.91, dist);
        float ang = atan(d.y, d.x);

        // Engraved rotating golden filigree ring around dist = 0.96..1.04
        float rimBand = exp(-pow((dist - 0.98) * 26.0, 2.0));
        float rimPattern = 0.55 + 0.30 * sin(ang * 12.0 + uTime * 1.4) + 0.15 * cos(ang * 2.0 - uTime * 2.2);
        vec3 rimCol = mix(vec3(0.56, 0.36, 0.12), vec3(1.0, 0.88, 0.48), rimPattern);
        if (uEnrage > 0.5) rimCol = mix(rimCol, vec3(1.0, 0.30, 0.14), 0.62);
        if (uArmor > 0.5) rimCol = mix(rimCol, vec3(0.32, 0.88, 1.0), 0.72);

        // Animated outer plasma halo + rotating rune ticks (1.02..1.45)
        float nAura = vnoise(vec2(ang * 2.8 + uTime * 0.9, dist * 4.5 - uTime * 1.6));
        float outerHalo = exp(-pow((dist - 1.02) * 5.2, 2.0)) * (0.45 + 0.55 * nAura);
        float outerRing = exp(-pow((dist - 1.18) * 34.0, 2.0)) * (0.45 + 0.55 * cos(ang * 8.0 - uTime * (uEnrage > 0.5 ? 2.4 : 1.1)));
        vec3 haloRgb = uEnrage > 0.5 ? vec3(1.0, 0.34, 0.14) : (uArmor > 0.5 ? vec3(0.28, 0.86, 1.0) : uAccentA);

        // Armored Hexagonal Runic Ward overlay!
        float hexWard = 0.0;
        if (uArmor > 0.5) {
          float hexR = cos(3.14159 / 6.0) / max(0.2, cos(mod(ang + uTime * 0.35, 3.14159 / 3.0) - 3.14159 / 6.0));
          hexWard = exp(-pow((dist - hexR * 1.08) * 28.0, 2.0)) * (0.7 + 0.3 * sin(uTime * 5.0));
        }

        // KO radiant dissolve fade
        float alive = 1.0 - smoothstep(0.0, 1.0, uDeadT);
        if (uDeadT > 0.01) {
          float dissolve = smoothstep(uDeadT * 1.15 - 0.15, uDeadT * 1.15, vnoise(uv * 9.0));
          alive *= dissolve;
          art += vec3(1.0, 0.82, 0.34) * (1.0 - dissolve) * 1.8;
        }

        vec3 outCol = art * portraitMask + rimCol * rimBand * 1.05 + haloRgb * (outerHalo * 0.58 + outerRing * 0.55) + vec3(0.45, 0.94, 1.0) * hexWard * 1.15;
        float outAlpha = clamp(portraitMask + rimBand * 0.95 + outerHalo * 0.55 + outerRing * 0.5 + hexWard * 0.85, 0.0, 1.0) * alive;
        if (outAlpha < 0.01) discard;
        gl_FragColor = vec4(outCol, outAlpha);
      }`;

    // 3. ADDITIVE FX SHADER (Sky-to-Boss Arcane Pillar / Boss Crimson Claw-Slash / Expanding Shockwave Rings!)
    const fxFS = `
      precision mediump float;
      uniform vec2 uRes;
      uniform float uKind;   // 0=beam, 1=slash, 2=ring
      uniform vec2 uCenter;
      uniform float uProg;   // 0..1 elapsed
      uniform float uScale;
      uniform float uAngle;
      uniform vec3 uRgb;
      varying vec2 vUv;
      void main() {
        vec2 px = vUv * uRes;
        vec2 d = px - uCenter;
        float fade = 1.0 - uProg;
        float intensity = 0.0;
        if (uKind < 0.5) {
          // Vertical Sky-to-Boss Arcane Beam Pillar!
          float bw = uScale * (0.4 + 0.6 * sin(uProg * 3.14159));
          float below = smoothstep(60.0, -20.0, d.y);
          float xGlow = exp(-pow(d.x / max(4.0, bw), 2.0));
          float core = exp(-pow(d.x / max(2.0, bw * 0.25), 2.0));
          intensity = (xGlow * 0.65 + core * 0.95) * below * fade;
        } else if (uKind < 1.5) {
          // Crimson Claw-Slash Arc!
          float c = cos(uAngle), s = sin(uAngle);
          vec2 rd = vec2(d.x * c - d.y * s, d.x * s + d.y * c);
          float arc = rd.y + (rd.x * rd.x) * 0.0008;
          float lenMask = smoothstep(uScale, uScale * 0.2, abs(rd.x));
          intensity = exp(-pow(arc / max(2.0, 9.0 * fade), 2.0)) * lenMask * fade * 1.2;
        } else {
          // Expanding Luminous Shockwave Ring!
          float r = length(d);
          float rad = 18.0 + uScale * (1.0 - pow(1.0 - uProg, 3.0));
          intensity = exp(-pow((r - rad) / max(3.0, 10.0 * fade), 2.0)) * fade * 1.15;
        }
        if (intensity < 0.01) discard;
        vec3 col = mix(uRgb, vec3(1.0), min(1.0, intensity * 0.65));
        gl_FragColor = vec4(col * intensity, intensity);
      }`;

    // 4. SOFT-GLOW GPU ADDITIVE POINT SPRITES (Embers / Fireflies / Bubbles / Spell Comets / Sparks / Stun Stars!)
    const ptVS = `
      attribute vec2 aPos;
      attribute vec4 aCol;
      attribute float aSize;
      varying vec4 vCol;
      void main() {
        gl_Position = vec4(aPos.x * 2.0 - 1.0, 1.0 - aPos.y * 2.0, 0.0, 1.0);
        gl_PointSize = clamp(aSize, 2.0, 74.0);
        vCol = aCol;
      }`;
    const ptFS = `
      precision mediump float;
      varying vec4 vCol;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d) * 2.0;
        if (r > 1.0) discard;
        float core = exp(-r * r * 5.2);
        float halo = pow(1.0 - r, 2.2) * 0.62;
        vec3 col = mix(vCol.rgb, vec3(1.0), core * 0.78);
        float a = (core + halo) * vCol.a;
        gl_FragColor = vec4(col * a, a);
      }`;

    progWorld = createProgram(fsVS, worldFS);
    progBoss = createProgram(fsVS, bossFS);
    progFx = createProgram(fsVS, fxFS);
    progPoints = createProgram(ptVS, ptFS);

    quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    pointBuf = gl.createBuffer();

    window.addEventListener('pointermove', e => {
      if (!mounted) return;
      cam.mx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      cam.my = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    }, {passive: true});

    return true;
  }

  function getAnchorUv(selector, fx, fy) {
    if (!canvas) return {x: fx, y: fy};
    const cr = canvas.getBoundingClientRect();
    const el = shellEl?.querySelector(selector);
    if (!el || !cr.width || !cr.height) return {x: fx, y: fy};
    const r = el.getBoundingClientRect();
    return {x: (r.left + r.width / 2 - cr.left) / cr.width, y: (r.top + r.height / 2 - cr.top) / cr.height};
  }

  function clientToUv(clientX, clientY, fx, fy) {
    if (clientX === null || clientX === undefined || !canvas) return {x: fx, y: fy};
    const cr = canvas.getBoundingClientRect();
    return {x: (clientX - cr.left) / Math.max(1, cr.width), y: (clientY - cr.top) / Math.max(1, cr.height)};
  }

  function spawnSparks(ux, uy, rgb, count = 48, speed = 0.42, size = 18) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.3 + Math.random() * 0.9) * speed;
      scene.sparks.push({
        x: ux, y: uy,
        vx: Math.cos(a) * sp * 0.7,
        vy: Math.sin(a) * sp - 0.14,
        rgb,
        size: size * (0.55 + Math.random() * 0.85),
        life: 0.48 + Math.random() * 0.52,
        maxLife: 1.0
      });
    }
  }

  function triggerArmorBreak() {
    const b = getAnchorUv('.ws-boss-frame', 0.5, 0.23);
    scene.fxOverlays.push({kind: 2, x: b.x, y: b.y, rgb: [0.38, 0.90, 1.0], life: 0.55, maxLife: 0.55, scale: 220, angle: 0});
    spawnSparks(b.x, b.y, [0.42, 0.92, 1.0], 56, 0.46, 22);
  }

  function setDragging(active, clientX = 0, clientY = 0) {
    scene.dragging = Boolean(active);
    if (active && canvas && Math.random() < 0.45) {
      const pt = clientToUv(clientX, clientY, 0.5, 0.65);
      scene.sparks.push({
        x: pt.x + (Math.random() - 0.5) * 0.02, y: pt.y,
        vx: (Math.random() - 0.5) * 0.08, vy: -0.18 - Math.random() * 0.12,
        rgb: [1.0, 0.86, 0.38], size: 16, life: 0.36, maxLife: 0.36
      });
    }
  }

  function triggerCardPlay({crit = false, type = 'attack', originX = null, originY = null} = {}) {
    if (!gl) return;
    const from = clientToUv(originX, originY, 0.5, 0.84);
    const to = getAnchorUv('.ws-boss-frame', 0.5, 0.23);

    if (type === 'shield') {
      const hero = getAnchorUv('.ws-mana-orb', 0.12, 0.86);
      scene.fxOverlays.push({kind: 2, x: hero.x, y: hero.y, rgb: [0.30, 0.78, 1.0], life: 0.55, maxLife: 0.55, scale: 180, angle: 0});
      scene.shockT = 0; scene.shockX = hero.x; scene.shockY = hero.y; scene.shockRgb = [0.30, 0.78, 1.0];
      spawnSparks(hero.x, hero.y, [0.34, 0.82, 1.0], 42, 0.36, 18);
      cam.flash = 0.24; cam.flashRgb = [0.30, 0.78, 1.0]; cam.zoom = 0.18;
      return;
    }

    if (type === 'arcane') {
      scene.fxOverlays.push({kind: 0, x: to.x, y: to.y, rgb: [0.78, 0.44, 1.0], life: 0.65, maxLife: 0.65, scale: 88, angle: 0});
      scene.fxOverlays.push({kind: 2, x: to.x, y: to.y, rgb: [0.82, 0.52, 1.0], life: 0.55, maxLife: 0.55, scale: 250, angle: 0});
      scene.bossRecoil = 1.0; scene.bossHitFlash = 1.0;
      scene.shockT = 0; scene.shockX = to.x; scene.shockY = to.y; scene.shockRgb = [0.80, 0.46, 1.0];
      spawnSparks(to.x, to.y, [0.84, 0.54, 1.0], 72, 0.54, 24);
      cam.shake = 18; cam.zoom = 0.48; cam.flash = 0.42; cam.flashRgb = [0.78, 0.44, 1.0];
      return;
    }

    const rgb = crit ? [1.0, 0.78, 0.28] : [0.32, 0.94, 0.74];
    const bolts = crit ? 3 : 1;
    for (let i = 0; i < bolts; i += 1) {
      const spread = (i - (bolts - 1) / 2) * 0.14;
      scene.spells.push({
        x0: from.x + spread * 0.3, y0: from.y,
        cx: (from.x + to.x) / 2 + spread, cy: (from.y + to.y) / 2 - 0.08,
        x1: to.x, y1: to.y,
        t: -i * 0.11,
        speed: crit ? 3.3 : 3.0,
        rgb,
        onHit: i === 0 ? () => {
          scene.bossRecoil = crit ? 1.0 : 0.6;
          scene.bossHitFlash = crit ? 1.0 : 0.7;
          scene.shockT = 0; scene.shockX = to.x; scene.shockY = to.y; scene.shockRgb = rgb;
          scene.fxOverlays.push({kind: 2, x: to.x, y: to.y, rgb, life: 0.52, maxLife: 0.52, scale: crit ? 240 : 155, angle: 0});
          if (crit) scene.fxOverlays.push({kind: 2, x: to.x, y: to.y, rgb: [1.0, 0.96, 0.80], life: 0.42, maxLife: 0.42, scale: 165, angle: 0});
          spawnSparks(to.x, to.y, rgb, crit ? 66 : 36, crit ? 0.52 : 0.38, crit ? 22 : 17);
          cam.shake = crit ? 15 : 8; cam.zoom = crit ? 0.36 : 0.18; cam.flash = crit ? 0.34 : 0.18; cam.flashRgb = rgb;
        } : null
      });
    }
  }

  function triggerBossAttack({blocked = false} = {}) {
    if (!gl) return;
    scene.bossLunge = 1.0;
    const from = getAnchorUv('.ws-boss-frame', 0.5, 0.23);
    const to = getAnchorUv('.ws-story-scroll', 0.5, 0.62);
    const rgb = blocked ? [0.34, 0.82, 1.0] : [1.0, 0.28, 0.30];
    scene.spells.push({
      x0: from.x, y0: from.y,
      cx: from.x + (Math.random() - 0.5) * 0.12, cy: (from.y + to.y) / 2,
      x1: to.x, y1: to.y,
      t: 0, speed: 3.3, rgb: [1.0, 0.28, 0.30],
      onHit: () => {
        scene.shockT = 0; scene.shockX = to.x; scene.shockY = to.y; scene.shockRgb = rgb;
        cam.shake = blocked ? 7 : 20; cam.zoom = blocked ? 0.12 : 0.35;
        cam.flash = blocked ? 0.24 : 0.40; cam.flashRgb = rgb;
        if (blocked) {
          scene.fxOverlays.push({kind: 2, x: to.x, y: to.y, rgb, life: 0.52, maxLife: 0.52, scale: 210, angle: 0});
          spawnSparks(to.x, to.y, rgb, 48, 0.42, 19);
        } else {
          for (let k = -1; k <= 1; k += 1) {
            scene.fxOverlays.push({kind: 1, x: to.x + k * 0.032, y: to.y + k * 0.02, rgb, life: 0.45, maxLife: 0.45, scale: 185, angle: -0.58});
          }
          spawnSparks(to.x, to.y, rgb, 54, 0.48, 20);
        }
      }
    });
  }

  function triggerBossKO() {
    scene.bossDead = true;
    scene.bossDeadT = 0;
    const to = getAnchorUv('.ws-boss-frame', 0.5, 0.23);
    scene.fxOverlays.push({kind: 0, x: to.x, y: to.y, rgb: [1.0, 0.82, 0.35], life: 0.85, maxLife: 0.85, scale: 130, angle: 0});
    scene.fxOverlays.push({kind: 2, x: to.x, y: to.y, rgb: [1.0, 0.82, 0.35], life: 0.72, maxLife: 0.72, scale: 340, angle: 0});
    scene.fxOverlays.push({kind: 2, x: to.x, y: to.y, rgb: [1.0, 0.42, 0.22], life: 0.58, maxLife: 0.58, scale: 250, angle: 0});
    scene.shockT = 0; scene.shockX = to.x; scene.shockY = to.y; scene.shockRgb = [1.0, 0.84, 0.38];
    spawnSparks(to.x, to.y, [1.0, 0.84, 0.38], 105, 0.65, 26);
    cam.shake = 26; cam.zoom = 0.65; cam.flash = 0.62; cam.flashRgb = [1.0, 0.86, 0.46];
  }

  function bindQuad(prog) {
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }

  function frame(ts) {
    if (!mounted || !gl || !canvas?.isConnected) { rafId = 0; mounted = false; return; }
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    elapsed += dt;

    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);

    // Smooth camera & animation decay
    cam.x += (cam.mx - cam.x) * Math.min(1, dt * 4.8);
    cam.y += (cam.my - cam.y) * Math.min(1, dt * 4.8);
    cam.shake = Math.max(0, cam.shake - dt * 38);
    cam.zoom *= Math.pow(0.04, dt);
    cam.flash = Math.max(0, cam.flash - dt * 1.6);
    scene.bossRecoil = Math.max(0, scene.bossRecoil - dt * 2.8);
    scene.bossLunge = Math.max(0, scene.bossLunge - dt * 2.4);
    scene.bossHitFlash = Math.max(0, scene.bossHitFlash - dt * 3.4);
    scene.shockT = Math.min(9, scene.shockT + dt * 1.45);
    if (scene.bossDead) scene.bossDeadT = Math.min(1, scene.bossDeadT + dt * 1.4);

    const idleX = Math.sin(elapsed * 0.58) * 0.22;
    const idleY = Math.cos(elapsed * 0.44) * 0.16;
    const cx = cam.x + idleX;
    const cy = cam.y + idleY;
    const shX = cam.shake ? (Math.random() - 0.5) * cam.shake : 0;
    const shY = cam.shake ? (Math.random() - 0.5) * cam.shake : 0;

    if (shellEl) {
      shellEl.style.setProperty('--sh-x', `${shX.toFixed(1)}px`);
      shellEl.style.setProperty('--sh-y', `${shY.toFixed(1)}px`);
    }

    const pal = themeColors(scene.theme, scene.fever);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    // 1. PASS 1: Full-Bleed 2.5D Living Painted World
    const boardTex = ensureTexture(scene.boardFile);
    gl.useProgram(progWorld);
    bindQuad(progWorld);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, boardTex);
    gl.uniform1i(gl.getUniformLocation(progWorld, 'uTex'), 0);
    gl.uniform2f(gl.getUniformLocation(progWorld, 'uRes'), w, h);
    gl.uniform1f(gl.getUniformLocation(progWorld, 'uTime'), elapsed);
    gl.uniform1f(gl.getUniformLocation(progWorld, 'uTheme'), themeIndex(scene.theme));
    gl.uniform2f(gl.getUniformLocation(progWorld, 'uCam'), cx + shX * 0.015, cy + shY * 0.015);
    gl.uniform1f(gl.getUniformLocation(progWorld, 'uZoom'), cam.zoom);
    gl.uniform1f(gl.getUniformLocation(progWorld, 'uFever'), scene.fever ? 1.0 : 0.0);
    gl.uniform1f(gl.getUniformLocation(progWorld, 'uDrag'), scene.dragging ? 1.0 : 0.0);
    gl.uniform1f(gl.getUniformLocation(progWorld, 'uShockT'), scene.shockT);
    gl.uniform2f(gl.getUniformLocation(progWorld, 'uShockPos'), scene.shockX, scene.shockY);
    gl.uniform3fv(gl.getUniformLocation(progWorld, 'uShockRgb'), scene.shockRgb);
    gl.uniform3fv(gl.getUniformLocation(progWorld, 'uAccentA'), pal.a);
    gl.uniform3fv(gl.getUniformLocation(progWorld, 'uAccentB'), pal.b);
    gl.uniform1f(gl.getUniformLocation(progWorld, 'uFlash'), cam.flash);
    gl.uniform3fv(gl.getUniformLocation(progWorld, 'uFlashRgb'), cam.flashRgb);
    gl.uniform1f(gl.getUniformLocation(progWorld, 'uHeroArmor'), scene.heroArmor > 0 ? 1.0 : 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 2. PASS 2: Hearthstone Golden-Card / LOL Login-Screen 2.5D Living Boss Portrait!
    if (scene.bossFile && scene.bossDeadT < 0.99) {
      const bossEl = shellEl?.querySelector('.ws-boss-frame');
      const anchor = getAnchorUv('.ws-boss-frame', 0.5, 0.24);
      const baseR = bossEl ? Math.max(72, bossEl.getBoundingClientRect().width * 0.48) * dpr : Math.min(w, h) * 0.14;
      const lungeWave = Math.sin(scene.bossLunge * Math.PI);
      const recoilWave = Math.sin(scene.bossRecoil * Math.PI);
      const bxPx = (anchor.x * w) + cx * 14 * dpr + (scene.bossRecoil > 0.1 ? (Math.random() - 0.5) * 16 * dpr : 0) + shX * dpr;
      const byPx = (anchor.y * h) + Math.sin(elapsed * 2.1) * 7 * dpr + lungeWave * 48 * dpr - recoilWave * 16 * dpr + shY * dpr;
      const rad = baseR * (1.0 + lungeWave * 0.30 - recoilWave * 0.10);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      const bossTex = ensureTexture(scene.bossFile);
      gl.useProgram(progBoss);
      bindQuad(progBoss);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, bossTex);
      gl.uniform1i(gl.getUniformLocation(progBoss, 'uTex'), 0);
      gl.uniform2f(gl.getUniformLocation(progBoss, 'uRes'), w, h);
      gl.uniform2f(gl.getUniformLocation(progBoss, 'uCenter'), bxPx, byPx);
      gl.uniform1f(gl.getUniformLocation(progBoss, 'uRadius'), rad);
      gl.uniform1f(gl.getUniformLocation(progBoss, 'uTime'), elapsed);
      gl.uniform1f(gl.getUniformLocation(progBoss, 'uKind'), scene.bossKind);
      gl.uniform2f(gl.getUniformLocation(progBoss, 'uCam'), cx, cy);
      gl.uniform1f(gl.getUniformLocation(progBoss, 'uEnrage'), scene.bossHpPct <= 0.52 ? 1.0 : 0.0);
      gl.uniform1f(gl.getUniformLocation(progBoss, 'uArmor'), scene.bossArmor > 0 ? 1.0 : 0.0);
      gl.uniform1f(gl.getUniformLocation(progBoss, 'uHitFlash'), scene.bossHitFlash);
      gl.uniform1f(gl.getUniformLocation(progBoss, 'uDeadT'), scene.bossDeadT);
      gl.uniform3fv(gl.getUniformLocation(progBoss, 'uAccentA'), pal.a);
      gl.uniform3fv(gl.getUniformLocation(progBoss, 'uAccentB'), pal.b);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // 3. PASS 3: Additive Arcane Beams, Claw-Slashes & Luminous Shockwave Rings
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    if (scene.fxOverlays.length) {
      gl.useProgram(progFx);
      bindQuad(progFx);
      gl.uniform2f(gl.getUniformLocation(progFx, 'uRes'), w, h);
      for (let i = scene.fxOverlays.length - 1; i >= 0; i -= 1) {
        const fx = scene.fxOverlays[i];
        fx.life -= dt;
        if (fx.life <= 0) { scene.fxOverlays.splice(i, 1); continue; }
        const prog = 1 - fx.life / fx.maxLife;
        gl.uniform1f(gl.getUniformLocation(progFx, 'uKind'), fx.kind);
        gl.uniform2f(gl.getUniformLocation(progFx, 'uCenter'), fx.x * w, fx.y * h);
        gl.uniform1f(gl.getUniformLocation(progFx, 'uProg'), prog);
        gl.uniform1f(gl.getUniformLocation(progFx, 'uScale'), fx.scale * dpr);
        gl.uniform1f(gl.getUniformLocation(progFx, 'uAngle'), fx.angle);
        gl.uniform3fv(gl.getUniformLocation(progFx, 'uRgb'), fx.rgb);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }

    // 4. PASS 4: Depth-Layered Ambient Embers/Fireflies/Bubbles + Arcing Spell Comets + Burst Sparks + Stun Stars!
    const ptData = [];
    const pushPt = (x, y, r, g, b, a, sz) => { ptData.push(x, y, r, g, b, a, sz * dpr); };

    for (const m of scene.motes) {
      m.x += (m.vx + Math.sin(elapsed * 0.9 + m.phase) * 0.012) * dt;
      m.y += m.vy * dt * (scene.fever ? 2.1 : 1.0) * m.z;
      if (m.y < -0.04) { m.y = 1.04; m.x = Math.random(); }
      if (m.x < -0.04) m.x = 1.04;
      if (m.x > 1.04) m.x = -0.04;
      const px = m.x - cx * 0.03 * m.z;
      const py = m.y - cy * 0.02 * m.z;
      const pulse = (0.45 + 0.55 * Math.sin(elapsed * 2.8 + m.phase));
      const col = m.phase % 2 > 1 ? pal.a : pal.b;
      pushPt(px, py, col[0], col[1], col[2], pulse * 0.82 * m.z, m.size * m.z * (scene.fever ? 1.35 : 1));
    }

    // Orbiting Stunned Golden Stars above Boss crown
    if (scene.bossStunned && !scene.bossDead && scene.bossFile) {
      const b = getAnchorUv('.ws-boss-frame', 0.5, 0.24);
      for (let i = 0; i < 3; i += 1) {
        const a = elapsed * 3.8 + (i / 3) * Math.PI * 2;
        pushPt(b.x + Math.cos(a) * 0.065, b.y - 0.115 + Math.sin(a) * 0.015, 1.0, 0.88, 0.26, 0.95, 22);
      }
    }

    // Arcing Spell Comets
    for (let i = scene.spells.length - 1; i >= 0; i -= 1) {
      const s = scene.spells[i];
      s.t += dt * s.speed;
      if (s.t < 0) continue;
      if (s.t >= 1) { s.onHit?.(); scene.spells.splice(i, 1); continue; }
      for (let tr = 0; tr < 10; tr += 1) {
        const tt = Math.max(0, s.t - tr * 0.026);
        const u = 1 - tt;
        const px = u * u * s.x0 + 2 * u * tt * s.cx + tt * tt * s.x1;
        const py = u * u * s.y0 + 2 * u * tt * s.cy + tt * tt * s.y1;
        const fade = 1 - tr / 10;
        pushPt(px, py, s.rgb[0], s.rgb[1], s.rgb[2], fade, tr === 0 ? 48 : 34 * fade);
      }
    }

    // Burst Sparks
    for (let i = scene.sparks.length - 1; i >= 0; i -= 1) {
      const sp = scene.sparks[i];
      sp.life -= dt;
      if (sp.life <= 0) { scene.sparks.splice(i, 1); continue; }
      sp.vy += 0.72 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      const a = Math.min(1, sp.life / 0.35);
      pushPt(sp.x, sp.y, sp.rgb[0], sp.rgb[1], sp.rgb[2], a, sp.size * a);
    }

    if (ptData.length) {
      gl.useProgram(progPoints);
      gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ptData), gl.DYNAMIC_DRAW);
      const pLoc = gl.getAttribLocation(progPoints, 'aPos');
      const cLoc = gl.getAttribLocation(progPoints, 'aCol');
      const sLoc = gl.getAttribLocation(progPoints, 'aSize');
      gl.enableVertexAttribArray(pLoc); gl.vertexAttribPointer(pLoc, 2, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(cLoc); gl.vertexAttribPointer(cLoc, 4, gl.FLOAT, false, 28, 8);
      gl.enableVertexAttribArray(sLoc); gl.vertexAttribPointer(sLoc, 1, gl.FLOAT, false, 28, 24);
      gl.drawArrays(gl.POINTS, 0, ptData.length / 7);
    }

    gl.disable(gl.BLEND);
    rafId = requestAnimationFrame(frame);
  }

  function mount(hostEl, stateObj = {}) {
    if (!hostEl) return false;
    try { if (!initGL()) return false; } catch { gl = null; return false; }
    shellEl = hostEl.closest('[data-ws-table-shell], [data-ws-blitz-shell]') || hostEl;
    sync(stateObj);
    if (canvas.parentElement !== hostEl) {
      hostEl.innerHTML = '';
      hostEl.append(canvas);
    }
    if (!mounted) {
      mounted = true;
      lastTs = 0;
      rafId = requestAnimationFrame(frame);
    }
    return true;
  }

  function sync(stateObj = {}) {
    if (stateObj.artBase) scene.artBase = stateObj.artBase;
    if (stateObj.boardFile) { scene.boardFile = stateObj.boardFile; ensureTexture(stateObj.boardFile); }
    if (stateObj.bossFile !== undefined) {
      scene.bossFile = stateObj.bossFile;
      scene.bossKind = resolveBossKind(stateObj.bossFile || '');
      if (stateObj.bossFile) ensureTexture(stateObj.bossFile);
    }
    if (stateObj.lessonTitle || stateObj.bossIcon) {
      scene.theme = resolveTheme(stateObj.lessonTitle || '', stateObj.bossIcon || '');
    }
    if (typeof stateObj.fever === 'boolean') scene.fever = stateObj.fever;
    if (typeof stateObj.bossDead === 'boolean') {
      scene.bossDead = stateObj.bossDead;
      if (!stateObj.bossDead) scene.bossDeadT = 0;
    }
    if (typeof stateObj.bossHpPct === 'number') scene.bossHpPct = stateObj.bossHpPct;
    if (typeof stateObj.bossStunned === 'boolean') scene.bossStunned = stateObj.bossStunned;
    if (typeof stateObj.heroArmor === 'number') scene.heroArmor = stateObj.heroArmor;
    if (typeof stateObj.bossArmor === 'number') {
      if (scene.prevBossArmor > 0 && stateObj.bossArmor === 0) triggerArmorBreak();
      scene.prevBossArmor = stateObj.bossArmor;
      scene.bossArmor = stateObj.bossArmor;
    }
  }

  function resetScene(stateObj = {}) {
    scene.spells = [];
    scene.fxOverlays = [];
    scene.sparks = [];
    scene.bossDead = false;
    scene.bossDeadT = 0;
    scene.bossStunned = false;
    scene.dragging = false;
    scene.bossRecoil = 0;
    scene.bossLunge = 0;
    scene.bossHitFlash = 0;
    scene.shockT = 9;
    scene.prevBossArmor = 0;
    cam.shake = 0;
    cam.zoom = 0;
    cam.flash = 0;
    sync(stateObj);
  }

  function unmount() {
    mounted = false;
    scene.dragging = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  return {mount, sync, resetScene, unmount, resolveTheme, setDragging, triggerArmorBreak, triggerCardPlay, triggerBossAttack, triggerBossKO};
})();
