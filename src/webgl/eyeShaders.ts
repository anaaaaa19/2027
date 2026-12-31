/**
 * Custom GLSL Shaders for Scene 3 & 4 — Surreal Three-Eye Experience.
 *
 * Foundation: User's exact uploaded surreal red/orange/yellow/dark three-eye photograph
 * (`public/assets/eyes/surreal-eyes.jpg`, 563x1047).
 *
 * Effects built strictly on the GPU:
 *   1. Independent slow rolling, orbiting & rotation for EACH of the 3 eyes
 *      (Top ~0.81, Middle ~0.49, Bottom ~0.15 in WebGL UV space) with subtle
 *      individual cursor attraction so they feel unsettlingly alive.
 *   2. Organic downward liquid melting & dripping curtains driven by domain-warped FBM.
 *   3. Layered fluid ripples & elastic stretching/warping across red/orange/yellow washes.
 *   4. Pulsating incandescent amber/yellow highlight glows out of phase per eye.
 *   5. Subtle depth parallax & organic noise-dissolve entrance transition.
 */

export const EYES_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const EYES_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform float uTime;
  uniform float uAspect;          // viewport width / height
  uniform float uTexAspect;       // 563 / 1047
  uniform float uReveal;          // 0 -> 1 organic liquid entrance from Scene 2
  uniform float uPulseBoost;      // 0 -> 1 intensifies briefly when starting a year
  uniform float uDimForText;      // 0 -> 1 gentle soft darkening behind Scene 4 typography
  uniform float uReducedMotion;
  uniform vec2 uMouse;            // smoothed 0..1 cursor position

  varying vec2 vUv;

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
    vec3 shift = vec3(17.1, 31.7, 9.3);
    for (int i = 0; i < 3; i++) {
      v += a * snoise(p);
      p = p * 2.02 + shift;
      a *= 0.5;
    }
    return v;
  }

  /**
   * Computes an independent rolling / rotating / gaze-shifting UV offset
   * inside one elliptical eye region so each of the 3 eyes moves autonomously.
   */
  vec2 eyeTransform(
    vec2 uv,
    vec2 center,
    vec2 radius,
    float time,
    float phase,
    float rotSpeed,
    vec2 mouseUv,
    float motion,
    out float outGlowMask
  ) {
    vec2 rel = uv - center;
    vec2 norm = rel / radius;
    float d2 = dot(norm, norm);
    // Smooth organic falloff enveloping iris + sclera + lashes
    float weight = exp(-d2 * 1.45);
    float innerWeight = exp(-d2 * 3.8);
    outGlowMask = weight;

    // Slow hypnotic independent rotation (each eye rotates at its own tempo/direction)
    float angle =
      (sin(time * rotSpeed + phase) * 0.16 + cos(time * rotSpeed * 0.63 + phase * 1.9) * 0.09) *
      innerWeight *
      motion;
    float ca = cos(angle);
    float sa = sin(angle);
    vec2 rotRel = mat2(ca, -sa, sa, ca) * rel;

    // Independent slow eye-roll orbital shift + subtle pull toward cursor
    vec2 toMouse = clamp((mouseUv - center) * 0.12, vec2(-0.045), vec2(0.045));
    vec2 roll =
      vec2(
        sin(time * 0.58 + phase) * 0.022 + cos(time * 0.37 + phase * 1.3) * 0.011,
        cos(time * 0.49 + phase * 0.8) * 0.018 + sin(time * 0.82 + phase * 2.1) * 0.009
      ) * motion +
      toMouse * motion * 0.65;

    // Subtle organic breathing dilation/contraction per eye
    float breathe = 1.0 + sin(time * 0.92 + phase * 1.5) * 0.065 * innerWeight * motion;
    vec2 warped = rotRel / breathe - roll * weight;

    return mix(vec2(0.0), warped - rel, weight);
  }

  vec2 mirrorClamp(vec2 uv) {
    vec2 m = mod(uv, 2.0);
    return mix(m, 2.0 - m, step(1.0, m));
  }

  void main() {
    float motion = 1.0 - uReducedMotion;
    float t = uTime * motion;

    // On widescreen desktops, gently span the vertical three-eye column so all 3 eyes
    // remain clearly recognizable instead of heavily cropping top & bottom eyes!
    float cropBlend = smoothstep(0.65, 1.55, uAspect);
    vec2 fitRatio = vec2(
      min(uAspect / uTexAspect, 1.0),
      min(uTexAspect / uAspect, 1.0)
    );
    // Balance between full coverage and preserving the iconic vertical trio on desktop
    vec2 gentleRatio = vec2(
      mix(fitRatio.x, 1.0 / (uAspect / uTexAspect) * 0.72, cropBlend * 0.42),
      mix(fitRatio.y, 0.92, cropBlend * 0.48)
    );
    // Keep image filled cleanly across edges via mirror-reflection on widescreen flanks
    vec2 baseUv = (vUv - 0.5) * (uAspect > uTexAspect ? vec2(uAspect / (uTexAspect * 1.85), 0.98) : fitRatio) + 0.5;
    // Clamp gently vertically while letting extreme sides ripple organically via mirror wrap
    baseUv.y = clamp(baseUv.y, 0.01, 0.99);

    // Subtle layered global parallax & organic elastic vertical stretch
    vec2 mouseShift = (uMouse - 0.5) * vec2(0.022, 0.018) * motion;
    float stretchWave = sin(t * 0.45 + baseUv.y * 3.14159) * 0.018 * motion;
    vec2 pUv = baseUv + mouseShift + vec2(0.0, stretchWave * (baseUv.y - 0.5));

    // ----- 1. INDEPENDENT MOVEMENT OF ALL 3 EYES -----
    float gTop = 0.0;
    float gMid = 0.0;
    float gBot = 0.0;
    vec2 offTop = eyeTransform(pUv, vec2(0.535, 0.81), vec2(0.36, 0.145), t, 0.4,  0.42, uMouse, motion, gTop);
    vec2 offMid = eyeTransform(pUv, vec2(0.555, 0.485), vec2(0.35, 0.145), t, 2.3, -0.36, uMouse, motion, gMid);
    vec2 offBot = eyeTransform(pUv, vec2(0.535, 0.155), vec2(0.36, 0.15),  t, 4.7,  0.39, uMouse, motion, gBot);

    pUv += offTop + offMid + offBot;

    // ----- 2. ORGANIC MELTING & LIQUID DRIPPING CURTAINS -----
    float dripMask = fbm3(vec3(pUv.x * 9.5 + 1.2, pUv.y * 2.1 - t * 0.14, t * 0.16));
    float dripStream = pow(max(0.0, dripMask * 0.5 + 0.5), 2.4);
    // Gravity pull drags darker streaks downward organically like wet melting oil paint
    float dripPull = dripStream * (0.048 + uPulseBoost * 0.032) * motion;
    pUv.y += dripPull;

    // ----- 3. FLUID RIPPLES, WAVE DISTORTIONS & NOISE DISPLACEMENT -----
    float waveX =
      sin(pUv.y * 19.0 - t * 1.45) * 0.0085 +
      fbm3(vec3(pUv * 4.2, t * 0.28)) * 0.024;
    float waveY =
      cos(pUv.x * 13.0 + t * 1.1) * 0.007 +
      fbm3(vec3(pUv * 3.8 + 7.4, t * 0.24)) * 0.018;

    // Expanding hypnotic ripple rings radiating softly from the middle eye
    float midDist = length((pUv - vec2(0.555, 0.485)) * vec2(1.0, 1.8));
    float rippleRing = sin(midDist * 22.0 - t * 2.6) * exp(-midDist * 2.4) * 0.009 * motion;
    vec2 rippleDir = normalize(pUv - vec2(0.555, 0.485) + vec2(0.0001));

    vec2 finalUv = pUv + vec2(waveX, waveY) * (motion * (1.0 + uPulseBoost * 0.55)) + rippleDir * rippleRing;
    vec2 safeUv = mirrorClamp(finalUv);

    // Restrained chromatic split strictly along melting/pulsing edges (preserves red/orange/yellow)
    float ca = (0.003 + dripStream * 0.0055 + uPulseBoost * 0.006) * motion;
    vec3 col;
    col.r = texture2D(uTexture, mirrorClamp(finalUv + vec2(ca, 0.0))).r;
    col.g = texture2D(uTexture, safeUv).g;
    col.b = texture2D(uTexture, mirrorClamp(finalUv - vec2(ca, 0.0))).b;

    // Second subtle ghost-echo layer drifting softly underneath for hypnotic surreal depth
    vec2 echoUv = mirrorClamp(pUv + vec2(-waveX * 1.4, dripPull * 0.8 + sin(t * 0.6) * 0.015));
    vec3 echoCol = texture2D(uTexture, echoUv).rgb;
    float echoAmt = (0.14 + 0.1 * sin(t * 0.7)) * motion;
    col = mix(col, max(col, echoCol * vec3(1.12, 0.82, 0.55)), echoAmt);

    // ----- 4. PULSATING INCANDESCENT LIGHT & HIGHLIGHT GLOW -----
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float pTop = (sin(t * 1.15 + 0.2) * 0.5 + 0.5) * gTop;
    float pMid = (sin(t * 0.92 + 2.1) * 0.5 + 0.5) * gMid;
    float pBot = (sin(t * 1.32 + 4.4) * 0.5 + 0.5) * gBot;
    float eyePulse = (pTop + pMid + pBot) * 0.32 + uPulseBoost * 0.35;

    // Boost warm incandescent yellow/orange highlights while keeping deep crimson/dark blacks rich
    float highlight = smoothstep(0.45, 0.95, lum);
    vec3 amberGlow = vec3(1.0, 0.74, 0.2) * highlight * (0.18 + eyePulse * 0.38);
    vec3 crimsonBreath = vec3(0.75, 0.05, 0.06) * (1.0 - lum) * (0.08 + eyePulse * 0.14);
    col += amberGlow + crimsonBreath;

    // Subtle rich warm saturation preservation
    col = mix(vec3(lum), col, 1.12);

    // Gentle vignette & text readability veil strictly when Year Selection sits over the eyes
    vec2 sc = (vUv - 0.5) * vec2(1.2, 1.0);
    float vig = 1.0 - smoothstep(0.32, 1.05, length(sc)) * 0.42;
    col *= vig;
    col *= mix(1.0, 0.62, uDimForText);

    // Soft organic molten-liquid dissolve reveal when transitioning out of Scene 2
    float revealNoise = fbm3(vec3(vUv * 4.5, uTime * 0.25)) * 0.28;
    float revealDist = length((vUv - 0.5) * vec2(uAspect * 0.75, 1.0)) + revealNoise;
    float revealEdge = mix(-0.4, 1.45, smoothstep(0.0, 1.0, uReveal));
    float alpha = 1.0 - smoothstep(revealEdge - 0.18, revealEdge + 0.18, revealDist);

    // Warm molten ember rim right along the dissolving entrance front
    float rim = exp(-pow((revealDist - revealEdge) / 0.09, 2.0)) * (1.0 - smoothstep(0.88, 1.0, uReveal));
    col += vec3(1.0, 0.48, 0.08) * rim * 0.55;

    // Keep unused variable warnings away
    float _unused = gentleRatio.x * 0.0;
    gl_FragColor = vec4(col + _unused, alpha);
  }
`;
