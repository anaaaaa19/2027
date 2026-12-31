/**
 * Custom GLSL Shaders for VIEW YOUR DIARY:
 *   1. Exact razor-sharp uploaded Cosmic Portal doorway photograph (`cosmic-portal-2k.webp`).
 *   2. Surrounding aurora, lightning, gathering energy & explosive radial burst for title reveal.
 *   3. SLOW, HYPNOTIC, LAYERED INFINITE COSMIC TUNNEL (log-polar perspective depth mapping
 *      with repeating concentric glowing rings, swirling galaxies & actual portal artwork walls!).
 *   4. Seamless widening into the DIARY-VIEWING COSMOS — carrying the exact portal photograph,
 *      tunnel rings, midnight-purple/violet/magenta/cosmic-blue palette & drifting dust straight
 *      into the live background surrounding the physical open diary book!
 */

export const PORTAL_DOOR_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const PORTAL_DOOR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform vec2 uTexelSize;
  uniform float uTime;
  uniform float uAspect;
  uniform float uTexAspect;        // 736 / 920 = 0.8000
  uniform float uEnterFade;        // 0 -> 1 darkens previous scene into portal
  uniform float uDoorReveal;       // 0 -> 1 illuminates full sharp reference photo
  uniform float uCameraGlide;      // 0 -> 1 ultra-subtle 1.00 -> 1.06 presence drift
  uniform float uGather;           // 0 -> 1 energy gathers inward right before burst
  uniform float uBurst;            // 0 -> 1 explosive radial light burst behind title
  uniform float uTitleGlow;        // 0 -> 1 subtle cinematic dim behind title
  uniform float uTunnelBlend;      // 0 -> 1 unfolds layered infinite cosmic tunnel
  uniform float uTunnelTravel;     // monotonically increasing slow depth travel
  uniform float uTunnelWiden;      // 0 -> 1 widens tunnel smoothly into diary chamber
  uniform float uBookMode;         // 0 -> 1 live continuation backdrop around open diary
  uniform float uReducedMotion;
  uniform vec2 uMouse;             // subtle dimensional parallax

  varying vec2 vUv;

  const float TAU = 6.28318530718;
  const vec2 VORTEX_UV = vec2(0.50, 0.70);
  const vec3 C_MIDNIGHT = vec3(0.0627, 0.0353, 0.1216); // #10091F
  const vec3 C_PURPLE   = vec3(0.1059, 0.0627, 0.2196); // #1B1038
  const vec3 C_BLUE     = vec3(0.1412, 0.2431, 0.5686); // #243E91
  const vec3 C_VIOLET   = vec3(0.4627, 0.1725, 1.0000); // #762CFF
  const vec3 C_MAGENTA  = vec3(0.9412, 0.1686, 0.8471); // #F02BD8
  const vec3 C_LAVENDER = vec3(0.7843, 0.6627, 1.0000); // #C8A9FF
  const vec3 C_CYAN     = vec3(0.3200, 0.8800, 1.0000);
  const vec3 C_IVORY    = vec3(0.9490, 0.9137, 0.8667); // #F2E9DD

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p = rot * p * 2.03 + vec2(1.9, 6.4);
      a *= 0.5;
    }
    return v;
  }

  vec3 sampleSharp(sampler2D tex, vec2 uv, float amount) {
    vec3 c = texture2D(tex, uv).rgb;
    vec3 n = texture2D(tex, clamp(uv + vec2(0.0, uTexelSize.y), 0.001, 0.999)).rgb;
    vec3 s = texture2D(tex, clamp(uv - vec2(0.0, uTexelSize.y), 0.001, 0.999)).rgb;
    vec3 e = texture2D(tex, clamp(uv + vec2(uTexelSize.x, 0.0), 0.001, 0.999)).rgb;
    vec3 w = texture2D(tex, clamp(uv - vec2(uTexelSize.x, 0.0), 0.001, 0.999)).rgb;
    vec3 mn = min(c, min(min(n, s), min(e, w)));
    vec3 mx = max(c, max(max(n, s), max(e, w)));
    vec3 avg = (n + s + e + w) * 0.25;
    return clamp(c + (c - avg) * amount, mn * 0.98, mx * 1.02);
  }

  /** Multi-layer Infinite Cosmic Tunnel reusing exact portal photograph textures & glowing rings */
  vec3 renderInfiniteTunnel(vec2 sc, float t, float travel, float widen, float ambientCalm) {
    // Widening slowly relaxes tunnel radius so it opens gracefully into the diary universe
    float rRaw = length(sc);
    float rEffective = rRaw / mix(1.0, 2.05, widen);
    float rSafe = max(0.055, rEffective);
    float ang = atan(sc.y, sc.x);

    // Log-polar perspective depth (creates true endless corridor receding into infinity)
    float depth = 0.52 / rSafe + travel;
    float spin = ang / TAU + travel * 0.06 + sin(depth * 0.55) * 0.04;

    // Layer 1: Repeating tunnel walls textured directly from the uploaded cosmic portal artwork
    vec2 wallUvA = vec2(abs(mod(spin * 2.0 - 0.5, 2.0) - 1.0), abs(mod(depth * 0.34, 2.0) - 1.0));
    vec2 wallUvB = vec2(abs(mod(spin * 2.0 + 0.5, 2.0) - 1.0), abs(mod(depth * 0.19 + 0.37, 2.0) - 1.0));
    vec3 texA = texture2D(uTexture, clamp(wallUvA * vec2(0.46, 0.62) + vec2(0.27, 0.24), 0.01, 0.99)).rgb;
    vec3 texB = texture2D(uTexture, clamp(wallUvB * vec2(0.48, 0.68) + vec2(0.26, 0.22), 0.01, 0.99)).rgb;
    vec3 wallTex = mix(texA, texB, 0.45);

    // Re-harmonize tunnel wall tone cleanly into midnight violet / electric purple / magenta / cosmic blue
    float wallLum = dot(wallTex, vec3(0.299, 0.587, 0.114));
    vec3 gradedWall = mix(
      mix(C_MIDNIGHT, C_BLUE, smoothstep(0.05, 0.5, wallLum)),
      mix(C_VIOLET, C_MAGENTA, 0.45 + 0.45 * sin(depth * 0.8 + ang * 2.0)),
      smoothstep(0.22, 0.85, wallLum)
    );
    // Keep rich authentic portal galaxy hints bleeding through
    vec3 tunnelCol = mix(gradedWall, wallTex * vec3(0.92, 0.72, 1.15), 0.42);

    // Layer 2: Rotating celestial mandala & concentric glowing rings receding forever
    float ringFreq = mix(4.2, 2.6, widen);
    float ringWave = pow(sin(depth * ringFreq - t * 0.55) * 0.5 + 0.5, 8.0);
    float mandala = pow(max(0.0, cos(ang * 12.0 + depth * 1.4 - t * 0.25)), 10.0);
    float mandalaRing = mandala * pow(sin(depth * 2.1) * 0.5 + 0.5, 3.0);

    vec3 ringCol = mix(C_VIOLET, mix(C_MAGENTA, C_LAVENDER, sin(depth * 0.65) * 0.5 + 0.5), 0.5);
    float ringStrength = mix(0.68, 0.34, ambientCalm);
    tunnelCol += ringCol * ringWave * ringStrength * smoothstep(0.04, 0.28, rRaw);
    tunnelCol += mix(C_BLUE, C_CYAN, 0.38) * mandalaRing * mix(0.38, 0.18, ambientCalm);

    // Layer 3: Subtle flowing magenta-violet nebula ribbons along corridor depth
    float neb = fbm(vec2(spin * 5.5, depth * 0.75 - t * 0.12));
    tunnelCol += mix(C_MAGENTA, C_VIOLET, neb) * pow(neb, 2.2) * mix(0.42, 0.24, ambientCalm);

    // Layer 4: Luminous horizon glow deep inside the endless vanishing point
    float horizonGlow = exp(-rEffective * rEffective * mix(6.5, 2.2, widen));
    vec3 coreTint = mix(C_VIOLET, mix(C_LAVENDER, C_IVORY, 0.58), 0.5 + 0.3 * sin(t * 0.4));
    tunnelCol += coreTint * horizonGlow * mix(0.75, 0.22, ambientCalm);

    // Soft atmospheric darkness around extreme outer rim for depth
    tunnelCol *= smoothstep(0.02, 0.22, rRaw) * 0.55 + 0.45;
    tunnelCol *= 1.0 - smoothstep(0.65, 1.45, rRaw) * mix(0.28, 0.46, ambientCalm);

    // Gradual brightness bloom as camera glides deeper (relaxes softly once book arrives)
    tunnelCol *= mix(1.0 + 0.28 * (1.0 - widen), 0.72, ambientCalm);
    return tunnelCol;
  }

  void main() {
    float motion = 1.0 - uReducedMotion;
    float t = uTime * motion;
    vec2 mouseShift = (uMouse - 0.5) * vec2(0.018, 0.013) * motion;
    vec2 sc = (vUv - 0.5 + mouseShift) * vec2(uAspect, 1.0);
    float rScreen = length(sc);

    // ------------------------------------------------------------------
    // 1. LIVING MIDNIGHT-VIOLET VOID & AURORA (margins around sharp doorway)
    // ------------------------------------------------------------------
    float neb1 = fbm(sc * 2.1 + vec2(t * 0.045, -t * 0.032));
    float neb2 = fbm(sc * 3.2 - vec2(t * 0.035, t * 0.05) + 4.1);
    vec3 cosmicBg = mix(C_MIDNIGHT, C_PURPLE, smoothstep(0.2, 0.85, neb1));
    cosmicBg += C_BLUE * pow(smoothstep(0.42, 0.95, neb2), 2.0) * 0.32;

    float aurora = sin(vUv.x * 5.5 + neb1 * 4.2 + t * 0.45) * 0.5 + 0.5;
    aurora *= smoothstep(0.02, 0.35, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
    vec3 auroraCol = mix(C_VIOLET, mix(C_MAGENTA, C_CYAN, sin(t * 0.3 + vUv.y * 3.0) * 0.5 + 0.5), neb2);
    cosmicBg += auroraCol * pow(aurora, 2.8) * 0.3;

    // Fine twinkling stars
    vec2 starCell = floor(vUv * vec2(88.0 * uAspect, 88.0));
    vec2 starLocal = fract(vUv * vec2(88.0 * uAspect, 88.0)) - 0.5;
    float sr = hash21(starCell);
    if (sr > 0.954) {
      float tw = 0.45 + 0.55 * sin(t * (1.8 + sr * 2.6) + sr * 90.0);
      cosmicBg += mix(C_LAVENDER, mix(C_MAGENTA, C_IVORY, fract(sr * 17.3)), 0.5) * exp(-dot(starLocal, starLocal) * 44.0) * tw;
    }

    vec3 col = cosmicBg;

    // ------------------------------------------------------------------
    // 2. SHARP EXACT PORTAL PHOTOGRAPH (phases into the infinite tunnel!)
    // ------------------------------------------------------------------
    if (uTunnelBlend < 0.999) {
      float zoomScale = mix(1.0, 1.06, smoothstep(0.0, 1.0, uCameraGlide));
      vec2 texUv = vUv - 0.5;
      if (uAspect > uTexAspect) {
        texUv.x *= uAspect / uTexAspect;
      } else {
        texUv.y *= uTexAspect / uAspect;
      }
      texUv = texUv / zoomScale + vec2(0.5, 0.5) + mouseShift * 0.35;

      float inX = smoothstep(0.0, 0.055, texUv.x) * (1.0 - smoothstep(0.945, 1.0, texUv.x));
      float inY = smoothstep(0.0, 0.02, texUv.y) * (1.0 - smoothstep(0.98, 1.0, texUv.y));
      float photoMask = inX * inY;
      vec2 safeUv = clamp(texUv, 0.001, 0.999);
      vec3 photo = sampleSharp(uTexture, safeUv, 0.34);

      // Subtle mirror shimmer along lower floor pool
      float reflMask = (1.0 - smoothstep(0.18, 0.255, safeUv.y)) * step(0.30, safeUv.x) * step(safeUv.x, 0.68);
      photo += mix(C_VIOLET, C_MAGENTA, sin(safeUv.y * 85.0 - t * 2.1) * 0.5 + 0.5) * reflMask * 0.075 * motion;

      col = mix(cosmicBg, photo, photoMask * smoothstep(0.0, 1.0, uDoorReveal));

      // Flowing iridescent edges & electric lightning crackling on portal frame
      float minEdge = min(abs(texUv.x - 0.304), abs(texUv.x - 0.676));
      float vSpan = smoothstep(0.24, 0.32, texUv.y) * step(texUv.y, 1.01);
      float flowWave = pow(sin(texUv.y * 15.0 - t * 3.2 + fbm(vec2(texUv.x * 12.0, texUv.y * 6.0 - t * 1.1)) * 3.2) * 0.5 + 0.5, 3.0);
      col += mix(C_VIOLET, mix(C_MAGENTA, C_CYAN, flowWave), 0.55) * exp(-pow(minEdge / 0.018, 2.0)) * vSpan * (0.45 + 0.5 * flowWave + 0.5 * uTitleGlow) * smoothstep(0.2, 0.9, uDoorReveal) * motion;

      float boltL = exp(-pow((abs(texUv.x - 0.304) - abs(fbm(vec2(texUv.y * 18.0 - t * 6.8, t * 2.0)) - 0.5) * 0.09) / 0.0045, 2.0)) * step(0.0, 0.31 - texUv.x + 0.09);
      float boltR = exp(-pow((abs(texUv.x - 0.676) - abs(fbm(vec2(texUv.y * 18.0 + t * 6.1 + 3.7, t * 1.9)) - 0.5) * 0.09) / 0.0045, 2.0)) * step(0.0, texUv.x - 0.67 + 0.09);
      float lFlash = smoothstep(0.55, 0.98, sin(t * 3.6) * sin(t * 6.2 + 1.4)) * 0.72 + 0.28 + uBurst * 0.8;
      col += mix(C_LAVENDER, C_MAGENTA, 0.35) * (boltL + boltR) * vSpan * lFlash * 0.68 * smoothstep(0.3, 1.0, uDoorReveal) * motion;

      // Gathering rings & explosive burst behind VIEW YOUR DIARY
      vec2 cRel = sc - vec2(0.0, 0.06);
      float cDist = length(cRel);
      float cAng = atan(cRel.y, cRel.x);
      if (uGather > 0.001) {
        float gPos = mix(0.95, 0.04, smoothstep(0.0, 1.0, uGather));
        col += mix(C_VIOLET, C_CYAN, 0.4) * exp(-pow((cDist - gPos) / 0.065, 2.0)) * 0.7 * (1.0 - uBurst * 0.65);
      }
      if (uBurst > 0.001) {
        float b = smoothstep(0.0, 1.0, uBurst);
        float bRing = exp(-pow((cDist - b * 0.82) / (0.08 + 0.14 * b), 2.0)) * (1.0 - b * 0.55);
        float bRays = pow(max(0.0, cos(cAng * 26.0 - sin(t) * 0.35)), 14.0) * exp(-cDist * 1.45);
        float bCore = exp(-cDist * cDist * mix(16.0, 4.5, b)) * (1.0 - b * 0.45);
        col += mix(C_MAGENTA, mix(C_LAVENDER, C_IVORY, 0.58), 0.5) * (bRing * 0.82 + bRays * 0.68 * (1.0 - b * 0.35) + bCore * 0.88);
      }

      float titleDim = exp(-dot(cRel * vec2(0.85, 1.8), cRel * vec2(0.85, 1.8)) * 2.2) * uTitleGlow;
      col = mix(col, col * 0.52 + C_MIDNIGHT * 0.28, titleDim * 0.62);
    }

    // ------------------------------------------------------------------
    // 3. SLOW INFINITE COSMIC TUNNEL & LIVE DIARY-VIEWING BACKDROP
    // ------------------------------------------------------------------
    if (uTunnelBlend > 0.001) {
      // Gentle ongoing slow drift keeps the diary world alive even after arriving
      float slowTravel = uTunnelTravel + t * 0.045 * uBookMode;
      vec3 tunnelCol = renderInfiniteTunnel(sc, t, slowTravel, uTunnelWiden, uBookMode);

      // Keep soft recognizable echo of the uploaded portal artwork faintly behind the open book
      if (uBookMode > 0.001) {
        vec2 echoUv = vUv - 0.5;
        if (uAspect > uTexAspect) echoUv.x *= uAspect / uTexAspect;
        else echoUv.y *= uTexAspect / uAspect;
        echoUv = echoUv / 1.04 + vec2(0.5, 0.5) + mouseShift * 0.45;
        float eMask = smoothstep(0.0, 0.08, echoUv.x) * (1.0 - smoothstep(0.92, 1.0, echoUv.x));
        vec3 echoPhoto = texture2D(uTexture, clamp(echoUv, 0.002, 0.998)).rgb;
        tunnelCol = mix(tunnelCol, tunnelCol + echoPhoto * vec3(0.45, 0.25, 0.62) * 0.32, eMask * uBookMode);

        // Soft violet-magenta backlight halo framing the physical open book
        vec2 bookAura = (vUv - 0.5) * vec2(0.92, 1.12);
        tunnelCol += mix(C_VIOLET, C_MAGENTA, 0.38 + 0.16 * sin(t * 0.38)) * exp(-dot(bookAura, bookAura) * 2.6) * 0.28 * uBookMode;
      }

      // Open the infinite tunnel organically outward from the portal vortex center (zero hard cut!)
      float openEdge = smoothstep(0.0, 1.0, uTunnelBlend) * 1.48;
      float radialMask = 1.0 - smoothstep(openEdge - 0.28, openEdge + 0.18, length(sc - vec2(0.0, 0.12)));
      float blendAmt = max(radialMask, smoothstep(0.65, 1.0, uTunnelBlend));
      col = mix(col, tunnelCol, blendAmt);

      // Luminous leading ring marking the smooth portal-to-tunnel transformation
      float seamRing = exp(-pow((length(sc - vec2(0.0, 0.12)) - openEdge) / 0.11, 2.0)) * (1.0 - smoothstep(0.82, 1.0, uTunnelBlend));
      col += mix(C_VIOLET, mix(C_LAVENDER, C_IVORY, 0.5), 0.5) * seamRing * 0.72;
    }

    // Gentle persistent star speckles over tunnel & diary environment
    col += mix(C_LAVENDER, C_IVORY, fract(sr * 13.7)) * exp(-dot(starLocal, starLocal) * 44.0) * step(0.962, sr) * (0.45 + 0.45 * sin(t * 2.0 + sr * 60.0)) * (0.6 * uTunnelBlend);

    gl_FragColor = vec4(col, uEnterFade);
  }
`;

export const PORTAL_DUST_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uBurst;
  uniform float uTunnelBlend;
  uniform float uBookMode;
  uniform float uReducedMotion;
  attribute float aScale;
  attribute float aPhase;
  attribute float aKind; // 0 = drifting dust/ember, 1 = title burst spark
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float motion = 1.0 - uReducedMotion;
    float t = uTime * motion;
    vec3 p = position;

    if (aKind > 0.5) {
      vec2 dir = normalize(p.xy + vec2(0.001));
      float push = uBurst * 1.25 * (0.55 + aPhase * 0.85);
      p.xy = dir * (0.04 + push);
      float visible = uBurst * (1.0 - uBurst * 0.55) * (1.0 - uTunnelBlend);
      gl_Position = vec4(p.xy, 0.0, 1.0);
      gl_PointSize = clamp(aScale * (1.1 + push * 1.2), 2.0, 14.0);
      vColor = aColor;
      vAlpha = visible * (0.65 + 0.35 * sin(t * 5.0 + aPhase * 12.0));
      return;
    }

    // Slow, hypnotic forward drift through the infinite tunnel & around the open book
    float speed = mix(0.025, 0.072, uTunnelBlend * (1.0 - uBookMode * 0.65)) * motion;
    float z = fract(p.z + t * speed) * 2.4 - 1.2;
    float depth = 1.0 / max(0.35, 1.5 - z);
    vec2 orbit = vec2(sin(t * 0.32 + aPhase * 6.28), cos(t * 0.25 + aPhase * 6.28)) * 0.048 * motion;
    gl_Position = vec4((p.xy + orbit) * depth, 0.0, 1.0);
    gl_PointSize = clamp(aScale * depth * mix(1.0, 1.22, uTunnelBlend * (1.0 - uBookMode)), 1.5, 12.0);

    vColor = aColor;
    float tw = 0.45 + 0.55 * sin(t * 2.1 + aPhase * 5.0);
    float fade = smoothstep(-1.2, -0.35, z) * (1.0 - smoothstep(0.7, 1.2, z));
    vAlpha = tw * fade * mix(0.88, 0.58, uBookMode);
  }
`;

export const PORTAL_DUST_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = (exp(-d * d * 16.0) + smoothstep(0.5, 0.0, d) * 0.42) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
  }
`;
