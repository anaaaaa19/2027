/**
 * Photorealistic GLSL Shader operating DIRECTLY on the user's actual cleaned
 * STARBOY cassette photograph (`cosmic-cassette-clean-2k.webp`).
 *
 * Preserves 100% of the exact realistic moon, rainbow rings, deep black starfield,
 * purple-blue hand, UCX 90 / SONY cassette, and vintage grainy space photography —
 * while bringing every single element alive:
 *   - Both actual photographic blue toothed cassette reels rotate continuously!
 *   - Subtle realistic moon crater rotation & luminous rim glow!
 *   - Travelling psychedelic rainbow light pulses along the actual rainbow rings!
 *   - Twinkling deep-space stars & floating cosmic shimmer!
 *   - Subtle hand-held floating drift + gentle mouse parallax!
 *   - Dramatic fly-toward-viewer impulse when opening a writing chamber!
 */

export const CASSETTE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const CASSETTE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform float uTime;
  uniform float uReelAngle;        // monotonically integrated reel angle (speeds up smoothly!)
  uniform float uReveal;           // 0 -> 1 smooth scene arrival
  uniform float uFocusDim;         // 0 -> 1 subtle dim when writing modal is open
  uniform float uOpenImpulse;      // 0 -> 1 dramatic fly-toward-viewer zoom on select
  uniform float uChamberShift;     // subtle per-chamber rainbow hue accent (-0.5..0.5)
  uniform float uReducedMotion;
  uniform vec2 uMouse;             // smoothed 0..1 cursor position

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  vec2 rotateAround(vec2 uv, vec2 center, float angle, float texAspect) {
    vec2 d = (uv - center) * vec2(texAspect, 1.0);
    float ca = cos(angle);
    float sa = sin(angle);
    vec2 r = mat2(ca, -sa, sa, ca) * d;
    return center + r / vec2(texAspect, 1.0);
  }

  vec3 hueShift(vec3 col, float angle) {
    const vec3 k = vec3(0.57735);
    float cosA = cos(angle);
    return col * cosA + cross(k, col) * sin(angle) + k * dot(k, col) * (1.0 - cosA);
  }

  void main() {
    float motion = 1.0 - uReducedMotion;
    float t = uTime * motion;
    float texAspect = 736.0 / 1308.0; // exact aspect of supplied reference photo

    // Gentle floating breath + dramatic zoom-toward-viewer on cassette select
    float zoom = 1.0 + uOpenImpulse * 0.34 + sin(t * 0.55) * 0.008 * motion;
    vec2 uv = (vUv - vec2(0.47, 0.49)) / zoom + vec2(0.47, 0.49);

    // Subtle pointer-reactive parallax depth
    vec2 mouseOff = (uMouse - 0.5) * vec2(0.012, 0.008) * motion;
    uv += mouseOff;

    // ------------------------------------------------------------------
    // 1. REAL PHOTOGRAPHIC SPINNING CASSETTE REELS (exact measured pixels!)
    //    Left reel:  UV (0.3628, 0.5023), radius 0.0565 W
    //    Right reel: UV (0.5747, 0.4243), radius 0.0565 W
    // ------------------------------------------------------------------
    vec2 leftReel = vec2(0.3628, 0.5023) + mouseOff;
    vec2 rightReel = vec2(0.5747, 0.4243) + mouseOff;
    float reelR = 0.0565 * texAspect; // aspect-corrected radius in Y units

    float dL = length((uv - leftReel) * vec2(texAspect, 1.0));
    float dR = length((uv - rightReel) * vec2(texAspect, 1.0));

    float leftMask = 1.0 - smoothstep(reelR - 0.004, reelR + 0.003, dL);
    float rightMask = 1.0 - smoothstep(reelR - 0.004, reelR + 0.003, dR);

    // Keep the outer dark edge steady while spinning the inner toothed blue hub!
    vec2 sampleUv = uv;
    if (leftMask > 0.01) {
      vec2 rotL = rotateAround(uv, leftReel, -uReelAngle * motion, texAspect);
      sampleUv = mix(sampleUv, rotL, leftMask);
    }
    if (rightMask > 0.01) {
      vec2 rotR = rotateAround(uv, rightReel, -uReelAngle * 1.08 * motion, texAspect);
      sampleUv = mix(sampleUv, rotR, rightMask);
    }

    // ------------------------------------------------------------------
    // 2. SUBTLE ROTATION & BREATHING ON THE ACTUAL REALISTIC MOON
    //    Moon sphere center ≈ UV (0.492, 0.786), excluding bright rainbow ring pixels
    // ------------------------------------------------------------------
    vec2 moonCenter = vec2(0.492, 0.786) + mouseOff * 0.4;
    float moonR = 0.188;
    float dMoon = length((uv - moonCenter) * vec2(texAspect, 1.0));
    float moonMask = 1.0 - smoothstep(moonR - 0.015, moonR + 0.01, dMoon);

    vec3 baseSample = texture2D(uTexture, clamp(sampleUv, 0.002, 0.998)).rgb;

    // Exclude saturated rainbow ring pixels crossing in front of the moon
    float maxC = max(baseSample.r, max(baseSample.g, baseSample.b));
    float minC = min(baseSample.r, min(baseSample.g, baseSample.b));
    float sat = (maxC - minC) / max(0.001, maxC);
    float notRainbow = 1.0 - smoothstep(0.32, 0.56, sat);
    float safeMoonMask = moonMask * notRainbow * smoothstep(0.56, 0.62, uv.y);

    if (safeMoonMask > 0.01) {
      float moonSpin = sin(t * 0.14) * 0.045 * motion;
      vec2 rotMoonUv = rotateAround(sampleUv, moonCenter, moonSpin, texAspect);
      vec3 moonCol = texture2D(uTexture, clamp(rotMoonUv, 0.002, 0.998)).rgb;
      baseSample = mix(baseSample, moonCol, safeMoonMask * 0.85);
    }

    vec3 col = baseSample;

    // Subtle chamber-specific psychedelic accent shift (very gentle so original grading stays intact!)
    if (abs(uChamberShift) > 0.001) {
      vec3 shifted = hueShift(col, uChamberShift * 0.28);
      col = mix(col, shifted, 0.22);
    }

    // ------------------------------------------------------------------
    // 3. TRAVELLING LIGHT ENERGY ALONG THE ACTUAL RAINBOW RINGS
    // ------------------------------------------------------------------
    float isRainbowRing = smoothstep(0.42, 0.72, sat) * smoothstep(0.18, 0.65, maxC);
    float ringWave = sin(vUv.x * 16.0 - vUv.y * 12.0 - t * 2.4) * 0.5 + 0.5;
    float ringPulse = pow(ringWave, 5.0) * isRainbowRing * (0.24 + uOpenImpulse * 0.35) * motion;
    col += col * ringPulse;

    // Subtle warm cyan glow radiating softly inside spinning reels
    float reelGlow = (leftMask + rightMask) * (0.1 + 0.08 * sin(t * 3.0) + uOpenImpulse * 0.32) * motion;
    col += vec3(0.08, 0.72, 1.0) * reelGlow * 0.45;

    // ------------------------------------------------------------------
    // 4. TWINKLING & SHIMMERING STARS IN THE DEEP BLACK COSMOS
    // ------------------------------------------------------------------
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float starMask = smoothstep(0.55, 0.95, lum) * smoothstep(0.32, 0.08, sat);
    float starNoise = hash21(floor(vUv * 120.0));
    float twinkle = (0.55 + 0.45 * sin(t * (2.5 + starNoise * 4.5) + starNoise * 42.0)) * motion;
    col += vec3(0.95, 0.96, 1.0) * starMask * twinkle * 0.28;

    // Subtle ambient moon rim breath
    float moonBreath = moonMask * (0.04 + 0.04 * sin(t * 1.1)) * motion;
    col += vec3(0.65, 0.72, 1.0) * moonBreath;

    // Subtle dim while writing chamber modal is open (preserves vivid background!)
    col *= mix(1.0, 0.42, uFocusDim);

    // Subtle dreamy grain consistency
    float g = (hash21(vUv * 600.0 + fract(t * 0.37)) - 0.5) * 0.018 * motion;
    col = clamp(col + g, 0.0, 1.0);

    gl_FragColor = vec4(col, uReveal);
  }
`;

export const CASSETTE_STAR_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBoost;
  varying float vAlpha;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.8, -mvPos.z);
    float tw = 0.45 + 0.55 * sin(uTime * 2.8 + aPhase * 18.0);
    gl_PointSize = aSize * uPixelRatio * (1.0 + uBoost * 0.45) * (95.0 / dist) * (0.75 + tw * 0.55);
    vAlpha = (0.3 + tw * 0.7) * smoothstep(22.0, 2.0, dist);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const CASSETTE_STAR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-d * d * 7.5);
    float spark = pow(max(0.0, 1.0 - abs(c.x) * 8.0), 3.0) * pow(1.0 - d, 2.0) +
                  pow(max(0.0, 1.0 - abs(c.y) * 8.0), 3.0) * pow(1.0 - d, 2.0);
    gl_FragColor = vec4(vec3(1.0, 0.96, 0.9), (core + spark * 0.45) * vAlpha);
  }
`;
