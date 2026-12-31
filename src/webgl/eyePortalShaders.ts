/**
 * Custom GLSL Shaders for THE EYE PORTAL (Recursive Psychedelic Eye Dive + Living Calendar Backdrop)
 *
 * Foundation: User's exact uploaded surreal eye artwork (`public/assets/eye-portal/eye-portal-2k.webp`,
 * cropped seamlessly to 1299x2097, aspect 0.6195).
 * Verified innermost recursive pupil center: UV (0.494, 0.432).
 *
 * Phases driven by uniforms:
 *   - uReveal (0 -> 1): organic psychedelic emergence out of the Cassette Vault.
 *   - uDive (0 -> 1):   medium-speed cinematic plunge straight into the pupil using a
 *                       recursive multi-octave Droste eye crossfade so the eye keeps
 *                       revealing deeper eyes with concentric blue/pink/yellow ripples,
 *                       until the pupil naturally swallows the viewport into the portal.
 *   - uCalendarMode (0 -> 1): settles smoothly into the living animated eye backdrop
 *                       behind the selected year's editorial calendar & diary writer.
 *   - uDiaryFocus (0 -> 1): subtle extra depth dim & calm when reading/writing an entry.
 */

export const EYE_PORTAL_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const EYE_PORTAL_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform float uTime;
  uniform float uAspect;
  uniform float uTexAspect;        // 1299 / 2097 = 0.6195
  uniform float uReveal;           // 0 -> 1 emergence from the Vault
  uniform float uDive;             // 0 -> 1 medium-speed portal journey through pupil
  uniform float uCalendarMode;     // 0 -> 1 living calendar backdrop after passing pupil
  uniform float uDiaryFocus;       // 0 -> 1 gentle extra contrast dim inside diary writer
  uniform float uPulse;            // momentary glow pulse on month/date selection
  uniform float uReducedMotion;
  uniform vec2 uMouse;             // subtle pointer gaze Parallax (0..1)

  varying vec2 vUv;

  const vec2 PUPIL_UV = vec2(0.494, 0.432);
  const float TAU = 6.28318530718;

  // Compact simplex noise for liquid psychedelic distortion
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

  float snoise(vec2 v) {
    const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
    vec2 i  = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod289(i);
    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
    m = m * m;
    m = m * m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
    vec3 g;
    g.x  = a0.x  * x0.x  + h.x  * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 3; i++) {
      v += a * snoise(p);
      p = rot * p * 2.03 + vec2(3.1, 7.4);
      a *= 0.5;
    }
    return v;
  }

  // Maps viewport UV to aspect-correct texture coordinates centered on PUPIL_UV
  vec2 screenToTex(vec2 uv, float fitScale) {
    vec2 p = uv - 0.5;
    if (uAspect > uTexAspect) {
      // Wide desktop: scale width up slightly so the whole eye sits gloriously centered
      p.x *= uAspect / uTexAspect;
      p *= fitScale;
    } else {
      p.y *= uTexAspect / uAspect;
      p *= fitScale;
    }
    return PUPIL_UV + p;
  }

  // Sample seamlessly with soft mirror/clamp fallback for wide landscape margins
  vec3 sampleEye(vec2 texUv, float caAmt, vec2 caDir) {
    vec2 u = abs(mod(texUv - 1.0, 2.0) - 1.0); // seamless mirror repeat avoids hard edges!
    vec2 ur = abs(mod(texUv + caDir * caAmt - 1.0, 2.0) - 1.0);
    vec2 ub = abs(mod(texUv - caDir * caAmt - 1.0, 2.0) - 1.0);
    float r = texture2D(uTexture, ur).r;
    float g = texture2D(uTexture, u).g;
    float b = texture2D(uTexture, ub).b;
    return vec3(r, g, b);
  }

  void main() {
    float motion = 1.0 - uReducedMotion;
    float t = uTime * motion;

    // Gentle living gaze wander + mouse look
    vec2 mouseVec = (uMouse - 0.5) * vec2(0.032, 0.022) * motion;
    vec2 gaze = vec2(sin(t * 0.43), cos(t * 0.31) * 0.72) * 0.011 * motion;

    // Fit full eye comfortably at uDive == 0 (slightly wider framing on desktop so the entire eye artwork is visible!)
    float baseFit = uAspect > 1.0 ? 0.94 : 1.02;
    // Slight subtle breath in ambient calendar mode
    float breath = 1.0 + sin(t * 0.48) * 0.028 * motion;

    // Screen vector centered on frame
    vec2 centered = vUv - 0.5;
    vec2 metric = centered * vec2(uAspect, 1.0);
    float rScreen = length(metric);
    float ang = atan(metric.y, metric.x);

    // Base texture UV centered on PUPIL_UV
    vec2 texOffset = centered;
    if (uAspect > uTexAspect) {
      texOffset.x *= uAspect / uTexAspect;
    } else {
      texOffset.y *= uTexAspect / uAspect;
    }
    texOffset *= baseFit * breath;

    // Subtle swirling liquid distortion & psychedelic waves around the iris
    float waveMask = smoothstep(0.06, 0.48, rScreen);
    float swirl = (0.045 * sin(t * 0.36) + 0.16 * uDive * (1.0 - uDive) * 4.0) * motion;
    float sa = sin(swirl * smoothstep(0.0, 0.75, rScreen));
    float caR = cos(swirl * smoothstep(0.0, 0.75, rScreen));
    texOffset = mat2(caR, -sa, sa, caR) * texOffset;

    vec2 liquid = vec2(
      fbm(texOffset * 3.1 + vec2(t * 0.16, -t * 0.12)),
      fbm(texOffset * 3.1 + vec2(-t * 0.14, t * 0.19) + 4.2)
    );
    float liqAmp = (0.0085 + 0.019 * sin(uDive * 3.14159265)) * motion;
    vec2 rippleDir = normalize(centered + vec2(1e-5));
    float rippleWave = sin(rScreen * 22.0 - t * 2.8 - uDive * 14.0) * (0.0028 + 0.011 * uDive * (1.0 - uCalendarMode)) * motion;

    vec2 warpedOffset = texOffset + liquid * liqAmp * (0.4 + 0.6 * waveMask) + rippleDir * rippleWave + (mouseVec + gaze) * (1.0 - uDive * 0.65);

    // Soft organic blinking wave (slow natural eyelid closure every ~9s, suppressed during peak portal dive)
    float blinkPhase = fract(t * 0.115 + 0.3);
    float blinkAmt = exp(-pow((blinkPhase - 0.5) / 0.024, 2.0)) * (1.0 - uDive * 0.85) * motion;
    float blinkScaleY = 1.0 + blinkAmt * 0.85;
    warpedOffset.y *= mix(1.0, blinkScaleY, smoothstep(0.26, 0.0, abs(vUv.y - 0.5)));

    // --- RECURSIVE DROSTE EYE PORTAL DIVE ---
    // Continuous log-scale zoom through nested copies of the artwork centered on PUPIL_UV.
    // 1.0 -> 3.6× exponential magnification loop ensures the iris keeps revealing another eye!
    float zoomCycle = 3.2; // scale ratio between outer eye ring and inner recursive eye
    float continuousDepth = uDive * 2.55; // travels smoothly across 2.5+ nested eye layers!
    float depthFrac = fract(continuousDepth);
    float zoomA = pow(zoomCycle, depthFrac);
    float zoomB = pow(zoomCycle, depthFrac - 1.0);

    // At uDive == 0: pure full eye artwork. As uDive advances: seamless Droste plunge!
    float caAmt = (0.0026 + 0.011 * sin(uDive * 3.14159265) + 0.004 * uPulse) * motion;
    vec3 colOuter = sampleEye(PUPIL_UV + warpedOffset / zoomA, caAmt, rippleDir);
    vec3 colInner = sampleEye(PUPIL_UV + warpedOffset / zoomB, caAmt * 1.25, rippleDir);

    // Radial seam blend so the inner recursive eye organically unfolds from the pupil ring
    float ringR = length(warpedOffset);
    float blendPortal = smoothstep(0.11, 0.38, ringR / zoomA);
    // While uDive is near 0, show the pure complete original artwork cleanly
    float portalActive = smoothstep(0.04, 0.28, uDive);
    vec3 eyeCol = mix(
      sampleEye(PUPIL_UV + warpedOffset, caAmt, rippleDir),
      mix(colInner, colOuter, blendPortal),
      portalActive
    );

    // Flowing psychedelic colour refraction rings (cobalt blue, electric pink, violet, solar yellow)
    vec3 pBlue = vec3(0.12, 0.34, 1.0);
    vec3 pPink = vec3(1.0, 0.26, 0.72);
    vec3 pViolet = vec3(0.62, 0.18, 1.0);
    vec3 pYellow = vec3(1.0, 0.86, 0.22);

    float concentric = pow(sin(rScreen * 26.0 - t * 2.6 - uDive * 18.0) * 0.5 + 0.5, 4.0);
    float waveHue = sin(ang * 3.0 + t * 0.7 + rScreen * 5.0) * 0.5 + 0.5;
    vec3 ringTint = mix(mix(pBlue, pPink, waveHue), mix(pViolet, pYellow, sin(t * 0.52 + rScreen * 3.0) * 0.5 + 0.5), 0.35);

    float ringIntensity = (0.06 + 0.22 * sin(uDive * 3.14159265) + 0.08 * uPulse) * smoothstep(0.04, 0.24, rScreen);
    eyeCol += ringTint * concentric * ringIntensity;

    // Gentle glowing pupil tunnel bloom at the climax of the dive (uDive ~ 0.78 -> 1.0)
    float pupilBloom = exp(-pow(rScreen / mix(0.12, 0.95, pow(uDive, 1.6)), 2.0));
    float peakPass = smoothstep(0.42, 0.94, uDive) * (1.0 - smoothstep(0.0, 0.65, uCalendarMode));
    vec3 portalCoreColor = mix(vec3(0.05, 0.08, 0.32), mix(pBlue, pPink, 0.45), 0.42);
    eyeCol = mix(eyeCol, portalCoreColor + pYellow * 0.14 * (1.0 - rScreen), pupilBloom * peakPass * 0.86);

    // Subtle iris highlight breathing in living calendar mode
    vec3 calEye = sampleEye(PUPIL_UV + (texOffset * 1.08 + liquid * 0.014 * motion + mouseVec * 1.1 + gaze), 0.0028 * motion, rippleDir);
    float calRipple = pow(sin(rScreen * 18.0 - t * 1.25) * 0.5 + 0.5, 5.0);
    calEye += ringTint * calRipple * 0.09;
    // Soft deep cobalt/violet atmosphere so calendar typography reads with razor-sharp contrast
    vec3 calTint = mix(vec3(0.04, 0.05, 0.18), calEye, mix(0.68, 0.42, uDiaryFocus));
    calTint += mix(pBlue, pPink, sin(t * 0.32) * 0.5 + 0.5) * (0.055 + 0.07 * uPulse) * (1.0 - smoothstep(0.1, 0.95, rScreen));

    vec3 finalCol = mix(eyeCol, calTint, uCalendarMode);

    // Soft eyelid crease shading during natural blinks
    finalCol *= 1.0 - blinkAmt * smoothstep(0.02, 0.48, abs(vUv.y - 0.5)) * 0.55;

    // Gentle edge vignette framing the eye artwork
    finalCol *= 1.0 - smoothstep(0.42, 1.18, rScreen) * mix(0.28, 0.48, uCalendarMode);

    // Organic psychedelic portal emergence (uReveal) from the Cassette Vault
    float revNoise = fbm(vUv * 4.2 + vec2(0.0, t * 0.2)) * 0.22;
    float revDist = length((vUv - 0.5) * vec2(uAspect * 0.82, 1.0)) + revNoise;
    float revEdge = mix(-0.32, 1.56, smoothstep(0.0, 1.0, uReveal));
    float alpha = 1.0 - smoothstep(revEdge - 0.18, revEdge + 0.18, revDist);
    float revRim = exp(-pow((revDist - revEdge) / 0.085, 2.0)) * (1.0 - smoothstep(0.86, 1.0, uReveal));
    finalCol += mix(pPink, pYellow, 0.35) * revRim * 0.95;

    gl_FragColor = vec4(finalCol, alpha);
  }
`;

export const EYE_PARTICLES_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uDive;
  uniform float uCalendarMode;
  uniform float uReducedMotion;
  attribute float aScale;
  attribute float aPhase;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float motion = 1.0 - uReducedMotion;
    float t = uTime * motion;
    vec3 p = position;

    // Particles rush smoothly toward the viewer during the eye portal dive,
    // then drift gently across the living calendar backdrop.
    float speed = mix(0.045, 0.26, sin(uDive * 3.14159265)) * motion;
    float z = fract(p.z + t * speed + uDive * 1.4) * 2.4 - 1.2;
    float depthScale = 1.0 / max(0.35, 1.6 - z);

    vec2 drift = vec2(
      sin(t * 0.35 + aPhase) * 0.06,
      cos(t * 0.28 + aPhase * 1.3) * 0.05
    ) * motion;

    vec2 xy = (p.xy + drift) * depthScale;
    gl_Position = vec4(xy, 0.0, 1.0);
    gl_PointSize = clamp(aScale * depthScale * (1.0 + uDive * 0.8), 1.5, 16.0);

    vColor = aColor;
    float twinkle = 0.55 + 0.45 * sin(t * 2.1 + aPhase * 3.0);
    float fadeEdge = smoothstep(-1.2, -0.4, z) * (1.0 - smoothstep(0.65, 1.2, z));
    vAlpha = twinkle * fadeEdge * mix(0.88, 0.48, uCalendarMode);
  }
`;

export const EYE_PARTICLES_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    float core = exp(-d * d * 18.0);
    float halo = smoothstep(0.5, 0.0, d) * 0.45;
    float a = (core + halo) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
  }
`;
