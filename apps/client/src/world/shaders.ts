import * as T from 'three'

const GLSL_NOISE = /* glsl */ `
float owHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float owNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(owHash21(i), owHash21(i + vec2(1.0, 0.0)), u.x),
    mix(owHash21(i + vec2(0.0, 1.0)), owHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float owFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * owNoise(p);
    p = rot * p * 2.04 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

float owFbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * owNoise(p);
    p = rot * p * 2.07 + vec2(9.2, 23.4);
    a *= 0.5;
  }
  return v;
}
`

function makeFallbackTex(): T.DataTexture {
  const data = new Uint8Array([128, 0, 0, 255])
  const tex = new T.DataTexture(data, 1, 1, T.RGBAFormat)
  tex.needsUpdate = true
  return tex
}

export function createSkyDome() {
  const uniforms = {
    uTime: { value: 0 },
    uSunElev: { value: 0.6 },
    uEclipse: { value: 0 },
    uSunDir: { value: new T.Vector3(0.45, 0.65, -0.55).normalize() },
  }
  const mat = new T.ShaderMaterial({
    uniforms,
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSunElev;
      uniform float uEclipse;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      ${GLSL_NOISE}

      void main() {
        vec3 d = normalize(vWorldDir);
        vec3 sDir = normalize(uSunDir);
        float h = clamp(d.y, -0.25, 1.0);

        // Clean physical elevation bands: night (< -0.12) -> dusk (-0.12..0.18) -> golden (0.18..0.55) -> day (> 0.55)
        float duskW = smoothstep(-0.20, 0.04, uSunElev) * (1.0 - smoothstep(0.08, 0.32, uSunElev));
        float goldW = smoothstep(0.08, 0.32, uSunElev) * (1.0 - smoothstep(0.48, 0.72, uSunElev));
        float dayW = smoothstep(0.48, 0.74, uSunElev);
        float nightW = clamp(1.0 - smoothstep(-0.20, 0.08, uSunElev), 0.0, 1.0);
        float normW = max(nightW + duskW + goldW + dayW, 0.0001);
        nightW /= normW; duskW /= normW; goldW /= normW; dayW /= normW;

        // Rayleigh atmospheric zenith & horizon palettes (calibrated in LINEAR space for ACES + sRGB!)
        vec3 nightTop = vec3(0.005, 0.011, 0.032);
        vec3 nightHor = vec3(0.018, 0.036, 0.072);
        vec3 duskTop = vec3(0.026, 0.046, 0.145);
        vec3 duskHor = vec3(0.46, 0.18, 0.095);
        vec3 goldTop = vec3(0.068, 0.195, 0.46);
        vec3 goldHor = vec3(0.38, 0.48, 0.62);
        vec3 dayTop = vec3(0.055, 0.21, 0.58);
        vec3 dayHor = vec3(0.38, 0.60, 0.80);
        vec3 eclipseTop = vec3(0.028, 0.007, 0.008);
        vec3 eclipseHor = vec3(0.32, 0.055, 0.028);

        vec3 top = nightTop * nightW + duskTop * duskW + goldTop * goldW + dayTop * dayW;
        vec3 hor = nightHor * nightW + duskHor * duskW + goldHor * goldW + dayHor * dayW;
        top = mix(top, eclipseTop, uEclipse);
        hor = mix(hor, eclipseHor, uEclipse);

        // Rayleigh optical depth curve: deeper cobalt zenith fading crisply into pale horizon scatter
        float rayleighCurve = pow(max(h, 0.0001), 0.46);
        vec3 col = mix(hor, top, rayleighCurve);

        // Mie forward-scattering golden-peach halo tightly aligned to uSunDir
        float sunDot = max(dot(d, sDir), 0.0);
        float horizonBand = exp(-abs(d.y) * 5.2);
        float mieWide = pow(max(sunDot, 0.0001), 4.5) * (0.35 + horizonBand * 0.85);
        float mieTight = pow(max(sunDot, 0.0001), 22.0);
        vec3 mieCol = mix(
          vec3(0.18, 0.28, 0.48) * nightW +
          vec3(1.0, 0.40, 0.14) * duskW +
          vec3(1.0, 0.58, 0.24) * goldW +
          vec3(1.0, 0.88, 0.66) * dayW,
          vec3(0.92, 0.18, 0.07),
          uEclipse
        );
        col += mieCol * (mieWide * (0.28 + goldW * 0.42 + duskW * 0.48 + uEclipse * 0.24) + mieTight * (0.22 + goldW * 0.35 + dayW * 0.2));

        // Soft earthy lower hemisphere ground bounce below horizon
        vec3 gndBounce = mix(vec3(0.05, 0.045, 0.04) * (0.25 + goldW + dayW), vec3(0.06, 0.015, 0.012), uEclipse);
        col = mix(col, gndBounce, smoothstep(0.0, -0.22, d.y));

        // Realistic crisp solar disc (HDR > 1.0 so optional UnrealBloom blooms ONLY the sun!) + Eclipse corona
        vec3 sunCol = mix(
          vec3(0.65, 0.78, 1.0) * nightW +
          vec3(1.0, 0.48, 0.20) * duskW +
          vec3(1.0, 0.78, 0.48) * goldW +
          vec3(1.0, 0.94, 0.84) * dayW,
          vec3(1.0, 0.28, 0.10),
          uEclipse
        );
        float sunVis = smoothstep(-0.14, 0.02, uSunElev);
        if (uEclipse > 0.15) {
          float darkCore = smoothstep(0.9962, 0.9980, sunDot);
          vec3 sUpRef = abs(sDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
          vec3 sRight = normalize(cross(sUpRef, sDir));
          vec3 sUp = cross(sDir, sRight);
          float sAng = atan(dot(d, sUp), dot(d, sRight));
          float streamer = 0.7 + 0.3 * sin(sAng * 12.0 + uTime * 0.3) * cos(sAng * 7.0 - uTime * 0.2);
          float innerRim = smoothstep(0.9942, 0.9966, sunDot) * (1.0 - darkCore);
          float outerCorona = pow(max((sunDot - 0.962) / 0.038, 0.0001), 2.8) * (1.0 - darkCore) * streamer;
          col = mix(col, vec3(0.004, 0.002, 0.003), darkCore * smoothstep(0.15, 0.55, uEclipse));
          col += vec3(1.0, 0.30, 0.10) * innerRim * 3.0 * uEclipse;
          col += vec3(0.95, 0.26, 0.08) * outerCorona * 0.72 * uEclipse;
        } else if (sunVis > 0.01) {
          float sunDisc = smoothstep(0.9974, 0.9989, sunDot);
          float sunHalo = pow(max(sunDot, 0.0001), 160.0) * 0.85;
          col += sunCol * (sunDisc * 2.8 + sunHalo) * sunVis;
        }

        // True night cratered gibbous moon (fades out cleanly in bright daylight)
        vec3 moonDir = normalize(vec3(-sDir.x * 0.9, max(0.32, -sDir.y * 0.85 + 0.25), -sDir.z));
        float moonVis = clamp(nightW + duskW * 0.55 + uEclipse * 0.2, 0.0, 1.0);
        if (moonVis > 0.03) {
          vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), moonDir));
          vec3 mUp = cross(moonDir, mRight);
          float mDot = dot(d, moonDir);
          if (mDot > 0.985) {
            float mx = dot(d, mRight) * 9.5;
            float my = dot(d, mUp) * 9.5;
            float mr2 = mx * mx + my * my;
            if (mr2 < 1.0) {
              float mz = sqrt(max(0.0, 1.0 - mr2));
              vec3 mNorm = normalize(mRight * mx + mUp * my + moonDir * mz);
              float maria = smoothstep(0.42, 0.68, owFbm(vec2(mx, my) * 1.9 + vec2(3.1, 7.4)));
              float craters =
                smoothstep(0.18, 0.04, length(vec2(mx - 0.32, my + 0.18))) * 0.35 +
                smoothstep(0.13, 0.03, length(vec2(mx + 0.28, my - 0.26))) * 0.28 +
                smoothstep(0.09, 0.02, length(vec2(mx + 0.05, my + 0.42))) * 0.22;
              float mLit = max(dot(mNorm, normalize(sDir + vec3(0.28, 0.22, 0.12))), 0.08);
              vec3 mAlbedo = mix(vec3(0.55, 0.60, 0.68), vec3(0.16, 0.19, 0.24), maria * 0.72 + craters * 0.5);
              vec3 mCol = mAlbedo * mix(vec3(1.0), vec3(0.85, 0.22, 0.12), uEclipse) * (0.14 + mLit * 1.15);
              col = mix(col, mCol, smoothstep(1.0, 0.92, mr2) * moonVis);
            }
          }
          col += mix(vec3(0.22, 0.34, 0.55), vec3(0.65, 0.12, 0.08), uEclipse) * pow(max(mDot, 0.0001), 42.0) * 0.22 * moonVis;
        }

        // Stars & faint muted aurora STRICTLY faded completely OFF during day & golden hour!
        float starVis = smoothstep(-0.08, -0.35, uSunElev) * smoothstep(0.04, 0.30, d.y) * (1.0 - uEclipse * 0.35);
        if (starVis > 0.01) {
          float mwArg = (d.y * 0.7 - d.x * 0.45 + d.z * 0.35 - 0.18) * 3.8;
          float mwBand = exp(-(mwArg * mwArg));
          float mwDust = owFbm(d.xz / (abs(d.y) + 0.35) * 2.4 + vec2(4.2, -1.7));
          col += mix(vec3(0.03, 0.05, 0.11), vec3(0.08, 0.02, 0.015), uEclipse) * mwBand * mwDust * 0.55 * starVis;

          vec2 sg1 = d.xz / (abs(d.y) + 0.24) * 95.0;
          vec2 id1 = floor(sg1);
          vec2 f1 = fract(sg1) - 0.5;
          float h1 = owHash21(id1);
          if (h1 > 0.986) {
            vec2 off = (vec2(fract(h1 * 17.3), fract(h1 * 41.7)) - 0.5) * 0.55;
            float sparkle = smoothstep(0.18, 0.02, length(f1 - off));
            float tw = 0.74 + 0.26 * sin(uTime * 2.1 + h1 * 800.0);
            vec3 sTint = mix(vec3(0.75, 0.84, 1.0), vec3(1.0, 0.86, 0.68), fract(h1 * 73.1));
            col += sTint * sparkle * tw * starVis * (0.45 + (h1 - 0.986) * 48.0);
          }
          vec2 sg2 = d.xz / (abs(d.y) + 0.18) * 185.0;
          float h2 = owHash21(floor(sg2) + 51.3);
          if (h2 > 0.992) {
            col += vec3(0.65, 0.76, 0.95) * smoothstep(0.2, 0.03, length(fract(sg2) - 0.5)) * starVis * 0.42;
          }

          // Very faint natural aurora ribbon visible only in true deep night
          float auroraFade = smoothstep(0.12, 0.36, d.y) * smoothstep(0.86, 0.46, d.y) * starVis * (1.0 - uEclipse);
          float w1 = sin(d.x * 5.0 + uTime * 0.14 + sin(d.z * 3.0 - uTime * 0.09) * 1.4);
          float b1 = smoothstep(0.35, 0.92, w1) * smoothstep(0.45, 0.12, abs(d.y - 0.36 - sin(d.x * 2.4 + uTime * 0.08) * 0.06));
          col += vec3(0.04, 0.24, 0.18) * b1 * auroraFade * 0.42;
        }

        // Layered volumetric-style drifting clouds with golden silver-lining rims & cool slate-blue undersides
        if (d.y > 0.015) {
          float cFade = smoothstep(0.015, 0.18, d.y) * smoothstep(1.0, 0.28, d.y * 0.28 + 0.22);
          vec2 cUv1 = d.xz / (d.y + 0.16) * 0.85 + vec2(uTime * 0.008, -uTime * 0.004);
          float cWarp = owFbm3(cUv1 * 0.55 + vec2(1.7, 3.2)) * 0.65;
          float cDens1 = smoothstep(0.45, 0.79, owFbm(cUv1 + cWarp * 0.55));
          vec2 cOff = sDir.xz * 0.11;
          float cShadow = owFbm(cUv1 + cWarp * 0.55 + cOff);
          float cLit = clamp((cDens1 - cShadow) * 3.0 + 0.48, 0.0, 1.0);

          vec2 cUv2 = d.xz / (d.y + 0.28) * 1.65 + vec2(uTime * 0.0045, uTime * 0.0026);
          float cDens2 = smoothstep(0.58, 0.88, owFbm3(cUv2 * vec2(1.9, 0.75))) * 0.42;

          vec3 clLit =
            vec3(0.05, 0.08, 0.14) * nightW +
            vec3(0.95, 0.42, 0.18) * duskW +
            vec3(1.0, 0.82, 0.58) * goldW +
            vec3(0.96, 0.96, 0.98) * dayW;
          vec3 clShd =
            vec3(0.012, 0.020, 0.042) * nightW +
            vec3(0.09, 0.08, 0.15) * duskW +
            vec3(0.18, 0.25, 0.36) * goldW +
            vec3(0.26, 0.36, 0.48) * dayW;
          clLit = mix(clLit, vec3(0.68, 0.16, 0.08), uEclipse);
          clShd = mix(clShd, vec3(0.06, 0.016, 0.016), uEclipse);

          float silver = pow(max(sunDot, 0.0001), 9.0) * (1.0 - cDens1 * 0.65) * 0.88;
          vec3 cCol1 = mix(clShd, clLit, cLit) + sunCol * silver * (0.18 + goldW * 0.65 + duskW * 0.55 + dayW * 0.38 + uEclipse * 0.3);
          col = mix(col, cCol1, cDens1 * cFade * 0.72);
          col = mix(col, mix(clLit, sunCol, 0.25), cDens2 * cFade * 0.45);
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new T.Mesh(new T.SphereGeometry(1400, 48, 28), mat)
  mesh.renderOrder = -10
  return { mesh, uniforms }
}

export function createTerrainMaterial() {
  const uniforms = {
    uTime: { value: 0 },
    uFogColor: { value: new T.Color(0x0c1d2e) },
    uFogDensity: { value: 0.0024 },
    uSunDir: { value: new T.Vector3(0.45, 0.65, -0.55).normalize() },
    uSunColor: { value: new T.Color(0xfff1dc) },
    uAmbientColor: { value: new T.Color(0x4b7096) },
    uScanOrigin: { value: new T.Vector3(0, 0, 0) },
    uScanRadius: { value: -1 },
    uScanAlpha: { value: 0 },
    uGridOrigin: { value: new T.Vector3(0, 0, 0) },
    uGridAlpha: { value: 0 },
    uEclipse: { value: 0 },
    uWaterLevel: { value: 1.65 },
    uUseCurvatureAO: { value: 0 },
  }
  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.48,
  })
  mat.userData.uniforms = uniforms
  mat.customProgramCacheKey = () => 'ow-terrain-pbr-v2'
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)

    shader.vertexShader =
      /* glsl */ `
      attribute float aAO;
      varying vec3 vOwWorldPos;
      varying vec3 vOwWorldNormal;
      varying float vOwAO;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vOwAO = aAO;
        vec4 _owWp = modelMatrix * vec4(transformed, 1.0);
        vOwWorldPos = _owWp.xyz;
        vOwWorldNormal = normalize(mat3(modelMatrix) * normal);
        `,
      )

    shader.fragmentShader =
      /* glsl */ `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uAmbientColor;
      uniform vec3 uScanOrigin;
      uniform float uScanRadius;
      uniform float uScanAlpha;
      uniform vec3 uGridOrigin;
      uniform float uGridAlpha;
      uniform float uEclipse;
      uniform float uWaterLevel;
      uniform float uUseCurvatureAO;
      varying vec3 vOwWorldPos;
      varying vec3 vOwWorldNormal;
      varying float vOwAO;

      ${GLSL_NOISE}
      ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          vec3 _owGeoN = normalize(vOwWorldNormal);
          float _owRawSlope = 1.0 - clamp(_owGeoN.y, 0.0, 1.0);
          vec2 _owWp = vOwWorldPos.xz;

          // Multi-scale procedural FBM terrain noise fields (zero tiling!)
          float _owNMacro = owFbm3(_owWp * 0.032);
          float _owNMid = owFbm(_owWp * 0.14 + vec2(4.1, -2.7));
          float _owNFine = owFbm3(_owWp * 0.62 - vec2(1.9, 6.3));
          float _owNMicro = owNoise(_owWp * 2.6);

          // Analytic pseudo-bump gradient (crisp sculpted soil, pebble & cliff-ledge relief!)
          float _owEps = 0.20;
          float _owHC = owNoise(_owWp * 0.42) * 0.50 + owNoise(_owWp * 1.35) * 0.32 + owNoise(_owWp * 3.8) * 0.18;
          float _owHX = owNoise((_owWp + vec2(_owEps, 0.0)) * 0.42) * 0.50 + owNoise((_owWp + vec2(_owEps, 0.0)) * 1.35) * 0.32 + owNoise((_owWp + vec2(_owEps, 0.0)) * 3.8) * 0.18;
          float _owHZ = owNoise((_owWp + vec2(0.0, _owEps)) * 0.42) * 0.50 + owNoise((_owWp + vec2(0.0, _owEps)) * 1.35) * 0.32 + owNoise((_owWp + vec2(0.0, _owEps)) * 3.8) * 0.18;
          float _owStrataPhase = vOwWorldPos.y * 1.25 + _owNMacro * 5.6 + _owNMid * 2.2;
          float _owStrataBump = cos(_owStrataPhase) * smoothstep(0.14, 0.42, _owRawSlope) * 0.55;
          float _owBumpAmp = mix(0.68, 1.28, smoothstep(0.14, 0.48, _owRawSlope));
          vec3 _owBumpWorld = vec3((_owHC - _owHX) * _owBumpAmp, _owStrataBump * 0.28, (_owHC - _owHZ) * _owBumpAmp);

          // Earthy alpine/volcanic linear PBR albedos (Ghost of Tsushima / Horizon / RDR2 natural ground!)
          vec3 _owLoam = vec3(0.072, 0.056, 0.032) * (0.72 + _owNFine * 0.52);
          vec3 _owMoss = vec3(0.068, 0.128, 0.038) * (0.72 + _owNFine * 0.54);
          vec3 _owGrass = vec3(0.138, 0.195, 0.052) * (0.74 + _owNMid * 0.48);
          vec3 _owDryGrass = vec3(0.185, 0.168, 0.062) * (0.78 + _owNFine * 0.42);
          vec3 _owSoil = vec3(0.118, 0.072, 0.038) * (0.74 + _owNFine * 0.48);
          vec3 _owGravel = vec3(0.155, 0.148, 0.132) * (0.76 + _owNMicro * 0.46);
          vec3 _owSand = vec3(0.24, 0.19, 0.12) * (0.80 + _owNFine * 0.36);

          // Irregular warped weathered limestone/granite cliff strata (zero zebra stripes!)
          float _owStrata = owFbm3(vec2(_owNMacro * 2.2, _owStrataPhase * 0.35));
          float _owCrack = smoothstep(0.72, 0.92, owNoise(vec2(_owWp.x * 0.38 + _owWp.y * 0.31, vOwWorldPos.y * 0.72)));
          vec3 _owCliffBase = mix(vec3(0.095, 0.092, 0.088), vec3(0.225, 0.212, 0.188), _owStrata) * (1.0 - _owCrack * 0.52);
          vec3 _owBasalt = mix(vec3(0.032, 0.030, 0.034), vec3(0.092, 0.065, 0.058), _owStrata * 0.78);
          float _owCalDist = length(_owWp - vec2(104.0, -104.0));
          float _owCalZone = smoothstep(86.0, 28.0, _owCalDist);
          vec3 _owCliff = mix(_owCliffBase, mix(_owBasalt, vec3(0.12, 0.05, 0.042), uEclipse * 0.45), _owCalZone);

          // Blend vertex biome color with lush earthy meadow / olive-gold / pine loam layers
          vec3 _owBiomeLin = diffuseColor.rgb * 1.18;
          float _owGreenMask = smoothstep(0.005, 0.045, diffuseColor.g - max(diffuseColor.r * 0.85, diffuseColor.b * 0.85));
          vec3 _owMeadow = mix(mix(_owLoam, _owMoss, smoothstep(0.24, 0.62, _owNMid)), mix(_owGrass, _owDryGrass, smoothstep(0.56, 0.88, _owNMacro)), smoothstep(0.32, 0.76, _owNMacro));
          vec3 _owBase = mix(_owBiomeLin * (0.76 + _owNMid * 0.48), mix(_owBiomeLin, _owMeadow, 0.78), _owGreenMask);

          // Natural soil, pine-needle dirt & pebble breakthrough patches
          float _owSoilMask = smoothstep(0.46, 0.78, _owNMid * 0.75 + _owRawSlope * 0.95) * (1.0 - _owGreenMask * 0.24);
          _owBase = mix(_owBase, _owSoil, _owSoilMask * 0.58);
          float _owGravelMask = smoothstep(0.08, 0.25, _owRawSlope) * smoothstep(0.26, 0.72, _owNFine);
          _owBase = mix(_owBase, _owGravel, _owGravelMask * 0.62);

          // Steep cliff strata takeover
          float _owCliffMask = smoothstep(0.14, 0.36, _owRawSlope + (_owNFine - 0.5) * 0.09);
          _owBase = mix(_owBase, _owCliff, _owCliffMask);

          // Damp mossy flecks on flatter shaded ledges
          float _owLedgeMoss = smoothstep(0.22, 0.05, _owRawSlope) * smoothstep(0.52, 0.76, _owNMacro) * _owGreenMask;
          _owBase = mix(_owBase, _owMoss * 1.15, _owLedgeMoss * 0.34);

          // Damp glossy shoreline pebbles & sand near Echoing Basin water level
          float _owDistWater = vOwWorldPos.y - uWaterLevel;
          float _owShoreSand = smoothstep(1.9, 0.18, _owDistWater) * (1.0 - _owCliffMask * 0.70) * smoothstep(115.0, 58.0, length(_owWp));
          _owBase = mix(_owBase, mix(_owSand, _owGravel * 0.72, _owNFine), _owShoreSand * 0.78);
          float _owWet = smoothstep(1.05, 0.05, _owDistWater);
          _owBase *= mix(1.0, 0.56, _owWet);

          // Dark volcanic basalt floor inside Obsidian Caldera
          float _owCalMask = smoothstep(46.0, 14.0, _owCalDist) * smoothstep(10.5, 2.2, vOwWorldPos.y);
          _owBase = mix(_owBase, _owBasalt * 0.62, _owCalMask * 0.78);
          float _owFissure = smoothstep(0.64, 0.88, owFbm3(_owWp * 0.12 + vec2(uTime * 0.03, -uTime * 0.025)) + 0.10);

          // Crisp sculpted crevice, curvature & valley Ambient Occlusion so Golden Hour shadows pop!
          float _owValleyAO = mix(0.66, 1.0, smoothstep(0.4, 11.0, vOwWorldPos.y));
          float _owCliffAO = mix(1.0, 0.66, smoothstep(0.18, 0.54, _owRawSlope) * smoothstep(18.0, 2.5, vOwWorldPos.y));
          float _owCurvAO = uUseCurvatureAO > 0.5 ? clamp(vOwAO, 0.44, 1.08) : 1.0;
          float _owMicroAO = mix(0.76, 1.08, _owNMicro * 0.55 + _owNFine * 0.45);
          float _owAO = clamp(_owValleyAO * _owCliffAO * _owCurvAO * _owMicroAO, 0.40, 1.06);

          diffuseColor.rgb = _owBase;
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          #include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.18, _owWet);
          roughnessFactor = mix(roughnessFactor, 0.50, _owCliffMask * _owCalZone);
          `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          #include <normal_fragment_maps>
          normal = normalize(normal + mat3(viewMatrix) * _owBumpWorld);
          `,
        )
        .replace(
          '#include <aomap_fragment>',
          /* glsl */ `
          #include <aomap_fragment>
          reflectedLight.indirectDiffuse *= _owAO;
          reflectedLight.directDiffuse *= mix(0.74, 1.0, _owAO);
          `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          // Glowing lava fissures deep inside Obsidian Caldera
          float _owLavaPulse = 0.65 + 0.35 * sin(uTime * 1.2 + _owNMacro * 6.0);
          totalEmissiveRadiance += mix(vec3(1.0, 0.24, 0.03), vec3(1.0, 0.58, 0.14), _owFissure) * _owCalMask * _owFissure * _owLavaPulse * (1.2 + uEclipse * 0.65);

          // Futuristic build snap grid overlay when Build Mode is open
          if (uGridAlpha > 0.01) {
            float _owGDist = length(_owWp - uGridOrigin.xz);
            float _owGFade = smoothstep(42.0, 8.0, _owGDist) * uGridAlpha;
            vec2 _owCell = abs(fract((_owWp + 2.0) / 4.0) - 0.5);
            float _owLine = 1.0 - smoothstep(0.0, 0.055, min(_owCell.x, _owCell.y));
            totalEmissiveRadiance += vec3(0.08, 0.72, 0.95) * _owLine * _owGFade * 0.55;
          }

          // Expanding 3D sonar Scanner Pulse wave!
          if (uScanAlpha > 0.01 && uScanRadius > 0.0) {
            float _owSD = length(_owWp - uScanOrigin.xz);
            float _owRingArg = (_owSD - uScanRadius) / 4.2;
            float _owRing = exp(-(_owRingArg * _owRingArg));
            float _owContour = smoothstep(0.86, 0.98, abs(sin(vOwWorldPos.y * 2.2)));
            float _owTrail = smoothstep(uScanRadius, max(0.0, uScanRadius - 26.0), _owSD) * step(_owSD, uScanRadius);
            vec3 _owScanCol = mix(vec3(0.08, 0.85, 1.0), vec3(1.0, 0.18, 0.28), uEclipse);
            totalEmissiveRadiance += _owScanCol * (_owRing * 1.45 + _owContour * _owTrail * 0.45) * uScanAlpha;
          }
          `,
        )
        .replace(
          '#include <tonemapping_fragment>',
          /* glsl */ `
          // Dual-tone directional Rayleigh/Mie aerial perspective (warm gold toward sun, cool blue away!)
          float _owDist = length(cameraPosition - vOwWorldPos);
          float _owHeightMist = exp(-max(0.0, vOwWorldPos.y - uWaterLevel) * 0.068) * 0.52;
          float _owEffDensity = uFogDensity * (0.82 + _owHeightMist);
          float _owFogFactor = clamp(1.0 - exp(-pow(max(_owDist * _owEffDensity, 0.0001), 1.78)), 0.0, 0.90);
          vec3 _owLookDir = normalize(vOwWorldPos - cameraPosition);
          float _owSunAhead = pow(max(dot(_owLookDir, normalize(uSunDir)), 0.0001), 3.6);
          vec3 _owCoolHaze = mix(uFogColor, uFogColor * vec3(0.82, 0.98, 1.24), 0.45);
          vec3 _owWarmHaze = mix(uSunColor * 0.72, vec3(0.68, 0.14, 0.08), uEclipse);
          vec3 _owAerialCol = mix(_owCoolHaze, _owWarmHaze, _owSunAhead * (0.48 + uEclipse * 0.22));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, _owAerialCol, _owFogFactor);
          #include <tonemapping_fragment>
          `,
        )
        .replace('#include <fog_fragment>', '/* height-based aerial fog applied linearly before tonemapping */')
  }
  return { material: mat, uniforms }
}

export function createWaterMaterial() {
  const uniforms = {
    uTime: { value: 0 },
    uFogColor: { value: new T.Color(0x0c1d2e) },
    uFogDensity: { value: 0.0024 },
    uEclipse: { value: 0 },
    uDay: { value: 0.7 },
    uSunDir: { value: new T.Vector3(0.45, 0.65, -0.55).normalize() },
    uWaterLevel: { value: 1.65 },
    uDepthMap: { value: makeFallbackTex() },
    uHasDepthMap: { value: 0 },
    uDepthBounds: { value: new T.Vector4(-92, -92, 184, 184) },
  }
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float swell =
          sin(wp.x * 0.26 + uTime * 1.15) * 0.036 +
          cos(wp.z * 0.31 - uTime * 0.95) * 0.030 +
          sin((wp.x * 0.42 - wp.z * 0.35) + uTime * 1.65) * 0.018;
        wp.y += swell;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uEclipse;
      uniform float uDay;
      uniform vec3 uSunDir;
      uniform sampler2D uDepthMap;
      uniform float uHasDepthMap;
      uniform vec4 uDepthBounds;
      varying vec3 vWorldPos;

      ${GLSL_NOISE}

      float waveHeight(vec2 p, float t) {
        float w1 = sin(dot(p, vec2(0.85, 0.32)) + t * 1.55) * 0.35;
        float w2 = cos(dot(p, vec2(-0.54, 0.92)) - t * 1.25) * 0.28;
        float w3 = owFbm3(p * 0.42 + vec2(t * 0.14, -t * 0.11)) * 0.65;
        float w4 = owNoise(p * 1.65 + vec2(-t * 0.28, t * 0.24)) * 0.28;
        return w1 + w2 + w3 + w4;
      }

      void main() {
        vec2 wp = vWorldPos.xz;
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 sDir = normalize(uSunDir);

        // Multi-octave animated wave normal from finite differences
        float e = 0.22;
        float hC = waveHeight(wp, uTime);
        float hX = waveHeight(wp + vec2(e, 0.0), uTime);
        float hZ = waveHeight(wp + vec2(0.0, e), uTime);
        vec3 n = normalize(vec3((hC - hX) * 0.42, 1.0, (hC - hZ) * 0.42));

        // Sample baked real basin depth map (calibrated to Echoing Basin's 0..2.2m bathymetry)
        float depth = 1.05;
        if (uHasDepthMap > 0.5) {
          vec2 dUv = (wp - uDepthBounds.xy) / uDepthBounds.zw;
          float raw = texture2D(uDepthMap, clamp(dUv, 0.0, 1.0)).r;
          depth = raw * 2.2;
        } else {
          float r = length(wp);
          depth = smoothstep(84.0, 32.0, r) * smoothstep(14.0, 30.0, r) * 1.45;
        }

        // Natural lake depth absorption (linear): clear turquoise-olive shallows -> deep indigo-slate depths
        float shallowMask = clamp(depth / 0.72, 0.0, 1.0);
        float deepMask = clamp(depth / 1.42, 0.0, 1.0);
        vec3 shallowCol = mix(vec3(0.015, 0.075, 0.082), vec3(0.072, 0.245, 0.215), uDay);
        shallowCol = mix(shallowCol, vec3(0.14, 0.025, 0.028), uEclipse);
        vec3 midCol = mix(vec3(0.008, 0.036, 0.068), vec3(0.022, 0.105, 0.145), uDay);
        midCol = mix(midCol, vec3(0.072, 0.012, 0.018), uEclipse);
        vec3 deepCol = mix(vec3(0.003, 0.012, 0.034), vec3(0.008, 0.032, 0.078), uDay);
        deepCol = mix(deepCol, vec3(0.028, 0.005, 0.008), uEclipse);
        vec3 waterCol = mix(shallowCol, midCol, shallowMask);
        waterCol = mix(waterCol, deepCol, deepMask);

        // Subtle sunlight caustics across shallow pebble bed
        float caust = pow(max(owNoise(wp * 1.45 + n.xz * 1.8 + vec2(uTime * 0.22, -uTime * 0.18)), 0.0001), 3.2);
        waterCol += mix(vec3(0.18, 0.36, 0.32) * (0.2 + uDay * 0.8), vec3(0.75, 0.14, 0.08), uEclipse) * caust * (1.0 - shallowMask) * 0.42;

        // Sky-matched Fresnel reflection (silver moonlight -> warm peach/cobalt golden hour -> crisp sky blue day)
        float fresnel = pow(max(1.0 - max(dot(viewDir, n), 0.0), 0.0001), 3.8);
        vec3 reflDir = reflect(-viewDir, n);
        float reflSun = max(dot(reflDir, sDir), 0.0001);
        vec3 skyZen = mix(mix(vec3(0.014, 0.030, 0.072), vec3(0.08, 0.26, 0.56), uDay), vec3(0.09, 0.018, 0.018), uEclipse);
        vec3 skyHor = mix(mix(vec3(0.045, 0.078, 0.135), vec3(0.46, 0.56, 0.68), uDay), vec3(0.36, 0.068, 0.038), uEclipse);
        vec3 warmGoldRef = mix(vec3(0.18, 0.26, 0.42), vec3(1.0, 0.62, 0.30), smoothstep(0.15, 0.58, uDay) * (1.0 - smoothstep(0.72, 0.98, uDay) * 0.6));
        vec3 skyRef = mix(skyHor, skyZen, clamp(reflDir.y * 1.4, 0.0, 1.0));
        skyRef = mix(skyRef, mix(warmGoldRef, vec3(0.85, 0.20, 0.09), uEclipse), pow(reflSun, 5.0) * 0.65);
        vec3 col = mix(waterCol, skyRef, clamp(0.12 + fresnel * 0.84, 0.0, 0.96));

        // Realistic crisp golden/white sun glitter path strictly aligned to uSunDir
        float sunSpecTight = pow(reflSun, 280.0);
        float sunSpecBroad = pow(reflSun, 36.0);
        vec3 sunGlintCol = mix(
          mix(vec3(0.55, 0.72, 0.95), mix(vec3(1.0, 0.72, 0.38), vec3(1.0, 0.95, 0.86), smoothstep(0.55, 0.92, uDay)), uDay),
          vec3(1.0, 0.28, 0.10),
          uEclipse
        );
        col += sunGlintCol * (sunSpecTight * 3.2 + sunSpecBroad * 0.38);

        // Delicate natural shoreline foam near WATER_LEVEL
        float foamNoise = owFbm3(wp * 0.95 + vec2(uTime * 0.12, -uTime * 0.09));
        float waveLap = sin(depth * 26.0 - uTime * 2.2 + foamNoise * 4.0) * 0.5 + 0.5;
        float foamBand = smoothstep(0.30, 0.03, depth) * smoothstep(0.30, 0.70, foamNoise + waveLap * 0.36);
        vec3 foamCol = mix(vec3(0.68, 0.72, 0.70), vec3(0.75, 0.26, 0.18), uEclipse);
        col = mix(col, foamCol, clamp(foamBand * 0.68, 0.0, 0.74));

        // Barely-there Aether Basin shimmer (whisper instead of neon ring!)
        float r = length(wp);
        float ring = smoothstep(0.965, 1.0, sin(r * 0.28 - uTime * 1.1));
        col += mix(vec3(0.08, 0.42, 0.58), vec3(0.85, 0.14, 0.08), uEclipse) * ring * 0.08 * smoothstep(80.0, 26.0, r);

        // Matching dual-tone aerial perspective fog
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = clamp(1.0 - exp(-pow(max(dist * uFogDensity, 0.0001), 1.88)), 0.0, 0.94);
        vec3 fogMix = mix(uFogColor, mix(sunGlintCol * 0.55, vec3(0.55, 0.12, 0.07), uEclipse), pow(max(dot(-viewDir, sDir), 0.0001), 3.6) * 0.35);
        col = mix(col, fogMix, fogFactor);

        float alpha = clamp(mix(0.36, 0.92, smoothstep(0.02, 1.15, depth)) + fresnel * 0.16 + foamBand * 0.32, 0.32, 0.96);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  return { material: mat, uniforms }
}

export function createCloakDomeMaterial(colorHex = 0x38e8ff) {
  const uniforms = {
    uTime: { value: 0 },
    uColor: { value: new T.Color(colorHex) },
    uAlpha: { value: 0.34 },
  }
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uAlpha;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocal;

      // Exact 2D hexagonal lattice edge SDF (returns 0.0 at hex wire border, 0.5 at cell center)
      float owHexEdgeDist(vec2 uv) {
        const vec2 s = vec2(1.0, 1.7320508);
        vec4 hC = floor(vec4(uv, uv - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
        vec4 h = vec4(uv - hC.xy * s, uv - (hC.zw + 0.5) * s);
        vec2 p = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw;
        p = abs(p);
        float c = dot(p, normalize(s));
        return 0.5 - max(c, p.x);
      }

      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewPos);
        float ndv = abs(dot(n, v));
        // Optical stealth glass: ultra-subtle grazing Fresnel rim, crystal-clear open interior!
        float fres = pow(max(1.0 - ndv, 0.0001), 3.6);
        float edgeMask = pow(max(1.0 - ndv, 0.0001), 2.1);

        // Seamless spherical hex lattice faded out cleanly near zenith pole (fixes polar pinch!)
        vec3 d = normalize(vLocal);
        float poleFade = smoothstep(0.92, 0.72, abs(d.y));
        float az = atan(d.z, d.x) / 6.2831853;
        float el = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265;
        vec2 hexUv = vec2(az * 56.0, el * 28.0);
        float edgeDist = owHexEdgeDist(hexUv);
        float wire = (1.0 - smoothstep(0.006, 0.026, edgeDist)) * poleFade;

        // Hair-thin subtle optical scan wave sweeping gently upward
        float scanPhase = fract(d.y * 0.85 - uTime * 0.12);
        float scanArg = (scanPhase - 0.5) * 28.0;
        float scan = exp(-(scanArg * scanArg)) * poleFade;

        // Barely-there optical refraction film + delicate grazing hex edges only
        float rimAlpha = fres * 0.56;
        float wireAlpha = wire * (0.04 + edgeMask * 0.38 + scan * 0.32);
        float scanAlpha = scan * (0.05 + edgeMask * 0.14);
        float alpha = clamp((rimAlpha + wireAlpha + scanAlpha) * uAlpha, 0.0, 0.42);
        vec3 col = uColor * (0.65 + fres * 0.48 + wire * 0.55 + scan * 0.75);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  return { material: mat, uniforms }
}

export function createBeamMaterial(colorHex = 0x38e8ff) {
  return new T.ShaderMaterial({
    uniforms: {
      uColor: { value: new T.Color(colorHex) },
      uTime: { value: 0 },
      uStrength: { value: 0.55 },
    },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uStrength;
      varying vec2 vUv;
      void main() {
        float vFade = pow(max(1.0 - vUv.y, 0.0001), 1.65) * smoothstep(0.0, 0.06, vUv.y);
        float pulse = 0.78 + 0.22 * sin(vUv.y * 14.0 - uTime * 3.5);
        gl_FragColor = vec4(uColor * 1.35, vFade * pulse * uStrength);
      }
    `,
  })
}
