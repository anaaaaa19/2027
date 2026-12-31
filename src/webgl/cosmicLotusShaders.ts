/**
 * Custom GLSL Shaders for THE COSMIC LOTUS scene ("How many chambers do you want to store your wishes in?")
 *
 * Foundation: User's exact uploaded cosmic lotus artwork (`cosmic-lotus-2k.webp` / `cosmic-lotus-4k.webp`,
 * 736x981 upscaled cleanly, aspect 0.7503).
 *
 * Verified WebGL UV map (v=0 bottom, v=1 top):
 *   - Lotus glowing center:   vec2(0.51, 0.62)
 *   - Iridescent petals zone: ellipse around (0.48, 0.61), radii (0.34, 0.24)
 *   - Up-right rainbow flames: diagonal stream from (0.52, 0.65) -> (1.0, 1.0)
 *   - Horizon rainbow waves:   v < 0.37 on left/right sides behind the dark silhouette
 *   - Silhouette shoulders:    deep black core with electric violet/cyan/pink rim highlights
 *
 * Preserves the exact original electric blue, neon violet, rainbow gradients, iridescent pink/cyan,
 * fiery orange/yellow, and deep black cosmic background.
 */

const NOISE_GLSL = /* glsl */ `
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i);
    vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    vec3 shift = vec3(13.7, 29.3, 7.9);
    for (int i = 0; i < 3; i++) {
      v += a * snoise(p);
      p = p * 2.03 + shift;
      a *= 0.5;
    }
    return v;
  }

  vec3 rainbow(float p) {
    vec3 c1 = vec3(0.14, 0.42, 1.0);   // electric blue
    vec3 c2 = vec3(0.0, 0.96, 1.0);    // cyan
    vec3 c3 = vec3(1.0, 0.88, 0.22);   // fiery yellow
    vec3 c4 = vec3(1.0, 0.42, 0.14);   // solar orange
    vec3 c5 = vec3(1.0, 0.18, 0.72);   // iridescent pink
    vec3 c6 = vec3(0.58, 0.20, 1.0);   // neon violet
    float x = fract(p) * 6.0;
    if (x < 1.0) return mix(c1, c2, x);
    if (x < 2.0) return mix(c2, c3, x - 1.0);
    if (x < 3.0) return mix(c3, c4, x - 2.0);
    if (x < 4.0) return mix(c4, c5, x - 3.0);
    if (x < 5.0) return mix(c5, c6, x - 4.0);
    return mix(c6, c1, x - 5.0);
  }
`;

export const LOTUS_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const LOTUS_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform vec2 uTexelSize;
  uniform float uTime;
  uniform float uAspect;
  uniform float uTexAspect;        // 736 / 981 = 0.7503
  uniform float uReveal;           // 0 -> 1 cosmic energy entrance from Fire scene
  uniform float uPetalsBloom;      // 0 -> 1 sequenced bloom of lotus petals & flames
  uniform float uWavesReveal;      // 0 -> 1 rainbow waves shimmering into place
  uniform float uEnergyBoost;      // 0 -> 1 selection energy ripple when picking chambers
  uniform float uExitProgress;     // 0 -> 1 powerful expanding rainbow exit wave into Vault
  uniform float uBottomScrim;      // 0 -> 1 gentle dark veil under bottom prompt
  uniform float uReducedMotion;
  uniform vec2 uMouse;             // subtle pointer depth parallax

  varying vec2 vUv;

  ${NOISE_GLSL}

  const vec2 LOTUS_CORE = vec2(0.51, 0.62);

  vec2 coverUv(vec2 uv, float planeAspect, float texAspect) {
    vec2 ratio = vec2(
      min(planeAspect / texAspect, 1.0),
      min(texAspect / planeAspect, 1.0)
    );
    return (uv - 0.5) * ratio + 0.5;
  }

  /** Lightweight Contrast-Adaptive Sharpening keeping starlight & petal veins razor crisp */
  vec3 sampleSharp(sampler2D tex, vec2 uv, float sharpness) {
    vec3 c = texture2D(tex, uv).rgb;
    vec3 n = texture2D(tex, clamp(uv + vec2(0.0, uTexelSize.y), 0.001, 0.999)).rgb;
    vec3 s = texture2D(tex, clamp(uv - vec2(0.0, uTexelSize.y), 0.001, 0.999)).rgb;
    vec3 e = texture2D(tex, clamp(uv + vec2(uTexelSize.x, 0.0), 0.001, 0.999)).rgb;
    vec3 w = texture2D(tex, clamp(uv - vec2(uTexelSize.x, 0.0), 0.001, 0.999)).rgb;
    vec3 mn = min(c, min(min(n, s), min(e, w)));
    vec3 mx = max(c, max(max(n, s), max(e, w)));
    vec3 avg = (n + s + e + w) * 0.25;
    return clamp(c + (c - avg) * sharpness, mn * 0.96, mx * 1.04);
  }

  void main() {
    float motion = 1.0 - uReducedMotion;
    float t = uTime * motion;

    // Gentle camera drift + exit forward pull toward the blooming lotus core
    vec2 mouseShift = (uMouse - 0.5) * vec2(0.022, 0.016) * motion;
    float exitZoom = 1.0 + uExitProgress * uExitProgress * 0.42;
    float breathZoom = (1.0 + sin(t * 0.42) * 0.012 * motion) * exitZoom;

    vec2 baseUv;
    if (uAspect > uTexAspect) {
      // Wide desktop: show the full cosmic lotus, diagonal flames & glowing shoulders cleanly
      float fitW = uAspect / (uTexAspect * 1.56);
      baseUv = vec2(
        (vUv.x - 0.5) * min(fitW, 1.0) + 0.5,
        (vUv.y - 0.5) * 0.95 + 0.5
      );
      vec2 pivot = mix(vec2(0.5), LOTUS_CORE, clamp(uExitProgress, 0.0, 1.0) * 0.72);
      baseUv = (baseUv - pivot) / breathZoom + pivot + mouseShift;
    } else {
      vec2 pivot = mix(vec2(0.5), LOTUS_CORE, clamp(uExitProgress, 0.0, 1.0) * 0.72);
      baseUv = coverUv((vUv - pivot) / breathZoom + pivot + mouseShift, uAspect, uTexAspect);
    }

    // ---- ZONE MASKS (measured directly on cosmic-lotus-orig.jpg UV grid) ----
    vec2 pRel = (baseUv - LOTUS_CORE);
    float petalDist = length(pRel / vec2(0.36, 0.24));
    float petalAngle = atan(pRel.y, pRel.x);
    float petalMask = 1.0 - smoothstep(0.58, 1.24, petalDist);

    // Diagonal rainbow flame plume sweeping from (0.50, 0.64) -> up-right (1.0, 1.0)
    vec2 flameDir = normalize(vec2(0.62, 0.78));
    vec2 flamePerp = vec2(-flameDir.y, flameDir.x);
    vec2 fVec = baseUv - vec2(0.50, 0.63);
    float fAlong = dot(fVec, flameDir);
    float fAcross = abs(dot(fVec, flamePerp));
    float flameMask = smoothstep(-0.02, 0.14, fAlong)
      * (1.0 - smoothstep(0.08, 0.30, fAcross - fAlong * 0.16))
      * smoothstep(0.52, 0.68, baseUv.y);

    // Horizon rainbow waves behind silhouette (left & right lower bands)
    float waveBand = (1.0 - smoothstep(0.28, 0.42, baseUv.y)) * smoothstep(0.02, 0.12, baseUv.y);
    float sideMask = smoothstep(0.16, 0.38, abs(baseUv.x - 0.5));
    float horizonMask = waveBand * (0.45 + 0.55 * sideMask);

    // ---- 1. LIVING LOTUS PETAL FLUTTER, EXPANSION & CONTRACTION ----
    float petalWave = sin(petalAngle * 11.0 + sin(t * 0.9) * 0.6) * sin(t * 1.45 + petalDist * 5.2);
    float radialExpand = (sin(t * 0.78) * 0.011 + petalWave * 0.0085 + uExitProgress * 0.04) * motion;
    vec2 petalWarp = normalize(pRel + vec2(1e-5)) * radialExpand * petalMask * smoothstep(0.06, 0.42, petalDist);

    // ---- 2. UPWARD-FLOWING RAINBOW FLAMES & FLICKERING TONGUES ----
    float flameN1 = fbm3(vec3(baseUv * 6.4 - flameDir * t * 1.15, t * 0.55));
    float flameN2 = fbm3(vec3(baseUv * 12.0 - flameDir * t * 1.85 + 4.3, t * 0.72));
    vec2 flameWarp = (flamePerp * flameN1 * 0.022 + flameDir * flameN2 * 0.016) * flameMask * motion;

    // ---- 3. CONTINUOUSLY FLOWING HORIZON RAINBOW WAVES ----
    vec2 waveWarp = vec2(
      sin(baseUv.y * 28.0 - t * 2.1 + baseUv.x * 5.0) * 0.008,
      cos(baseUv.x * 16.0 - t * 1.4) * 0.0065
    ) * horizonMask * motion;

    // ---- 4. SUBTLE PSYCHEDELIC LIQUID DISPLACEMENT ----
    vec2 liq = vec2(
      fbm3(vec3(baseUv * 4.5 + vec2(t * 0.16, -t * 0.14), t * 0.22)),
      fbm3(vec3(baseUv * 4.5 + vec2(-t * 0.15, t * 0.18) + 6.7, t * 0.2))
    ) * (0.0042 + uEnergyBoost * 0.006 + uExitProgress * 0.018) * motion;

    vec2 finalUv = clamp(baseUv + petalWarp + flameWarp + waveWarp + liq, 0.002, 0.998);

    // Subtle chromatic dispersion pulsing across petals, flames & exit surge
    vec2 caDir = normalize(pRel + vec2(1e-5));
    float caAmt = (0.0014 + 0.0028 * petalMask * (0.5 + 0.5 * sin(t * 1.5)) + 0.0065 * uExitProgress + 0.003 * uEnergyBoost) * motion;
    vec3 col;
    col.r = sampleSharp(uTexture, clamp(finalUv + caDir * caAmt, 0.002, 0.998), 0.34).r;
    col.g = sampleSharp(uTexture, finalUv, 0.36).g;
    col.b = sampleSharp(uTexture, clamp(finalUv - caDir * caAmt, 0.002, 0.998), 0.34).b;

    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float petalBright = smoothstep(0.14, 0.65, lum);

    // Keep silhouette interior pure mysterious void while pulsing its neon rim light
    float rimGlow = smoothstep(0.14, 0.52, lum) * (1.0 - smoothstep(0.55, 0.85, lum));
    float silPulse = 0.55 + 0.45 * sin(t * 1.25 + baseUv.x * 4.0);
    col += rainbow(baseUv.x * 1.2 + baseUv.y * 0.5 + t * 0.18) * rimGlow * (0.075 + 0.12 * uEnergyBoost) * silPulse * motion;

    // ---- 5. NEON ENERGY STREAMS TRAVELING THROUGH PETALS + SHIMMERING HIGHLIGHTS ----
    float veinFlow = pow(sin(petalDist * 22.0 - t * 2.8 + sin(petalAngle * 7.0) * 1.2) * 0.5 + 0.5, 4.0);
    vec3 petalShift = rainbow(petalAngle * 0.16 + petalDist * 0.8 - t * 0.22);
    float bloomGate = smoothstep(0.0, 1.0, uPetalsBloom);
    col += petalShift * veinFlow * petalMask * petalBright * (0.28 + 0.28 * uEnergyBoost) * bloomGate * motion;

    // Rainbow flame flickering dance & upward flowing heat shimmer
    float flamePulse = (0.55 + 0.45 * sin(fAlong * 18.0 - t * 4.4 + flameN1 * 4.5));
    vec3 flameColor = rainbow(fAlong * 1.15 - t * 0.38 + flameN2 * 0.3);
    col += flameColor * flameMask * petalBright * flamePulse * (0.22 + 0.24 * uEnergyBoost) * bloomGate * motion;

    // Horizon rainbow wave sweep
    float waveSweep = pow(sin(baseUv.x * 9.0 - t * 1.65 + baseUv.y * 14.0) * 0.5 + 0.5, 3.0);
    col += rainbow(baseUv.x * 0.8 - t * 0.16 + baseUv.y * 2.2) * horizonMask * petalBright * waveSweep * 0.26 * uWavesReveal * motion;

    // Occasional radiant pulse expanding from the heart of the lotus
    float periodicBeat = pow(max(0.0, sin(t * 0.55)), 8.0);
    float heartDist = length((baseUv - LOTUS_CORE) * vec2(1.0, 1.15));
    float ringPos = fract(t * 0.22);
    float pulseRing = exp(-pow((heartDist - ringPos * 1.1) / 0.055, 2.0)) * (1.0 - ringPos);
    col += rainbow(heartDist * 1.6 - t * 0.35) * pulseRing * (0.22 + 0.38 * periodicBeat + 0.4 * uEnergyBoost) * bloomGate * motion;

    // Core warm golden-violet breathing aura
    float coreGlow = exp(-heartDist * heartDist * 14.0);
    vec3 coreCol = mix(vec3(1.0, 0.84, 0.3), vec3(0.95, 0.24, 0.86), 0.42 + 0.28 * sin(t * 0.8));
    col += coreCol * coreGlow * (0.14 + 0.2 * periodicBeat + 0.26 * uEnergyBoost) * bloomGate * motion;

    // Subtle deep bottom veil keeps bottom typography crystal sharp over the dark silhouette
    float bottomVeil = smoothstep(0.42, 0.0, vUv.y) * uBottomScrim;
    col = mix(col, vec3(0.015, 0.006, 0.038), bottomVeil * 0.72);

    // Subtle cosmic edge vignette
    vec2 sc = (vUv - 0.5) * vec2(1.1, 1.0);
    col *= 1.0 - smoothstep(0.45, 1.18, length(sc)) * 0.26;

    // ---- 6. SEAMLESS EXIT WAVE: POWERFUL RAINBOW ENERGY BURST INTO NEXT SCENE ----
    if (uExitProgress > 0.001) {
      float ex = smoothstep(0.0, 1.0, uExitProgress);
      float exEdge = ex * 1.55;
      float exNoise = fbm3(vec3(vUv * 5.0, t * 0.8)) * 0.14;
      float exRing = exp(-pow((heartDist + exNoise - exEdge) / (0.11 + 0.18 * ex), 2.0));
      vec3 exColor = rainbow(heartDist * 1.4 - ex * 2.2 + petalAngle * 0.15);
      col += exColor * exRing * (1.15 + 0.5 * ex);
      // Warm neon wash across center at peak exit so Vault emerges seamlessly out of pure rainbow light
      col += mix(vec3(0.62, 0.14, 1.0), vec3(1.0, 0.24, 0.76), ex) * pow(ex, 2.2) * 0.48;
    }

    // ---- 7. CONTINUOUS ENTRY: FLOWING RAINBOW ENERGY PORTAL FROM FIRE SCENE ----
    vec2 portalRel = (vUv - LOTUS_CORE) * vec2(uAspect * 0.78, 1.0);
    float pDist = length(portalRel);
    float pAng = atan(portalRel.y, portalRel.x);
    float swirlNoise = fbm3(vec3(vUv * 4.2 + vec2(cos(pAng + uTime * 0.75), sin(pAng + uTime * 0.75)) * 0.16, uTime * 0.3)) * 0.24;
    float revDist = pDist + swirlNoise;
    float revEdge = mix(-0.32, 1.62, smoothstep(0.0, 1.0, uReveal));
    float alpha = 1.0 - smoothstep(revEdge - 0.18, revEdge + 0.18, revDist);

    // Rainbow light rim sweeping outward during entrance
    float rim = exp(-pow((revDist - revEdge) / 0.095, 2.0)) * (1.0 - smoothstep(0.86, 1.0, uReveal));
    vec3 fireEntry = vec3(1.0, 0.55, 0.14);
    vec3 lotusEntry = rainbow(pAng * 0.16 + uTime * 0.22);
    col += mix(fireEntry, lotusEntry, smoothstep(0.12, 0.62, uReveal)) * rim * 1.05;

    gl_FragColor = vec4(col, alpha);
  }
`;

export const LOTUS_STAR_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  attribute vec3 aFireColor;
  attribute float aKind; // 0 = drifting cosmic star, 1 = rising lotus flame ember

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBoost;
  uniform float uParticleMorph;
  uniform float uExitProgress;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    // On exit, blast particles radially outward toward the next scene!
    vec2 radialDir = normalize(p.xy + vec2(0.001));
    p.xy += radialDir * uExitProgress * uExitProgress * (4.5 + aPhase * 5.0);
    p.z += uExitProgress * 7.5;

    vColor = mix(aFireColor, aColor, smoothstep(0.0, 1.0, uParticleMorph));
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    float dist = max(0.8, -mvPos.z);
    float twinkle = 0.45 + 0.55 * sin(uTime * (2.6 + aKind * 2.4) + aPhase * 18.0);
    gl_PointSize = aSize * uPixelRatio
      * (1.0 + uBoost * 0.55 + uExitProgress * 0.95 + (1.0 - uParticleMorph) * 0.55)
      * (125.0 / dist) * (0.72 + twinkle * 0.55);
    vAlpha = (0.38 + twinkle * 0.62) * smoothstep(26.0, 2.5, dist) * (1.0 - smoothstep(0.82, 1.0, uExitProgress) * 0.35);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const LOTUS_STAR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 7.0);
    float halo = pow(1.0 - d, 2.2) * 0.52;
    gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.65), (core + halo) * vAlpha);
  }
`;
