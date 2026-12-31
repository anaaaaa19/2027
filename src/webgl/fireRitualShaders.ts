/**
 * Custom GLSL Shaders for THE FIRE RITUAL scene (after Year Selection, before Vault).
 *
 * Foundation: User's exact uploaded flaming-hand photograph (`flaming-hand.jpg`, 736x920).
 * Palette preserved: Deep indigo/violet cosmos, electric blue, molten orange, incandescent yellow.
 *
 * Effects:
 *   1. Articulated finger-opening warp (`uHandOpen`): gently fans & lifts the 4 curled fingers
 *      outward around the palm/wrist pivot so the silhouetted hand visibly opens over time.
 *   2. Targeted flame advection (`uFireIntensity`): isolates warm orange/yellow & electric-blue
 *      flame tongues using hue/luminance masks and twists/flickers them organically upward.
 *   3. Extending volumetric procedural fire (`uFireExtend` & `uForwardSurge`): billows flowing
 *      violet -> electric-blue -> orange -> yellow fire outward from the open hand across the
 *      entire screen and rushes forward toward the upcoming vault entrance endpoint.
 *   4. GPU ember/spark particle shaders matching the exact photograph's four-colour palette.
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
    vec3 shift = vec3(19.3, 41.7, 13.1);
    for (int i = 0; i < 3; i++) {
      v += a * snoise(p);
      p = p * 2.05 + shift;
      a *= 0.5;
    }
    return v;
  }
`;

export const FIRE_HAND_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const FIRE_HAND_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform float uTime;
  uniform float uAspect;
  uniform float uTexAspect;        // 736 / 920 = 0.8
  uniform float uReveal;           // 0 -> 1 flaming hand emerges from deep indigo darkness
  uniform float uHandOpen;         // 0 -> 1 articulated fingers gradually open & fan outward
  uniform float uFireIntensity;    // 0 -> 1 fire flows, twists & intensifies around hand
  uniform float uFireExtend;       // 0 -> 1 flames extend outward across entire screen
  uniform float uForwardSurge;     // 0 -> 1 flames rush forward toward upcoming vault entrance
  uniform float uVortex;           // 0 -> 1 inward spiral vortex pulling flames toward center ENTER
  uniform float uColorMorph;       // 0 -> 1 shifts orange/yellow fire -> violet/magenta/cyan/green
  uniform float uTextDim;          // 0 -> 1 gentle localized scrim keeping text crisp
  uniform float uReducedMotion;
  uniform vec2 uMouse;             // subtle pointer look drift

  varying vec2 vUv;

  ${NOISE_GLSL}

  vec2 coverUv(vec2 uv, float planeAspect, float texAspect) {
    vec2 ratio = vec2(
      min(planeAspect / texAspect, 1.0),
      min(texAspect / planeAspect, 1.0)
    );
    return (uv - 0.5) * ratio + 0.5;
  }

  /**
   * Localized articulated rotation around a knuckle/palm pivot so each curled
   * finger gently unfurls outward as uHandOpen progresses 0 -> 1.
   */
  vec2 fingerUnfurl(vec2 uv, vec2 pivot, vec2 regionCenter, vec2 regionRadius, float maxAngle, float liftY, float openAmt) {
    vec2 d = (uv - regionCenter) / regionRadius;
    float w = exp(-dot(d, d) * 1.8) * openAmt;
    float ang = maxAngle * w;
    float ca = cos(ang);
    float sa = sin(ang);
    vec2 rel = uv - pivot;
    vec2 rotated = mat2(ca, -sa, sa, ca) * rel + pivot;
    // Slight upward extension along the opening vector
    rotated.y -= liftY * w;
    return rotated - uv;
  }

  void main() {
    float motion = 1.0 - uReducedMotion;
    float t = uTime * motion;

    // Gentle breathing camera parallax & subtle forward depth move during surge
    vec2 mouseShift = (uMouse - 0.5) * vec2(0.02, 0.014) * motion;
    float surgeZoom = 1.0 + uForwardSurge * 0.28 + sin(t * 0.5) * 0.008 * motion;
    vec2 screenUv = (vUv - 0.5) / surgeZoom + 0.5 + mouseShift;

    // Base cover mapping preserving exact 736x920 aspect ratio
    vec2 baseUv = coverUv(screenUv, uAspect, uTexAspect);
    vec2 uv = baseUv;

    // ----- 1. ARTICULATED FINGER-OPENING WARP (exact coordinates in flaming-hand.jpg) -----
    float openEase = smoothstep(0.0, 1.0, uHandOpen) * motion;
    // Subtle alive micro-flex even after hand finishes opening
    float aliveFlex = sin(t * 0.72) * 0.08 * openEase;
    float openTotal = openEase * (1.0 + aliveFlex);

    vec2 palmPivot = vec2(0.47, 0.34);
    // Leftmost curled finger (fans left & slightly upward)
    uv += fingerUnfurl(baseUv, vec2(0.41, 0.36), vec2(0.30, 0.55), vec2(0.14, 0.19), -0.17, 0.032, openTotal);
    // Index finger (opens upward & slightly left)
    uv += fingerUnfurl(baseUv, vec2(0.45, 0.38), vec2(0.38, 0.64), vec2(0.14, 0.18), -0.11, 0.048, openTotal);
    // Middle finger (extends gracefully upward)
    uv += fingerUnfurl(baseUv, palmPivot, vec2(0.55, 0.69), vec2(0.15, 0.18), 0.06, 0.056, openTotal);
    // Outer ring/pinky finger (fans outward right & up)
    uv += fingerUnfurl(baseUv, vec2(0.56, 0.36), vec2(0.71, 0.57), vec2(0.15, 0.19), 0.16, 0.042, openTotal);

    // Sample un-displaced reference color to identify exact fire pixels vs dark hand/cosmos
    vec3 refCol = texture2D(uTexture, clamp(uv, 0.002, 0.998)).rgb;
    float warmFire = smoothstep(0.28, 0.78, refCol.r - refCol.b * 0.35);
    float blueFire = smoothstep(0.38, 0.78, refCol.b - refCol.r * 0.15) * smoothstep(0.25, 0.7, vUv.y);
    float handMask = 1.0 - smoothstep(0.03, 0.18, dot(refCol, vec3(0.333)));
    float fireMask = clamp(warmFire + blueFire * 0.85, 0.0, 1.0) * (1.0 - handMask * 0.85);

    // ----- 2. ORGANIC RISING, TWISTING FLAME ADVECTION -----
    float flicker = (0.72 + 0.28 * sin(t * 7.2 + uv.x * 9.0) * cos(t * 5.1 + uv.y * 6.0)) * motion;
    vec3 nPos = vec3(uv.x * 6.2, uv.y * 4.4 - t * (1.15 + uFireIntensity * 0.85), t * 0.45);
    float turbX = fbm3(nPos);
    float turbY = fbm3(nPos + vec3(7.3, 14.1, 2.9));

    // Stronger flame dance around fingers & wrist; restrained shimmer elsewhere
    float dispScale = (0.006 + 0.034 * fireMask * (0.35 + uFireIntensity * 0.95) + 0.022 * uFireExtend) * motion;
    vec2 warpedUv = uv + vec2(turbX * 1.15, turbY * 0.75 - fireMask * 0.025 * uFireIntensity) * dispScale;

    // Subtle chromatic heat shimmer strictly inside flickering flames
    float ca = (0.002 + fireMask * 0.006 * uFireIntensity + uForwardSurge * 0.005) * motion;
    vec3 photoCol = vec3(
      texture2D(uTexture, clamp(warpedUv + vec2(ca, 0.0), 0.002, 0.998)).r,
      texture2D(uTexture, clamp(warpedUv, 0.002, 0.998)).g,
      texture2D(uTexture, clamp(warpedUv - vec2(ca, 0.0), 0.002, 0.998)).b
    );

    // Live warm/electric rim glow pulsing along the fingers & wrist
    float rimPulse = 1.0 + (0.28 * sin(t * 3.4) + 0.16 * flicker) * uFireIntensity;
    photoCol += vec3(1.0, 0.45, 0.08) * warmFire * 0.16 * uFireIntensity * rimPulse;
    photoCol += vec3(0.28, 0.42, 1.0) * blueFire * 0.22 * uFireIntensity * rimPulse;

    // ----- 3. EXTENDING VOLUMETRIC FIRE SWEEPING ACROSS THE SCREEN -----
    // Origin centered right over the open hand's palm & rising fingertips
    vec2 origin = vec2(0.50, 0.42);
    vec2 rel = (vUv - origin) * vec2(uAspect, 1.0);
    float dist = length(rel);

    // Flowing multi-octave noise curtains billowing outward & surging forward
    float flowAngle = atan(rel.y, rel.x);
    // Swirl spiral arms inward when uVortex ramps up after clicking ENTER
    float spiralTwist = uVortex * (2.8 - dist * 1.4);
    float sca = cos(spiralTwist);
    float ssa = sin(spiralTwist);
    vec2 vortexRel = mat2(sca, -ssa, ssa, sca) * rel;
    vec3 extCoord = vec3(
      vortexRel * (2.6 - uForwardSurge * 0.9 + uVortex * 1.1) + vec2(sin(t * 0.55) * 0.35, -t * (0.95 + uFireExtend * 0.9)),
      t * (0.42 + uVortex * 0.85)
    );
    float flameNoise1 = fbm3(extCoord);
    float flameNoise2 = fbm3(extCoord * 1.9 + vec3(4.2, -t * 1.1, 1.8));
    float flameShape = clamp(flameNoise1 * 0.65 + flameNoise2 * 0.55 + 0.52, 0.0, 1.0);

    // Radial tongues radiating smoothly from the open hand to fill the entire viewport
    float radialBias = 1.0 - smoothstep(0.0, mix(0.28, 1.45, smoothstep(0.0, 1.0, uFireExtend)), dist);
    float upwardBias = smoothstep(-0.45, 0.85, vUv.y + flameNoise1 * 0.35);
    float corona = radialBias * mix(0.45, 1.0, upwardBias) * smoothstep(0.18, 0.82, flameShape);
    // Forward surge + spiral vortex rings pulling fire inward toward ENTER portal
    float surgeWave = sin(dist * (10.0 + uVortex * 4.0) - t * (4.5 + uVortex * 3.0) + flowAngle * (2.0 + uVortex * 4.0) + flameNoise2 * 3.0) * 0.5 + 0.5;
    float extAlpha = clamp(
      corona * (0.28 + uFireExtend * 0.95) +
      surgeWave * (uForwardSurge * 0.42 + uVortex * 0.48) * smoothstep(0.12, 0.95, flameShape),
      0.0,
      1.0
    );

    // Exact four-colour ritual fire palette morphing into cosmic violet / magenta / cyan / neon-green
    vec3 cViolet = vec3(0.44, 0.14, 0.88);
    vec3 cBlue   = vec3(0.16, 0.38, 1.0);
    vec3 cOrange = vec3(1.0, 0.36, 0.06);
    vec3 cYellow = vec3(1.0, 0.90, 0.46);

    vec3 mViolet  = vec3(0.54, 0.16, 1.0);
    vec3 mMagenta = vec3(1.0, 0.18, 0.82);
    vec3 mCyan    = vec3(0.0, 0.96, 1.0);
    vec3 mGreen   = vec3(0.24, 1.0, 0.42);

    float cm = smoothstep(0.0, 1.0, uColorMorph);
    cBlue   = mix(cBlue, mCyan, cm);
    cOrange = mix(cOrange, mMagenta, cm);
    cYellow = mix(cYellow, mix(mGreen, mCyan, 0.5), cm);
    cViolet = mix(cViolet, mViolet, cm);

    float heat = clamp(flameShape * 1.1 + (1.0 - dist) * 0.35 - 0.15, 0.0, 1.0);
    vec3 extColor = mix(cViolet, cBlue, smoothstep(0.08, 0.42, heat));
    extColor = mix(extColor, cOrange, smoothstep(0.36, 0.72, heat));
    extColor = mix(extColor, cYellow, smoothstep(0.68, 0.98, heat));

    // Blend procedural extending fire additively & screen-like so photo glows through organically
    vec3 combined = photoCol + extColor * extAlpha * (0.48 + uFireIntensity * 0.25 + uFireExtend * 0.45);
    combined = mix(combined, extColor * 1.06, (uForwardSurge * 0.52 + uVortex * 0.45) * extAlpha);

    // Bright center portal eye ignition right as ENTER erupts into the cosmic dimension
    float centerCore = exp(-dist * dist * (7.5 - uVortex * 2.5)) * uVortex * 0.85;
    combined += mix(vec3(1.0, 0.82, 0.36), vec3(0.95, 0.32, 1.0), cm) * centerCore;

    // Localized subtle readability scrim strictly during progressive sentence reveal
    vec2 tc = (vUv - vec2(0.5, 0.52)) * vec2(1.15, 1.75);
    float textScrim = exp(-dot(tc, tc) * 1.8) * uTextDim * 0.46;
    combined *= 1.0 - textScrim;

    // Gentle indigo-black emergence from darkness at start of Scene
    vec3 abyss = vec3(0.04, 0.03, 0.10);
    float revNoise = fbm3(vec3(vUv * 3.8, uTime * 0.18)) * 0.22;
    float revRadius = mix(-0.35, 1.45, smoothstep(0.0, 1.0, uReveal));
    float revMask = 1.0 - smoothstep(revRadius - 0.22, revRadius + 0.22, length((vUv - vec2(0.5, 0.45)) * vec2(uAspect * 0.78, 1.0)) + revNoise);
    vec3 finalCol = mix(abyss, combined, revMask);

    gl_FragColor = vec4(finalCol, clamp(smoothstep(0.0, 0.22, uReveal), 0.0, 1.0));
  }
`;

export const EMBER_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSurge;
  uniform float uIntensity;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.6, -mvPos.z);

    float twinkle = 0.62 + 0.38 * sin(uTime * 6.5 + aPhase * 12.0);
    gl_PointSize = aSize * uPixelRatio * (1.0 + uSurge * 1.35) * (160.0 / dist) * twinkle;
    vAlpha = clamp((0.35 + uIntensity * 0.65) * twinkle * smoothstep(24.0, 4.0, dist), 0.0, 1.0);

    gl_Position = projectionMatrix * mvPos;
  }
`;

export const EMBER_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    if (d > 1.0) discard;

    float core = exp(-d * d * 5.2);
    float halo = pow(1.0 - d, 2.2) * 0.6;
    vec3 col = mix(vColor, vec3(1.0, 0.96, 0.8), core * 0.65);

    gl_FragColor = vec4(col, (core + halo) * vAlpha);
  }
`;
