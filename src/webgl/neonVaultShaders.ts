/**
 * Custom GLSL Shaders for THE NEON MEMORY VAULT background.
 *
 * Foundation: User's exact uploaded surreal melting neon-pink/violet/orange face
 * photograph (`public/assets/vault/neon-face.jpg`, 960x1200).
 *
 * Effects:
 *   - Organic liquid-like distortion flowing strongly across the melting upper head wave
 *     while keeping the sculptural chin, lips & shoulders hypnotic and recognizable.
 *   - Smooth horizontal waves & ripple distortions.
 *   - Subtle periodic horizontal glitch slice shifts + restrained RGB chromatic split.
 *   - Animated fine horizontal scanlines.
 *   - Shifting neon pink, violet, cyan & warm orange highlight pulse.
 *   - Seamless dimensional entrance (`uReveal`) bridging from Cosmic Hands radial energy.
 */

export const VAULT_FACE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const VAULT_FACE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform float uTime;
  uniform float uAspect;
  uniform float uTexAspect;        // 960 / 1200 = 0.8
  uniform float uReveal;           // 0 -> 1 seamless transition from Cosmic Hands
  uniform float uFocusDim;         // 0 -> 1 gentle dim while writing inside an open chamber
  uniform float uUnlockPulse;      // 0 -> 1 neon flare when a locked box opens
  uniform float uReducedMotion;
  uniform vec2 uMouse;             // subtle pointer look parallax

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
    vec3 shift = vec3(15.7, 37.3, 9.1);
    for (int i = 0; i < 3; i++) {
      v += a * snoise(p);
      p = p * 2.04 + shift;
      a *= 0.5;
    }
    return v;
  }

  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }

  vec2 coverUv(vec2 uv, float planeAspect, float texAspect) {
    vec2 ratio = vec2(
      min(planeAspect / texAspect, 1.0),
      min(texAspect / planeAspect, 1.0)
    );
    return (uv - 0.5) * ratio + 0.5;
  }

  void main() {
    float motion = 1.0 - uReducedMotion;
    float t = uTime * motion;

    // Gentle framing preserving the melting upper stream, face & glowing shoulders
    vec2 mouseShift = (uMouse - 0.5) * vec2(0.018, 0.012) * motion;
    float zoom = 1.02 + sin(t * 0.38) * 0.012 * motion;
    vec2 baseUv;
    if (uAspect > uTexAspect) {
      float fitW = uAspect / (uTexAspect * 1.48);
      baseUv = vec2(
        (vUv.x - 0.5) * min(fitW, 1.0) + 0.5,
        (vUv.y - 0.5) * 0.94 + 0.5
      );
      baseUv = (baseUv - 0.5) / zoom + 0.5 + mouseShift;
    } else {
      baseUv = coverUv((vUv - 0.5) / zoom + 0.5 + mouseShift, uAspect, uTexAspect);
    }

    // Stronger liquid distortion in the melting neon-pink upper wave (y > 0.36)
    float meltZone = smoothstep(0.26, 0.72, baseUv.y);
    vec2 liq = vec2(
      fbm3(vec3(baseUv.x * 3.8 + t * 0.18, baseUv.y * 5.6 - t * 0.22, t * 0.2)),
      fbm3(vec3(baseUv.x * 3.5 - t * 0.14, baseUv.y * 4.8 + t * 0.18, t * 0.24 + 5.1))
    );
    // Flowing horizontal sinusoidal wave across the melting ribbons
    float waveX = sin(baseUv.y * 18.0 - t * 1.5) * (0.004 + 0.016 * meltZone) * motion;
    float waveY = cos(baseUv.x * 11.0 + t * 0.95) * (0.002 + 0.006 * meltZone) * motion;

    // Subtle periodic horizontal glitch displacement bands
    float glitchBeat = smoothstep(0.86, 0.99, sin(t * 1.15) * sin(t * 2.7 + 1.3));
    float sliceId = floor(vUv.y * 28.0 + floor(t * 9.0) * 0.37);
    float sliceRand = hash11(sliceId) - 0.5;
    float glitchX = sliceRand * glitchBeat * 0.042 * motion;

    vec2 finalUv = baseUv + vec2(liq.x * (0.005 + 0.028 * meltZone) + waveX + glitchX, liq.y * (0.003 + 0.01 * meltZone) + waveY);
    vec2 safeUv = clamp(finalUv, 0.002, 0.998);

    // Chromatic RGB split pulsing subtly on glitch beats & unlock flashes
    float ca = (0.0022 + 0.0065 * glitchBeat + 0.0045 * uUnlockPulse + 0.003 * meltZone) * motion;
    vec3 col;
    col.r = texture2D(uTexture, clamp(finalUv + vec2(ca, 0.0), 0.002, 0.998)).r;
    col.g = texture2D(uTexture, safeUv).g;
    col.b = texture2D(uTexture, clamp(finalUv - vec2(ca, 0.0), 0.002, 0.998)).b;

    // Subtle animated horizontal scanlines matching the original photograph's CRT aesthetic
    float scan = sin((vUv.y * 420.0) - t * 12.0) * 0.5 + 0.5;
    col *= mix(1.0, 0.91 + 0.09 * scan, 0.55);

    // Shifting neon pink, violet, cyan & orange ambient light pulse
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 neonPink = vec3(1.0, 0.18, 0.78);
    vec3 neonViolet = vec3(0.54, 0.16, 1.0);
    vec3 neonCyan = vec3(0.0, 0.94, 1.0);
    vec3 shiftLight = mix(neonPink, neonViolet, sin(t * 0.65) * 0.5 + 0.5);
    shiftLight = mix(shiftLight, neonCyan, pow(sin(t * 0.42 + vUv.x * 2.0) * 0.5 + 0.5, 4.0) * 0.45);
    float pulse = (0.08 + 0.06 * sin(t * 1.45) + 0.22 * uUnlockPulse) * smoothstep(0.25, 0.85, lum);
    col += shiftLight * pulse;

    // Keep deep dark contrast & comfortable focus dim while writing inside a chamber
    vec2 sc = (vUv - 0.5) * vec2(1.12, 1.0);
    col *= 1.0 - smoothstep(0.36, 1.12, length(sc)) * 0.42;
    col *= mix(0.84, 0.48, uFocusDim);

    // Seamless noise-driven emergence out of Cosmic Hands radial energy
    float revNoise = fbm3(vec3(vUv * 4.5, uTime * 0.25)) * 0.25;
    float revDist = length((vUv - vec2(0.5, 0.5)) * vec2(uAspect * 0.8, 1.0)) + revNoise;
    float revEdge = mix(-0.35, 1.58, smoothstep(0.0, 1.0, uReveal));
    float alpha = 1.0 - smoothstep(revEdge - 0.2, revEdge + 0.2, revDist);

    // Electric pink-to-violet rim glowing along the emerging portal edge
    float rim = exp(-pow((revDist - revEdge) / 0.09, 2.0)) * (1.0 - smoothstep(0.85, 1.0, uReveal));
    col += mix(neonCyan, neonPink, 0.62) * rim * 0.85;

    gl_FragColor = vec4(col, alpha);
  }
`;
