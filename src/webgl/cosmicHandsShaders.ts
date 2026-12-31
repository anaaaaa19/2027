/**
 * Custom GLSL Shaders for THE COSMIC HANDS scene (immediately after clicking ENTER).
 *
 * Foundation: User's exact uploaded cosmic-hands photograph (`cosmic-hands.jpg`, 736x920).
 * Palette preserved: Electric violet, neon magenta, fluorescent green, cyan iridescent
 * highlights, and deep black cosmic void.
 *
 * Effects:
 *   1. Miniature human figure falling slowly & suspending weightlessly above the giant hand.
 *   2. Subtle independent finger/hand breathing curl as the giant chrome palm awaits the catch.
 *   3. Liquid iridescent caustic reflections shimmering across the hand & figure surfaces.
 *   4. Expanding & pulsing radial neon rays and concentric energy waves from behind the hand.
 *   5. Dramatic cosmic dimensional dissolve entrance (`uReveal`).
 *   6. GPU cosmic starfield, dust & floating iridescent energy motes.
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
      p = p * 2.04 + shift;
      a *= 0.5;
    }
    return v;
  }
`;

export const COSMIC_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const COSMIC_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform vec2 uTexelSize;
  uniform float uTime;
  uniform float uAspect;
  uniform float uTexAspect;        // 736 / 920 = 0.8
  uniform float uReveal;           // 0 -> 1 cosmic portal opening from center ENTER vortex
  uniform float uFallProgress;     // 0 -> 1 slow gravity descent of falling man toward hands
  uniform float uFigureReveal;     // 0 -> 1 introduces falling figure AFTER giant hands appear
  uniform float uRaysReveal;       // 0 -> 1 gradually blooms radial neon rays & energy waves
  uniform float uEnergyBoost;      // 0 -> 1 subtle energy pulse when user selects chamber count
  uniform float uBottomScrim;      // 0 -> 1 soft readable dark veil under bottom question
  uniform float uReducedMotion;
  uniform vec2 uMouse;             // subtle pointer depth drift

  varying vec2 vUv;

  ${NOISE_GLSL}

  vec2 coverUv(vec2 uv, float planeAspect, float texAspect) {
    vec2 ratio = vec2(
      min(planeAspect / texAspect, 1.0),
      min(texAspect / planeAspect, 1.0)
    );
    return (uv - 0.5) * ratio + 0.5;
  }

  /** Localized gentle finger curl/breathing offset on the giant chrome hand */
  vec2 fingerDrift(vec2 uv, vec2 center, vec2 radius, float time, float phase, float motion) {
    vec2 d = (uv - center) / radius;
    float w = exp(-dot(d, d) * 1.9);
    vec2 move = vec2(
      sin(time * 0.55 + phase) * 0.008,
      cos(time * 0.72 + phase * 1.3) * 0.015
    ) * motion;
    return move * w;
  }

  /** Lightweight Contrast-Adaptive Sharpening (CAS) keeping rays & chrome edges crisp on 4K displays */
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

    // On wide desktop screens keep generous vertical framing so moon, falling figure & hand ALL shine
    vec2 mouseShift = (uMouse - 0.5) * vec2(0.018, 0.014) * motion;
    float breathZoom = 1.0 + sin(t * 0.35) * 0.01 * motion;
    vec2 baseUv;
    if (uAspect > uTexAspect) {
      // Gentle balanced framing keeping head/moon/hands well inside viewport height
      float fitW = uAspect / (uTexAspect * 1.48);
      baseUv = vec2(
        (vUv.x - 0.5) * min(fitW, 1.0) + 0.5,
        (vUv.y - 0.5) * 0.96 + 0.5
      );
      baseUv = (baseUv - 0.5) / breathZoom + 0.5 + mouseShift;
    } else {
      baseUv = coverUv((vUv - 0.5) / breathZoom + 0.5 + mouseShift, uAspect, uTexAspect);
    }

    vec2 uv = baseUv;

    // ----- 1. MINIATURE FALLING FIGURE GRAVITY + SUSPENSION -----
    // Center of horizontal chrome figure in cosmic-hands.jpg (WebGL UV: y=0 bottom)
    vec2 figCenter = vec2(0.51, 0.60);
    // Slow descent + hypnotic floating suspension right above the outstretched chrome fingers
    float fallEase = smoothstep(0.0, 1.0, uFallProgress);
    float fallDrop = mix(0.095, -0.055, fallEase) * motion;
    float floatBob = sin(t * 0.85) * 0.018 * motion;
    float floatSwayX = cos(t * 0.52) * 0.014 * motion;
    float figAngle = (mix(0.11, -0.035, fallEase) + sin(t * 0.6) * 0.032) * motion;

    // Elliptical mask enveloping the falling human figure cleanly without pulling sky/hand
    vec2 fRel = (uv - vec2(figCenter.x, figCenter.y + fallDrop + floatBob)) / vec2(0.24, 0.13);
    float fWeight = exp(-dot(fRel, fRel) * 2.15);
    float ca = cos(figAngle);
    float sa = sin(figAngle);
    vec2 figSampleLocal = mat2(ca, -sa, sa, ca) * (uv - vec2(figCenter.x + floatSwayX, figCenter.y + fallDrop + floatBob));
    vec2 figUv = figCenter + figSampleLocal;

    // ----- 2. SUBTLE OUTSTRETCHED HAND & FINGER MOVEMENT -----
    vec2 handWarp = vec2(0.0);
    handWarp += fingerDrift(uv, vec2(0.26, 0.42), vec2(0.09, 0.14), t, 0.4, motion); // thumb
    handWarp += fingerDrift(uv, vec2(0.35, 0.28), vec2(0.08, 0.11), t, 1.8, motion); // index
    handWarp += fingerDrift(uv, vec2(0.49, 0.34), vec2(0.08, 0.12), t, 3.1, motion); // middle
    handWarp += fingerDrift(uv, vec2(0.64, 0.38), vec2(0.08, 0.13), t, 4.4, motion); // ring
    handWarp += fingerDrift(uv, vec2(0.75, 0.35), vec2(0.08, 0.12), t, 5.7, motion); // pinky

    // Gentle liquid reflection wave over iridescent surfaces
    vec2 liqWave = vec2(
      fbm3(vec3(uv * 5.2, t * 0.28)),
      fbm3(vec3(uv * 5.2 + 8.1, t * 0.24))
    ) * 0.0085 * motion;

    // Blend subtle falling-figure warp + giant hand movement + liquid shimmer (with subtle CAS crispness)
    vec2 safeBgUv = clamp(uv + handWarp + liqWave * smoothstep(0.55, 0.12, uv.y), 0.002, 0.998);
    vec3 bgCol = sampleSharp(uTexture, safeBgUv, 0.36);

    // Composite falling chrome figure shifted smoothly with gravity AFTER giant hands emerge
    vec3 figCol = sampleSharp(uTexture, clamp(figUv, 0.002, 0.998), 0.44);
    float figLum = dot(figCol, vec3(0.333));
    float figAlpha = fWeight * smoothstep(0.08, 0.32, figLum) * smoothstep(0.0, 1.0, uFigureReveal);
    vec3 col = mix(bgCol, figCol, clamp(figAlpha, 0.0, 1.0));

    // ----- 3. EXPANDING & PULSING RADIAL NEON RAYS + ENERGY WAVES -----
    vec2 rayOrigin = vec2(0.48, 0.27);
    vec2 rRel = (vUv - rayOrigin) * vec2(uAspect, 1.0);
    float rDist = length(rRel);
    float rAng = atan(rRel.y, rRel.x);

    float rays = pow(max(0.0, cos(rAng * 24.0 + sin(t * 0.4) * 0.25)), 12.0);
    float rayPulse = 0.55 + 0.45 * sin(rDist * 7.0 - t * 2.2);
    float rayEnv = smoothstep(0.05, 0.4, rDist) * exp(-rDist * 1.15);
    vec3 rayCol = mix(vec3(1.0, 0.18, 0.82), vec3(0.54, 0.18, 1.0), sin(rAng * 3.0 + t * 0.5) * 0.5 + 0.5);
    float raysWeight = smoothstep(0.0, 1.0, uRaysReveal);
    col += rayCol * rays * rayPulse * rayEnv * (0.18 + uEnergyBoost * 0.24) * raysWeight * motion;

    // Concentric iridescent energy wave pulsing softly behind the falling man
    float wave = exp(-pow((rDist - mod(t * 0.26, 1.35)) / 0.055, 2.0));
    vec3 waveCol = mix(vec3(0.0, 0.96, 1.0), vec3(0.24, 1.0, 0.42), sin(rAng * 2.0 + t) * 0.5 + 0.5);
    col += waveCol * wave * (0.09 + uEnergyBoost * 0.18) * smoothstep(0.12, 0.9, rDist) * raysWeight * motion;

    // ----- 4. LIQUID IRIDESCENT REFLECTIONS ON CHROME HAND & FIGURE -----
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float chromeMask = smoothstep(0.28, 0.82, lum) * smoothstep(0.75, 0.1, abs(vUv.y - 0.38));
    float sheenPhase = fbm3(vec3(vUv * 6.5 + vec2(t * 0.32, -t * 0.26), t * 0.22)) * 6.28318;
    vec3 irid = vec3(
      0.5 + 0.5 * sin(sheenPhase),
      0.5 + 0.5 * sin(sheenPhase + 2.094),
      0.5 + 0.5 * sin(sheenPhase + 4.188)
    );
    // Tint iridescence strictly toward electric violet, magenta, fluorescent green & cyan
    vec3 paletteIrid = mix(vec3(0.56, 0.18, 1.0), vec3(0.0, 0.96, 1.0), irid.b);
    paletteIrid = mix(paletteIrid, vec3(0.24, 1.0, 0.42), irid.g * 0.65);
    paletteIrid = mix(paletteIrid, vec3(1.0, 0.18, 0.82), irid.r * 0.55);
    col += paletteIrid * chromeMask * (0.12 + uEnergyBoost * 0.16) * motion;

    // Subtle soft bottom atmospheric veil keeping the bottom question & chamber selector razor legible
    float bottomVeil = smoothstep(0.46, 0.0, vUv.y) * uBottomScrim;
    col = mix(col, vec3(0.02, 0.006, 0.045), bottomVeil * 0.78);

    // Subtle vignette framing deep black cosmos
    vec2 sc = (vUv - 0.5) * vec2(1.12, 1.0);
    col *= 1.0 - smoothstep(0.42, 1.12, length(sc)) * 0.35;

    // Dramatic swirling vortex portal opening seamlessly from the center of ENTER
    vec2 portalRel = (vUv - vec2(0.5, 0.46)) * vec2(uAspect * 0.78, 1.0);
    float pDist = length(portalRel);
    float pAng = atan(portalRel.y, portalRel.x);
    float swirlNoise = fbm3(vec3(vUv * 4.4 + vec2(cos(pAng + uTime * 0.8), sin(pAng + uTime * 0.8)) * 0.18, uTime * 0.35)) * 0.26;
    float revDist = pDist + swirlNoise;
    float revEdge = mix(-0.34, 1.58, smoothstep(0.0, 1.0, uReveal));
    float alpha = 1.0 - smoothstep(revEdge - 0.18, revEdge + 0.18, revDist);

    // Iridescent fire-to-cosmic portal rim bridging orange/violet into magenta/cyan/green
    float rim = exp(-pow((revDist - revEdge) / 0.095, 2.0)) * (1.0 - smoothstep(0.86, 1.0, uReveal));
    vec3 fireRim = vec3(1.0, 0.52, 0.12);
    vec3 cosmicRim = mix(vec3(1.0, 0.18, 0.82), mix(vec3(0.0, 0.96, 1.0), vec3(0.24, 1.0, 0.42), sin(pAng * 2.0) * 0.5 + 0.5), 0.5);
    col += mix(fireRim, cosmicRim, smoothstep(0.12, 0.65, uReveal)) * rim * 0.95;

    gl_FragColor = vec4(col, alpha);
  }
`;

export const COSMIC_STAR_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  attribute vec3 aFireColor;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBoost;
  uniform float uParticleMorph; // 0 = fire embers from previous scene, 1 = cosmic starlight

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = mix(aFireColor, aColor, smoothstep(0.0, 1.0, uParticleMorph));
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.8, -mvPos.z);
    float twinkle = 0.5 + 0.5 * sin(uTime * 3.4 + aPhase * 15.0);
    gl_PointSize = aSize * uPixelRatio * (1.0 + uBoost * 0.45 + (1.0 - uParticleMorph) * 0.65) * (130.0 / dist) * (0.75 + twinkle * 0.5);
    vAlpha = (0.35 + twinkle * 0.65) * smoothstep(26.0, 3.0, dist);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const COSMIC_STAR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 6.0);
    float halo = pow(1.0 - d, 2.4) * 0.5;
    gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.6), (core + halo) * vAlpha);
  }
`;
