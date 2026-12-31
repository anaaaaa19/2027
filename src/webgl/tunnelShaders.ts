/**
 * Shaders for the curved neon underground railway POV tunnel-travel transition.
 *
 * Uses the user's EXACT uploaded railway photograph (`railway-tunnel.jpg`) across
 * both passes:
 *   1. Real curved 3D TubeGeometry tunnel lining with seamless mirrored UV tiling,
 *      sweeping neon pink / cyan / acid-green light pulses, and deep tunnel fog.
 *   2. Fullscreen optical composite blending:
 *      - Entry frame: exact railway photograph with perspective depth displacement
 *        centered on the curved dark tunnel mouth `(0.445, 0.375)`
 *      - Mid-travel: true 3D curved spline tunnel + 10-tap radial motion blur +
 *        subtle speed-coupled chromatic edge shift & FOV rush
 *      - Arrival: smooth deceleration into heavily blurred exact railway photo
 *        with a subtle dark atmospheric overlay behind the glassmorphic sign-in form
 */

export const TUNNEL_SHELL_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying float vViewDist;

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewDist = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const TUNNEL_SHELL_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uTexture;
  uniform float uTime;
  uniform float uSpeed;         // instantaneous normalized speed (0..1)
  uniform float uTravel;        // cumulative travel offset along tunnel

  varying vec2 vUv;
  varying float vViewDist;

  // Seamless mirror-repeat avoids harsh seam lines along curved TubeGeometry walls
  vec2 mirrorRepeat(vec2 p) {
    vec2 m = mod(p, 2.0);
    return mix(m, 2.0 - m, step(1.0, m));
  }

  void main() {
    // Repeat along length (u) and wrap mirrored around circumference (v)
    float u = vUv.x * 7.5 + uTravel * 0.4;
    float v = vUv.y * 2.0;
    vec2 texUv = mirrorRepeat(vec2(v, u));

    vec3 baseCol = texture2D(uTexture, texUv).rgb;

    // Slight vibrance preservation matching original neon pink, cyan & acid-green tones
    float lum = dot(baseCol, vec3(0.299, 0.587, 0.114));
    vec3 color = mix(vec3(lum), baseCol, 1.16);

    // Subtle sweeping neon rim pulses traveling down the curved tube ribs
    float ribPhase = sin(vUv.x * 44.0 - uTime * (4.0 + uSpeed * 8.0));
    float ribGlow = pow(max(0.0, ribPhase), 8.0) * (0.14 + uSpeed * 0.28);
    vec3 neonPink = vec3(1.0, 0.18, 0.54);
    vec3 neonCyan = vec3(0.0, 0.96, 0.84);
    vec3 neonGreen = vec3(0.68, 1.0, 0.24);

    float band = sin(vUv.y * 6.28318 + uTime * 0.9) * 0.5 + 0.5;
    vec3 pulseCol = mix(neonPink, neonCyan, band);
    pulseCol = mix(pulseCol, neonGreen, pow(sin(vUv.x * 16.0 - uTime * 2.2) * 0.5 + 0.5, 4.0) * 0.45);
    color += pulseCol * ribGlow;

    // Exponential depth fog into the deep black curve ahead
    float fog = 1.0 - exp(-vViewDist * 0.048);
    // Faint neon glow at far vanishing point so curve feels alive, never flat black
    vec3 fogCol = mix(vec3(0.015, 0.008, 0.025), mix(neonCyan, neonPink, 0.5) * 0.14, 0.3 + uSpeed * 0.35);
    color = mix(color, fogCol, clamp(fog, 0.0, 0.96));

    // Gentle vignette darkening right near the camera lens edge
    float nearFade = smoothstep(0.4, 2.8, vViewDist);
    color *= mix(0.65, 1.0, nearFade);

    gl_FragColor = vec4(color, 1.0);
  }
`;

export const TUNNEL_POST_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const TUNNEL_POST_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uPhoto;      // exact uploaded railway-tunnel.jpg
  uniform sampler2D uTunnel3D;   // real curved 3D TubeGeometry tunnel render target
  uniform float uAspect;
  uniform float uTexAspect;
  uniform float uTime;
  uniform float uProgress;       // 0 -> 1 overall tunnel journey
  uniform float uSpeed;          // 0 -> 1 instantaneous speed curve (peaks mid-tunnel)
  uniform float uRevealAlpha;    // 0 -> 1 smooth fade-in from opening scene
  uniform float uReducedMotion;
  uniform vec2 uMouse;           // subtle cursor look offset (0..1)

  varying vec2 vUv;

  // Aspect-preserving cover UV helper
  vec2 coverUv(vec2 uv, float planeAspect, float texAspect) {
    vec2 ratio = vec2(
      min(planeAspect / texAspect, 1.0),
      min(texAspect / planeAspect, 1.0)
    );
    return (uv - 0.5) * ratio + 0.5;
  }

  // Samples the exact photo with smooth layered perspective push around the curved tunnel mouth
  vec3 samplePhotoDepth(vec2 uv, float pushAmt, float motion) {
    // Tunnel mouth vanishing point in the uploaded photograph (WebGL UV: y=0 bottom)
    vec2 vp = vec2(0.445, 0.375) + (uMouse - 0.5) * vec2(0.03, 0.02) * motion;
    vec2 rel = uv - vp;
    float r = length(rel);

    // Non-linear depth warp: foreground floor/ceiling/walls rush outward MUCH faster than center
    float warp = 1.0 / (1.0 + pushAmt * (0.45 + pow(r, 0.72) * 1.95));
    // Subtle curve swirl pulling viewer leftward along the curved Tube track
    float curveAng = -pushAmt * (0.06 + r * 0.14) * motion;
    float ca = cos(curveAng);
    float sa = sin(curveAng);
    vec2 curvedRel = mat2(ca, -sa, sa, ca) * (rel * warp);

    vec2 pUv = coverUv(vp + curvedRel, uAspect, uTexAspect);
    pUv = clamp(pUv, 0.002, 0.998);
    return texture2D(uPhoto, pUv).rgb;
  }

  // Clean 2D Gaussian-like disc blur for the heavily blurred sign-in backdrop
  vec3 sampleBlurredPhoto(vec2 uv, float blurAmt) {
    vec2 baseUv = coverUv(uv, uAspect, uTexAspect);
    vec2 stepUv = vec2(blurAmt / max(1.0, uAspect), blurAmt);
    vec3 acc = vec3(0.0);
    float total = 0.0;

    // 13-tap golden-angle soft bokeh kernel (fast on mobile & silky smooth!)
    const float GOLDEN = 2.39996323;
    for (int i = 0; i < 13; i++) {
      float fi = float(i);
      float rad = sqrt((fi + 0.5) / 13.0);
      float ang = fi * GOLDEN;
      vec2 off = vec2(cos(ang), sin(ang)) * rad * stepUv;
      float w = 1.0 - rad * 0.42;
      acc += texture2D(uPhoto, clamp(baseUv + off, 0.002, 0.998)).rgb * w;
      total += w;
    }
    return acc / total;
  }

  void main() {
    float motion = 1.0 - uReducedMotion;
    vec2 uv = vUv;
    vec2 vp = vec2(0.445, 0.375) + (uMouse - 0.5) * vec2(0.025, 0.018) * motion;
    vec2 dir = uv - vp;
    float dist = length(dir);

    // Phase weights:
    // 1) Entry exact photo push -> 2) Real curved 3D tunnel rush -> 3) Blurred exact photo backdrop
    float enterTo3D = smoothstep(0.08, 0.34, uProgress);
    float exitToBlur = smoothstep(0.72, 0.96, uProgress);
    float pushAmt = smoothstep(0.0, 0.38, uProgress) * 1.85;

    // Gentle radial motion blur kept restrained for slow, hypnotic cinema (never excessive!)
    float blurStrength = uSpeed * (0.005 + dist * 0.022) * motion;
    float caAmount = (uSpeed * (0.0018 + dist * 0.0055)) * motion;

    // 10-tap radial motion blur + subtle chromatic dispersion across the active scene
    vec3 sceneCol = vec3(0.0);
    if (blurStrength > 0.001 && exitToBlur < 0.99) {
      float wSum = 0.0;
      for (int i = 0; i < 10; i++) {
        float t = float(i) / 9.0;
        vec2 sampleUv = uv - dir * (t * blurStrength);
        vec2 sUvR = clamp(sampleUv + dir * caAmount, 0.001, 0.999);
        vec2 sUvG = clamp(sampleUv, 0.001, 0.999);
        vec2 sUvB = clamp(sampleUv - dir * caAmount, 0.001, 0.999);

        vec3 pSample = vec3(
          samplePhotoDepth(sUvR, pushAmt, motion).r,
          samplePhotoDepth(sUvG, pushAmt, motion).g,
          samplePhotoDepth(sUvB, pushAmt, motion).b
        );
        vec3 tSample = vec3(
          texture2D(uTunnel3D, sUvR).r,
          texture2D(uTunnel3D, sUvG).g,
          texture2D(uTunnel3D, sUvB).b
        );

        vec3 combined = mix(pSample, tSample, enterTo3D);
        float w = 1.0 - t * 0.55;
        sceneCol += combined * w;
        wSum += w;
      }
      sceneCol /= wSum;
    } else {
      vec3 pCol = samplePhotoDepth(uv, pushAmt, motion);
      vec3 tCol = texture2D(uTunnel3D, uv).rgb;
      sceneCol = mix(pCol, tCol, enterTo3D);
    }

    // Subtle neon lighting shift as viewer glides slowly past pink/cyan/green underground lights
    float lightPulse = sin(uProgress * 9.42477) * 0.5 + 0.5;
    vec3 neonWash = mix(vec3(1.0, 0.16, 0.56), vec3(0.0, 0.95, 0.85), lightPulse);
    neonWash = mix(neonWash, vec3(0.65, 1.0, 0.25), smoothstep(0.45, 0.72, uProgress) * 0.28);
    float edgeGlow = smoothstep(0.2, 0.88, dist) * uSpeed * 0.15;
    sceneCol += neonWash * edgeGlow;

    // Gentle mid-tunnel dark depth vignette enhancing the illusion of entering an underground pathway
    float vig = 1.0 - smoothstep(0.32, 1.08, dist * 1.12) * (0.24 + uSpeed * 0.18);
    sceneCol *= vig;

    // Brief deep luminous breath right before the sign-in interface emerges naturally
    float portalBloom = exp(-pow((uProgress - 0.74) / 0.11, 2.0)) * 0.14;
    sceneCol += mix(vec3(0.0, 0.96, 0.84), vec3(1.0, 0.2, 0.56), 0.45) * portalBloom;

    // Final Sign-In background: softly blurred exact uploaded railway photograph + subtle dark overlay
    if (exitToBlur > 0.001) {
      float blurRad = mix(0.01, 0.044, exitToBlur);
      vec3 blurredBg = sampleBlurredPhoto(uv + (uMouse - 0.5) * 0.012 * motion, blurRad);
      // Preserve rich pink/cyan/green palette while softening into an atmospheric backdrop
      float bLum = dot(blurredBg, vec3(0.299, 0.587, 0.114));
      blurredBg = mix(vec3(bLum), blurredBg, 1.18);
      // Subtle dark overlay ensuring crystal-clear readability for the experimental auth interface
      blurredBg = blurredBg * mix(0.76, 0.42, exitToBlur) + vec3(0.02, 0.012, 0.032);
      sceneCol = mix(sceneCol, blurredBg, exitToBlur);
    }

    gl_FragColor = vec4(sceneCol, uRevealAlpha);
  }
`;
