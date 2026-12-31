/**
 * Shared GLSL noise & organic liquid masking shaders.
 *
 * Designed around the motion language of Podium:
 * - Domain-warped 2D/3D Simplex noise for irregular, asymmetrical liquid silhouettes
 *   (never a circle, ellipse, or basic blob).
 * - Progressive ink-on-water expansion with soft anti-aliased boundary feathering.
 * - Subtle trailing cursor impulse field + ripple wake.
 * - Restrained chromatic dispersion strictly along moving liquid edges.
 * - Exact aspect-preserving cover UV math with optional inset cropping.
 */

export const LIQUID_COMMON_GLSL = /* glsl */ `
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
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;

    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    vec3 shift = vec3(19.3, 47.1, 11.7);
    for (int i = 0; i < 3; i++) {
      v += a * snoise(p);
      p = p * 2.03 + shift;
      a *= 0.5;
    }
    return v;
  }

  /**
   * Computes aspect-preserving cover UVs with optional source crop inset
   * and focal anchor.
   */
  vec2 coverUv(
    vec2 uv,
    float planeAspect,
    float texAspect,
    vec2 focal,
    vec4 inset
  ) {
    // inset = (left, bottom, right, top)
    vec2 insetMin = inset.xy;
    vec2 insetSpan = max(vec2(0.01), vec2(1.0) - inset.xy - inset.zw);
    float croppedAspect = texAspect * (insetSpan.x / insetSpan.y);

    vec2 ratio = vec2(
      min(planeAspect / croppedAspect, 1.0),
      min(croppedAspect / planeAspect, 1.0)
    );

    vec2 cUv = (uv - focal) * ratio + focal;
    // Clamp slightly inside inset boundaries to prevent edge repeat artifacts
    vec2 safeUv = clamp(cUv, 0.002, 0.998);
    return insetMin + safeUv * insetSpan;
  }

  /**
   * Computes an irregular, asymmetrical liquid signed distance field.
   * Uses domain-warped FBM lobes so the silhouette organically spreads
   * like ink on wet paper instead of forming a plain circle/oval.
   */
  float organicLiquidField(
    vec2 p,
    float time,
    float seed,
    vec2 centerOffset,
    float morphAmount,
    float lobeStretch
  ) {
    vec2 q = p - centerOffset;

    // Slight asymmetrical tilt and directional stretch
    float ang = seed * 0.41 + sin(time * 0.14 + seed) * 0.08;
    float ca = cos(ang);
    float sa = sin(ang);
    vec2 r = mat2(ca, -sa, sa, ca) * q;
    r.x *= mix(1.0, 1.18, lobeStretch);
    r.y *= mix(1.0, 0.86, lobeStretch);

    // Domain warp gives fluid coves and extending organic tongues
    vec3 np = vec3(r * 1.45 + vec2(seed * 3.1, -seed * 1.9), time * 0.11);
    vec2 warp = vec2(
      fbm3(np + vec3(1.7, 9.2, 0.0)),
      fbm3(np + vec3(8.3, 2.8, 0.4))
    );

    float detail = fbm3(vec3((r + warp * 0.42 * morphAmount) * 2.15, time * 0.16 + seed));
    float ridge = snoise(vec3((r - warp * 0.25) * 3.6 + vec2(seed * 1.3), time * 0.19));

    // Directional angular asymmetry (3-lobe + 5-lobe harmonic bias, organic not symmetric)
    float theta = atan(r.y, r.x);
    float lobes =
      0.11 * sin(theta * 3.0 + seed * 1.7 + time * 0.12) +
      0.065 * cos(theta * 5.0 - seed * 2.3 - time * 0.09) +
      0.04 * sin(theta * 2.0 + seed * 0.5);

    float dist = length(r);
    return dist - (detail * 0.34 + ridge * 0.09 + lobes) * morphAmount;
  }
`;

export const HERO_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const HERO_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform sampler2D uTrail;
  uniform float uTime;
  uniform float uIntroProgress;   // 0 -> 1 on page load
  uniform float uExpandProgress;  // 0 -> 1 on scroll (expands liquid to full bleed)
  uniform float uFadeOut;         // 0 -> 1 as dark archive rises in
  uniform float uPlaneAspect;
  uniform float uTexAspect;
  uniform vec2 uFocal;
  uniform vec4 uInset;
  uniform vec2 uMouse;            // 0..1 smoothed cursor
  uniform vec2 uMouseVel;         // smoothed velocity
  uniform float uMouseActive;     // 0..1
  uniform float uReducedMotion;
  uniform float uSeed;
  uniform vec3 uBgColor;          // alabaster paper color

  varying vec2 vUv;

  ${LIQUID_COMMON_GLSL}

  void main() {
    vec2 uv = vUv;
    vec2 screenP = (uv - 0.5) * vec2(uPlaneAspect, 1.0);

    float motionScale = 1.0 - uReducedMotion;

    // Sample cursor liquid trail texture (R = density, G = vx, B = vy)
    vec3 trailSample = texture2D(uTrail, uv).rgb;
    float trail = trailSample.r * motionScale;
    vec2 trailVel = (trailSample.gb - 0.5) * 2.0 * motionScale;

    // Soft proximity field around current cursor position
    vec2 mouseP = (uMouse - 0.5) * vec2(uPlaneAspect, 1.0);
    float mouseDist = length(screenP - mouseP);
    float cursorInfluence = exp(-mouseDist * mouseDist * 10.5) * uMouseActive * motionScale;
    float rippleWave = sin(mouseDist * 26.0 - uTime * 3.8) * exp(-mouseDist * 5.2) * uMouseActive * motionScale;

    // Subtle organic center drift influenced very gently by cursor
    vec2 centerOffset = (uMouse - 0.5) * 0.055 * uMouseActive * motionScale * (1.0 - uExpandProgress * 0.8);

    // Base organic radius grows from pure alabaster (-0.36) -> curated silhouette -> 100% full bleed
    float minDim = min(uPlaneAspect, 1.0);
    float halfDiag = length(vec2(uPlaneAspect, 1.0)) * 0.5;

    float introEase = smoothstep(0.0, 1.0, uIntroProgress);
    float expandEase = pow(clamp(uExpandProgress, 0.0, 1.0), 1.32);

    // Curated resting silhouette leaves generous gallery alabaster space around it
    float restingRadius = mix(0.22, 0.30, clamp((uPlaneAspect - 0.6) / 1.1, 0.0, 1.0)) * max(minDim, 0.85);
    float targetRadius = mix(-0.36, restingRadius, introEase);
    targetRadius = mix(targetRadius, halfDiag * 1.78 + 0.25, expandEase);

    // Morph amplitude stays expressive during reveal & resting, relaxes gently at full bleed
    float morphAmt = mix(1.08, 0.65, expandEase) * mix(0.35, 1.0, motionScale);

    // Evaluate primary organic liquid pool
    float field = organicLiquidField(
      screenP * 0.96,
      uTime * motionScale + uExpandProgress * 1.4,
      uSeed,
      centerOffset,
      morphAmt,
      0.58
    );

    // Secondary asymmetrical cohesion lobe so silhouette feels unmistakably sculptural
    vec2 lobe2Offset = centerOffset + vec2(
      0.17 * (1.0 - expandEase * 0.85),
      -0.11 * (1.0 - expandEase * 0.85)
    );
    float field2 = organicLiquidField(
      screenP * 1.12,
      uTime * 0.82 * motionScale + 2.3,
      uSeed + 9.4,
      lobe2Offset,
      morphAmt * 0.92,
      0.42
    );

    // Smooth-min blend for fluid surface tension between lobes
    float k = 0.25;
    float h = clamp(0.5 + 0.5 * (field2 - field) / k, 0.0, 1.0);
    float mainPool = mix(field2, field, h) - k * h * (1.0 - h);

    // Two detached floating satellite droplets (inspired by Podium's organic splash cutout)
    // They drift smoothly outward off the viewport edges as the portal expands on scroll
    float dropFly = expandEase * 1.15;
    vec2 drift1 = vec2(
      sin(uTime * 0.35 + uSeed) * 0.012,
      cos(uTime * 0.28 + uSeed) * 0.01
    ) * motionScale;
    vec2 drift2 = vec2(
      cos(uTime * 0.31 + uSeed * 1.4) * 0.01,
      sin(uTime * 0.39 + uSeed) * 0.012
    ) * motionScale;

    vec2 d1Pos = centerOffset + vec2(0.32, 0.21) + vec2(0.42, 0.34) * dropFly + drift1;
    vec2 d2Pos = centerOffset + vec2(0.38, -0.09) + vec2(0.52, -0.14) * dropFly + drift2;
    vec2 d3Pos = centerOffset + vec2(-0.34, -0.22) + vec2(-0.46, -0.28) * dropFly - drift1;

    float d1Radius = mix(-0.08, 0.056, smoothstep(0.28, 0.92, introEase)) * (1.0 + expandEase * 0.55);
    float d2Radius = mix(-0.08, 0.036, smoothstep(0.38, 0.96, introEase)) * (1.0 + expandEase * 0.45);
    float d3Radius = mix(-0.08, 0.044, smoothstep(0.34, 0.94, introEase)) * (1.0 + expandEase * 0.5);

    float d1Noise = snoise(vec3((screenP - d1Pos) * 8.0 + uSeed, uTime * 0.25 * motionScale)) * 0.014 * motionScale;
    float d2Noise = snoise(vec3((screenP - d2Pos) * 9.0 + uSeed * 2.0, uTime * 0.28 * motionScale)) * 0.011 * motionScale;
    float d3Noise = snoise(vec3((screenP - d3Pos) * 7.5 + uSeed * 1.5, uTime * 0.22 * motionScale)) * 0.012 * motionScale;

    float drop1Dist = length(screenP - d1Pos) - d1Noise - d1Radius;
    float drop2Dist = length(screenP - d2Pos) - d2Noise - d2Radius;
    float drop3Dist = length(screenP - d3Pos) - d3Noise - d3Radius;

    // Combine portal distance relative to targetRadius, then union droplets with slight liquid pinch
    float mainSdf = mainPool - targetRadius;
    float dMin = min(drop1Dist, min(drop2Dist, drop3Dist));

    // Very soft smooth union so droplets detach naturally once slightly separated
    float dk = 0.028 * (1.0 - expandEase * 0.75);
    float dh = clamp(0.5 + 0.5 * (dMin - mainSdf) / max(0.0001, dk), 0.0, 1.0);
    float portalSdf = mix(dMin, mainSdf, dh) - dk * dh * (1.0 - dh);

    // Deform liquid boundary softly under cursor + trailing wake
    float boundaryDeform =
      cursorInfluence * (0.044 + length(uMouseVel) * 0.28) +
      trail * 0.036 +
      rippleWave * 0.009;
    portalSdf -= boundaryDeform;

    // Crisp yet subtly feathered portal aperture edge (tighter at rest, streaked slightly while expanding)
    float edgeSoftness = mix(0.007, 0.022, expandEase * 0.72 + (1.0 - introEase) * 0.28);
    float mask = 1.0 - smoothstep(-edgeSoftness, edgeSoftness, portalSdf);

    // Soft feathered dark-charcoal inner-shadow rim (signature Podium portal depth!)
    float innerShadow = smoothstep(-0.075 - expandEase * 0.05, 0.002, portalSdf) * mask;
    float outerHalo = (1.0 - smoothstep(0.0, 0.045 + expandEase * 0.04, portalSdf)) * (1.0 - mask);

    // Edge band for subtle liquid refraction & whisper-soft chromatic rim
    float edgeBand = exp(-pow(portalSdf / 0.052, 2.0));
    float innerEdge = mask * edgeBand;

    // Organic image zoom (settles smoothly on load, rushes slightly on portal push-through)
    float scale = mix(1.24, 1.03, introEase);
    scale = mix(scale, 1.18, expandEase);

    vec2 centeredUv = (uv - 0.5) / scale + 0.5;

    // Time-based & noise-based liquid UV displacement
    float flowX = snoise(vec3(uv * 3.1 + uSeed, uTime * 0.14 * motionScale));
    float flowY = snoise(vec3(uv * 3.1 + uSeed + 12.7, uTime * 0.14 * motionScale));
    vec2 ambientWarp = vec2(flowX, flowY) * (0.004 + 0.012 * (1.0 - introEase) + 0.008 * innerEdge) * motionScale;

    // Cursor push + trailing ripple UV displacement
    vec2 cursorDir = normalize(screenP - mouseP + vec2(0.0001));
    vec2 cursorWarp =
      cursorDir * rippleWave * 0.014 +
      trailVel * trail * 0.022 +
      uMouseVel * cursorInfluence * 0.075 * motionScale;

    // Subtle radial zoom-streak warp near rim during scroll portal push-through
    vec2 radialDir = normalize(screenP - centerOffset + vec2(0.0001));
    vec2 portalStreak = radialDir * innerEdge * expandEase * 0.032 * motionScale;

    vec2 scrollDrift = vec2(0.0, -uExpandProgress * 0.03);
    vec2 baseUv = coverUv(centeredUv + ambientWarp + cursorWarp + portalStreak + scrollDrift, uPlaneAspect, uTexAspect, uFocal, uInset);

    // Restrained chromatic micro-dispersion strictly on active liquid edge / rapid wake
    float caAmount = (innerEdge * (0.005 + expandEase * 0.006) + trail * 0.003 + length(uMouseVel) * cursorInfluence * 0.008) * motionScale;
    vec2 caDir = radialDir * caAmount;

    float r = texture2D(uTexture, clamp(baseUv + caDir, 0.002, 0.998)).r;
    float g = texture2D(uTexture, baseUv).g;
    float b = texture2D(uTexture, clamp(baseUv - caDir, 0.002, 0.998)).b;
    vec3 imgColor = vec3(r, g, b);

    // Sculptural dark-charcoal inner rim depth shading inside the organic cutout & droplets
    float rimDepth = innerShadow * mix(0.56, 0.72, expandEase * 0.5 + trail * 0.3);
    imgColor = mix(imgColor, vec3(0.04, 0.04, 0.05), rimDepth * 0.62);

    // Subtle filmic dark vignette only as hero expands toward pitch-black archive
    float darkReveal = smoothstep(0.45, 1.0, uExpandProgress);
    float radial = length((uv - 0.5) * vec2(1.15, 1.0));
    float vig = 1.0 - smoothstep(0.32, 0.98, radial) * 0.32 * darkReveal;
    imgColor *= vig;

    // Subtle outer feathered drop-lip on white foreground plane (gives physical cutout depth)
    vec3 paperWithLip = mix(uBgColor, vec3(0.84, 0.84, 0.84), outerHalo * 0.24 * (1.0 - expandEase * 0.65));

    // Composite aperture image over pure gallery foreground plane
    vec3 finalColor = mix(paperWithLip, imgColor, mask);

    // Fade to pure dark archive floor at very end of hero pin
    float alpha = 1.0 - smoothstep(0.0, 1.0, uFadeOut);

    gl_FragColor = vec4(finalColor, alpha);
  }
`;

export const MEMORY_VERTEX_SHADER = /* glsl */ `
  uniform float uVelocity;
  uniform float uReducedMotion;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Whisper-subtle scroll-velocity bend on mesh vertices
    float v = clamp(uVelocity, -1.5, 1.5) * (1.0 - uReducedMotion);
    pos.y += sin(uv.x * 3.14159265) * v * 0.012;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

export const MEMORY_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform sampler2D uNextTexture;
  uniform float uHasNext;
  uniform float uTime;
  uniform float uReveal;          // 0 -> 1 organic reveal into frame
  uniform float uTransition;      // 0 -> 1 cross-morph to next image
  uniform float uPlaneAspect;
  uniform float uTexAspect;
  uniform float uNextTexAspect;
  uniform vec2 uFocal;
  uniform vec2 uNextFocal;
  uniform vec4 uInset;
  uniform vec4 uNextInset;
  uniform vec2 uMouse;            // local 0..1 inside plane
  uniform vec2 uMouseVel;
  uniform float uHover;           // 0..1 hover proximity
  uniform float uVelocity;        // scroll velocity
  uniform float uSeed;
  uniform float uReducedMotion;
  uniform float uZoom;            // subtle scroll-linked scale (1.0 = neutral)
  uniform float uParallaxY;       // -0.06 .. +0.06 internal parallax shift
  uniform float uOpacity;

  varying vec2 vUv;

  ${LIQUID_COMMON_GLSL}

  void main() {
    if (uOpacity <= 0.002 || uReveal <= 0.002) {
      discard;
    }

    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(uPlaneAspect, 1.0);
    float motion = 1.0 - uReducedMotion;

    // Organic reveal silhouette expands smoothly inside the frame bounds
    float maxR = length(vec2(uPlaneAspect, 1.0)) * 0.9 + 0.14;
    float revealEase = smoothstep(0.0, 1.0, uReveal);
    float revealRadius = mix(-0.28, maxR, revealEase);

    float revField = organicLiquidField(
      p,
      uTime * 0.6 * motion,
      uSeed,
      vec2(0.0),
      mix(0.85, 0.35, revealEase) * motion,
      0.32
    );

    float edgeFeather = mix(0.03, 0.015, revealEase);
    float revealMask = 1.0 - smoothstep(revealRadius - edgeFeather, revealRadius + edgeFeather, revField);

    // Subtle edge turbulence while revealing
    float revEdge = exp(-pow((revField - revealRadius) / 0.065, 2.0)) * revealMask;

    // Cursor hover soft ripple distortion
    vec2 mp = (uMouse - 0.5) * vec2(uPlaneAspect, 1.0);
    float md = length(p - mp);
    float hField = exp(-md * md * 7.5) * uHover * motion;
    float hRipple = sin(md * 22.0 - uTime * 3.4) * exp(-md * 4.5) * uHover * motion;

    // Scroll velocity + reveal + hover displacement
    float scale = uZoom * mix(1.13, 1.0, revealEase) * (1.0 + hField * 0.015);
    vec2 scaledUv = (uv - 0.5) / scale + 0.5;
    scaledUv.y += uParallaxY * motion;

    vec2 dir = normalize(p - mp + vec2(0.0001));
    float noiseX = snoise(vec3(uv * 2.8 + uSeed, uTime * 0.14 * motion));
    float noiseY = snoise(vec3(uv * 2.8 + uSeed + 7.4, uTime * 0.14 * motion));

    vec2 disp =
      vec2(noiseX, noiseY) * (0.002 + revEdge * 0.018 + abs(uVelocity) * 0.0022) * motion +
      dir * hRipple * 0.009 +
      uMouseVel * hField * 0.045 * motion;

    vec2 uv1 = coverUv(scaledUv + disp, uPlaneAspect, uTexAspect, uFocal, uInset);

    // Subtle chromatic fringe strictly on moving reveal edge or strong hover impulse
    float ca = (revEdge * 0.0055 + hField * length(uMouseVel) * 0.008) * motion;
    vec2 caVec = normalize(p + vec2(0.0001)) * ca;

    vec3 col1 = vec3(
      texture2D(uTexture, clamp(uv1 + caVec, 0.002, 0.998)).r,
      texture2D(uTexture, uv1).g,
      texture2D(uTexture, clamp(uv1 - caVec, 0.002, 0.998)).b
    );

    vec3 color = col1;

    // Optional organic liquid cross-transition to next photograph
    if (uHasNext > 0.5 && uTransition > 0.001) {
      float tEase = smoothstep(0.0, 1.0, uTransition);
      float tRadius = mix(-0.24, maxR * 1.25, tEase);
      float tField = organicLiquidField(
        p,
        uTime * 0.75 * motion + uTransition * 2.2,
        uSeed + 17.3,
        vec2(-0.08 * (1.0 - tEase), 0.06 * (1.0 - tEase)),
        0.78 * motion,
        0.48
      );
      float tMask = 1.0 - smoothstep(tRadius - 0.025, tRadius + 0.025, tField);
      float tEdge = exp(-pow((tField - tRadius) / 0.06, 2.0));

      vec2 uv2Disp = disp + vec2(noiseY, -noiseX) * tEdge * 0.024 * motion;
      vec2 uv2Scaled = (uv - 0.5) / mix(1.12, 1.0, tEase) + 0.5;
      uv2Scaled.y += uParallaxY * 0.7 * motion;
      vec2 uv2 = coverUv(uv2Scaled + uv2Disp, uPlaneAspect, uNextTexAspect, uNextFocal, uNextInset);

      float tCa = tEdge * 0.006 * motion;
      vec3 col2 = vec3(
        texture2D(uNextTexture, clamp(uv2 + caVec + vec2(tCa, 0.0), 0.002, 0.998)).r,
        texture2D(uNextTexture, uv2).g,
        texture2D(uNextTexture, clamp(uv2 - caVec - vec2(tCa, 0.0), 0.002, 0.998)).b
      );

      // Gentle liquid displacement on outgoing frame along transition front
      vec2 uv1Shift = coverUv(scaledUv + disp - vec2(noiseX, noiseY) * tEdge * 0.018 * motion, uPlaneAspect, uTexAspect, uFocal, uInset);
      vec3 col1Shifted = texture2D(uTexture, uv1Shift).rgb;

      color = mix(col1Shifted, col2, tMask);
    }

    float finalAlpha = revealMask * uOpacity;
    if (finalAlpha <= 0.002) discard;

    gl_FragColor = vec4(color, finalAlpha);
  }
`;
