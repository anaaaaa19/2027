/**
 * Two-Pass Podium-Inspired Liquid Portal Shaders
 *
 * PASS 1 — MOSAIC_TILE_FRAGMENT_SHADER:
 *   Draws each of the 15 user-supplied photographs inside a living drifting
 *   editorial mosaic with exact aspect-ratio preservation, optional pillarbar
 *   inset crop (memory-12.jpg), subtle internal motion, and soft dark vignette
 *   as planes separate into the 3D chamber.
 *
 * PASS 2 — PORTAL_MASK_FRAGMENT_SHADER:
 *   Composites the live mosaic RenderTarget through an irregular, asymmetrical
 *   organic liquid splash aperture + 3 detached floating satellite droplets
 *   cut out of a pure #FFFFFF foreground plane:
 *   - Domain-warped 3D Simplex FBM noise for fluid, morphing boundaries
 *   - Soft feathered dark-charcoal inner-shadow rim & faint outer lip depth
 *   - Mouse-responsive boundary deformation, distortion field & trailing wake
 *   - Subtle radial zoom-streak & restrained chromatic rim dispersion on scroll
 *   - Continuous portal push-through revealing the pure #000000 3D chamber
 */

export const SHARED_NOISE_GLSL = /* glsl */ `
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
      p = p * 2.04 + shift;
      a *= 0.5;
    }
    return v;
  }

  float organicSplashField(
    vec2 p,
    float time,
    float seed,
    vec2 centerOffset,
    float morphAmt,
    float stretch
  ) {
    vec2 q = p - centerOffset;

    float ang = seed * 0.37 + sin(time * 0.14 + seed) * 0.07;
    float ca = cos(ang);
    float sa = sin(ang);
    vec2 r = mat2(ca, -sa, sa, ca) * q;
    r.x *= mix(1.0, 0.84, stretch); // slightly wider sculptural silhouette
    r.y *= mix(1.0, 1.06, stretch);

    vec3 np = vec3(r * 1.48 + vec2(seed * 2.9, -seed * 1.7), time * 0.13);
    vec2 warp = vec2(
      fbm3(np + vec3(1.7, 9.2, 0.0)),
      fbm3(np + vec3(8.3, 2.8, 0.45))
    );

    float detail = fbm3(vec3((r + warp * 0.46 * morphAmt) * 2.05, time * 0.18 + seed));
    float ridge = snoise(vec3((r - warp * 0.24) * 3.4 + vec2(seed * 1.2), time * 0.22));

    float theta = atan(r.y, r.x);
    float lobes =
      0.13 * sin(theta * 3.0 + seed * 1.4 + time * 0.11) +
      0.08 * cos(theta * 5.0 - seed * 2.1 - time * 0.08) +
      0.055 * sin(theta * 2.0 - 0.8 + seed * 0.4);

    return length(r) - (detail * 0.33 + ridge * 0.09 + lobes) * morphAmt;
  }
`;

export const TILE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uChamberProgress;
  uniform float uSeed;
  uniform float uReducedMotion;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Gentle living wave displacement on floating planes inside the 3D chamber
    float motion = 1.0 - uReducedMotion;
    float wave = sin(uv.x * 3.14159 + uTime * 0.7 + uSeed) *
                 cos(uv.y * 3.14159 + uTime * 0.5 + uSeed * 0.7);
    pos.z += wave * (0.015 + uChamberProgress * 0.08) * motion;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

export const TILE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform float uPlaneAspect;
  uniform float uTexAspect;
  uniform vec2 uFocal;
  uniform vec4 uInset;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSeed;
  uniform float uReducedMotion;
  uniform float uDepthDim;      // 0 = full bright, 1 = slightly softened for far Z depth

  varying vec2 vUv;

  vec2 coverUv(vec2 uv, float planeAspect, float texAspect, vec2 focal, vec4 inset) {
    vec2 insetMin = inset.xy;
    vec2 insetSpan = max(vec2(0.01), vec2(1.0) - inset.xy - inset.zw);
    float croppedAspect = texAspect * (insetSpan.x / insetSpan.y);

    vec2 ratio = vec2(
      min(planeAspect / croppedAspect, 1.0),
      min(croppedAspect / planeAspect, 1.0)
    );

    vec2 cUv = (uv - focal) * ratio + focal;
    vec2 safeUv = clamp(cUv, 0.002, 0.998);
    return insetMin + safeUv * insetSpan;
  }

  void main() {
    float motion = 1.0 - uReducedMotion;
    // Whisper-subtle living pan inside each photograph so frames breathe
    vec2 drift = vec2(
      sin(uTime * 0.18 + uSeed) * 0.012,
      cos(uTime * 0.15 + uSeed * 1.3) * 0.012
    ) * motion;

    vec2 uv = coverUv((vUv - 0.5) / 1.05 + 0.5 + drift, uPlaneAspect, uTexAspect, uFocal, uInset);
    vec3 color = texture2D(uTexture, uv).rgb;

    // Gentle atmospheric depth darkening for distant floating plates in the 3D chamber
    color *= mix(1.0, 0.52, clamp(uDepthDim, 0.0, 1.0));

    // Hair-thin anti-aliased edge soften to avoid shimmering on tilted 3D planes
    float ex = smoothstep(0.0, 0.012, vUv.x) * smoothstep(1.0, 0.988, vUv.x);
    float ey = smoothstep(0.0, 0.012, vUv.y) * smoothstep(1.0, 0.988, vUv.y);
    float edgeAlpha = ex * ey;

    gl_FragColor = vec4(color, uOpacity * edgeAlpha);
  }
`;

export const PORTAL_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const PORTAL_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uMosaic;
  uniform sampler2D uTrail;
  uniform float uTime;
  uniform float uIntroProgress;   // 0 -> 1 blooming splash reveal on load
  uniform float uExpandProgress;  // 0 -> 1 scroll-linked portal push-through
  uniform float uResolutionFade;  // 0 -> 1 gentle closing fade to pure #000000
  uniform float uAspect;
  uniform vec2 uMouse;            // smoothed 0..1 (WebGL UV orientation)
  uniform vec2 uMouseVel;
  uniform float uMouseActive;
  uniform float uReducedMotion;
  uniform vec3 uPaperColor;       // #FFFFFF foreground cutout plane

  varying vec2 vUv;

  ${SHARED_NOISE_GLSL}

  void main() {
    vec2 uv = vUv;
    vec2 screenP = (uv - 0.5) * vec2(uAspect, 1.0);
    float motion = 1.0 - uReducedMotion;

    // Sample cursor liquid wake (R = trail density, G/B = velocity)
    vec3 trailSample = texture2D(uTrail, uv).rgb;
    float trail = trailSample.r * motion;
    vec2 trailVel = (trailSample.gb - 0.5) * 2.0 * motion;

    // Cursor proximity field & trailing ripple
    vec2 mouseP = (uMouse - 0.5) * vec2(uAspect, 1.0);
    float md = length(screenP - mouseP);
    float cursorField = exp(-md * md * 9.5) * uMouseActive * motion;
    float ripple = sin(md * 25.0 - uTime * 3.8) * exp(-md * 5.0) * uMouseActive * motion;

    float minDim = min(uAspect, 1.0);
    float halfDiag = length(vec2(uAspect, 1.0)) * 0.5;

    float introEase = smoothstep(0.0, 1.0, uIntroProgress);
    float expandEase = pow(clamp(uExpandProgress, 0.0, 1.0), 1.32);

    // Subtle organic center sway responding calmly to cursor
    vec2 centerOffset = (uMouse - 0.5) * 0.048 * uMouseActive * motion * (1.0 - uExpandProgress * 0.9);

    // Start strictly negative so pure #FFFFFF opens cleanly before blooming
    float restingRadius = mix(0.24, 0.36, clamp((uAspect - 0.65) / 1.05, 0.0, 1.0)) * max(minDim, 0.86);
    float targetRadius = mix(-0.42, restingRadius, introEase);
    targetRadius = mix(targetRadius, halfDiag * 1.92 + 0.32, expandEase);

    float morphAmt = mix(1.05, 0.72, expandEase) * mix(0.32, 1.0, motion);

    // Primary organic ink-splash pool + asymmetrical secondary lobe
    float p1 = organicSplashField(
      screenP * 0.94,
      uTime * motion + uExpandProgress * 1.4,
      2.3,
      centerOffset,
      morphAmt,
      0.75
    );
    vec2 lobe2Offset = centerOffset + vec2(0.18, -0.09) * (1.0 - expandEase * 0.85);
    float p2 = organicSplashField(
      screenP * 1.15,
      uTime * 0.84 * motion + 4.1,
      11.7,
      lobe2Offset,
      morphAmt * 0.95,
      0.45
    );
    // Elongated upper-left organic shoulder matching Podium's sculptural silhouette
    vec2 lobe3Offset = centerOffset + vec2(-0.19, 0.14) * (1.0 - expandEase * 0.85);
    float p3 = organicSplashField(
      screenP * 1.24,
      uTime * 0.78 * motion + 6.9,
      17.4,
      lobe3Offset,
      morphAmt * 0.85,
      0.35
    );

    float k = 0.24;
    float h12 = clamp(0.5 + 0.5 * (p2 - p1) / k, 0.0, 1.0);
    float mainPool = mix(p2, p1, h12) - k * h12 * (1.0 - h12);
    float h13 = clamp(0.5 + 0.5 * (p3 - mainPool) / 0.21, 0.0, 1.0);
    mainPool = mix(p3, mainPool, h13) - 0.21 * h13 * (1.0 - h13);

    // Detached floating satellite droplets (Podium's signature detail!)
    float fly = expandEase * 1.25;
    vec2 swayA = vec2(sin(uTime * 0.34) * 0.012, cos(uTime * 0.28) * 0.01) * motion;
    vec2 swayB = vec2(cos(uTime * 0.31) * 0.011, sin(uTime * 0.37) * 0.012) * motion;

    vec2 d1Pos = centerOffset + vec2(0.36, 0.21) + vec2(0.5, 0.36) * fly + swayA;
    vec2 d2Pos = centerOffset + vec2(0.41, -0.06) + vec2(0.58, -0.1) * fly + swayB;
    vec2 d3Pos = centerOffset + vec2(-0.37, -0.21) + vec2(-0.52, -0.3) * fly - swayA;

    float d1R = mix(-0.08, 0.062, smoothstep(0.24, 0.9, introEase)) * (1.0 + expandEase * 0.6);
    float d2R = mix(-0.08, 0.038, smoothstep(0.34, 0.95, introEase)) * (1.0 + expandEase * 0.5);
    float d3R = mix(-0.08, 0.046, smoothstep(0.3, 0.92, introEase)) * (1.0 + expandEase * 0.55);

    float d1N = snoise(vec3((screenP - d1Pos) * 7.5, uTime * 0.24 * motion)) * 0.015 * motion;
    float d2N = snoise(vec3((screenP - d2Pos) * 8.5 + 3.0, uTime * 0.28 * motion)) * 0.012 * motion;
    float d3N = snoise(vec3((screenP - d3Pos) * 7.0 + 7.0, uTime * 0.22 * motion)) * 0.013 * motion;

    float d1 = length(screenP - d1Pos) - d1N - d1R;
    float d2 = length(screenP - d2Pos) - d2N - d2R;
    float d3 = length(screenP - d3Pos) - d3N - d3R;

    float mainSdf = mainPool - targetRadius;
    float dMin = min(d1, min(d2, d3));

    // Soft meniscus union while droplets are near the parent pool
    float dk = 0.026 * (1.0 - expandEase * 0.8);
    float dh = clamp(0.5 + 0.5 * (dMin - mainSdf) / max(0.0001, dk), 0.0, 1.0);
    float portalSdf = mix(dMin, mainSdf, dh) - dk * dh * (1.0 - dh);

    // Subtle organic mouse-responsive boundary deformation
    portalSdf -= cursorField * (0.042 + length(uMouseVel) * 0.26) + trail * 0.034 + ripple * 0.008;

    // Anti-aliased cutout mask (1 = inside aperture showing photos, 0 = white foreground plane)
    float edgeSoft = mix(0.007, 0.026, expandEase * 0.72 + (1.0 - introEase) * 0.28);
    float mask = 1.0 - smoothstep(-edgeSoft, edgeSoft, portalSdf);

    // Soft feathered dark-charcoal inner-shadow rim (gives genuine 3D chamber depth!)
    float innerShadow = smoothstep(-0.088 - expandEase * 0.055, 0.003, portalSdf) * mask;
    float outerLip = (1.0 - smoothstep(0.0, 0.042 + expandEase * 0.04, portalSdf)) * (1.0 - mask);
    float rimBand = exp(-pow(portalSdf / 0.056, 2.0)) * mask;

    // Liquid UV displacement & cursor ripple applied directly to the living mosaic inside
    vec2 flowVec = vec2(
      snoise(vec3(uv * 3.0 + 1.1, uTime * 0.16 * motion)),
      snoise(vec3(uv * 3.0 + 9.4, uTime * 0.16 * motion))
    );
    vec2 radialDir = normalize(screenP - centerOffset + vec2(0.0001));
    vec2 cursorDir = normalize(screenP - mouseP + vec2(0.0001));

    vec2 uvDisp =
      flowVec * (0.0025 + rimBand * 0.011 + (1.0 - introEase) * 0.01) * motion +
      cursorDir * ripple * 0.011 +
      trailVel * trail * 0.019 +
      uMouseVel * cursorField * 0.055 * motion +
      radialDir * rimBand * expandEase * 0.036 * motion; // subtle radial zoom streak on push-through

    // Subtle zoom compression inside aperture that settles as portal opens
    float apertureZoom = mix(1.09, 1.0, expandEase) * mix(1.08, 1.0, introEase);
    vec2 sampleUv = (uv - 0.5) / apertureZoom + 0.5 + uvDisp;
    sampleUv = clamp(sampleUv, 0.001, 0.999);

    // Whisper-soft chromatic dispersion ONLY along active rim & rapid cursor wake
    float ca = (rimBand * (0.0045 + expandEase * 0.006) + trail * 0.0028 + length(uMouseVel) * cursorField * 0.007) * motion;
    vec2 caVec = radialDir * ca;

    float r = texture2D(uMosaic, clamp(sampleUv + caVec, 0.001, 0.999)).r;
    float g = texture2D(uMosaic, sampleUv).g;
    float b = texture2D(uMosaic, clamp(sampleUv - caVec, 0.001, 0.999)).b;
    vec3 mosaicCol = vec3(r, g, b);

    // Subtle dark-charcoal inner rim depth shading (signature Podium aperture look)
    float shadowAmt = innerShadow * mix(0.62, 0.78, expandEase * 0.4 + trail * 0.25) * (1.0 - expandEase * 0.35);
    mosaicCol = mix(mosaicCol, vec3(0.02, 0.02, 0.025), shadowAmt * 0.74);

    // Slight drop-lip on white foreground plane outside the cutout
    vec3 fgPaper = mix(uPaperColor, vec3(0.84, 0.84, 0.84), outerLip * 0.26 * (1.0 - expandEase * 0.75));

    // Composite aperture over white foreground plane
    vec3 finalCol = mix(fgPaper, mosaicCol, mask);

    // At the very end of the scroll journey, let the 3D chamber settle gently to pure #000000
    finalCol = mix(finalCol, vec3(0.0), smoothstep(0.0, 1.0, uResolutionFade));

    gl_FragColor = vec4(finalCol, 1.0);
  }
`;
