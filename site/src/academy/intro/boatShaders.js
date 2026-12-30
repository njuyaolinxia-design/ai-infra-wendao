import {
  AdditiveBlending, DoubleSide, ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three';

const commonGlsl = /* glsl */`
  uniform float uTime, uReflection;
  uniform sampler2D uScroll;
  uniform vec3 uBowLamp;
  uniform vec3 uHarborLights[6];
  uniform float uHour, uLift;
  vec3 lightCycle(vec3 dawn, vec3 noon, vec3 dusk, vec3 night) {
    return mix(mix(dawn,noon,smoothstep(0.,1.,uHour)),
      mix(dusk,night,smoothstep(2.,3.,uHour)),smoothstep(1.,2.,uHour));
  }
  float lamp(vec3 p) {
    float offset = 0.006*p.x - 0.007*p.z;
    return .23 + .77*smoothstep(1.36+offset,2.48+offset,uHour);
  }
  vec3 air() {
    return lightCycle(vec3(.98,.86,.69),vec3(.76,.89,.87),vec3(1.,.68,.42),vec3(.32,.44,.59));
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float dither() {
    return (hash21(gl_FragCoord.xy) - 0.5) * 0.016;
  }

  float lampWeight(vec3 delta, vec3 n) {
    float d2 = dot(delta, delta);
    if (d2 >= 120.0) return 0.0;
    return (0.32 + 0.68 * max(0.0, dot(n, normalize(delta)))) * 0.78 / (1.35 + 0.16 * d2);
  }

  vec3 evalLanternLight(vec3 p, vec3 n, float bowBoost) {
    vec3 acc = vec3(0.0);
    vec3 toBow = uBowLamp - p;
    float d2Bow = dot(toBow, toBow);
    if (d2Bow < 4.8) {
      float ndl = 0.25 + 0.75 * max(0.0, dot(n, normalize(toBow)));
      float att = 1.0 / (0.65 + 3.6 * d2Bow);
      acc += vec3(1.0, 0.68, 0.30) * ndl * att * bowBoost;
    }
    float warm = 0.0;
    for (int i = 0; i < 6; i++) warm += lampWeight(uHarborLights[i] - p, n);
    return acc * (.6 + .65*lamp(p)) + vec3(1.,.61,.2)*warm*lamp(p);
  }

  vec3 distantAir(vec3 color, vec3 p, float dist) {
    // Share the wash with the reflected pass. The outer banks dissolve
    // towards the horizon while the eight islands stay legible from above.
    float radius=length(p.xz*vec2(1.,.84));
    float range=mix(dist,radius,uLift);
    if(range<28.)return color;
    vec2 drift=vec2(p.x+.32*p.z,p.z)*.012+vec2(uTime*.0017,0.);
    vec2 wash=texture2D(uScroll,drift).ra;
    float bank=1.-smoothstep(1.,14.,abs(p.y-3.-wash.x*6.));
    float valley=bank*(.32+.35*wash.y)*smoothstep(28.,84.,range);
    float fog=.57+.28*(1.-smoothstep(0.,.92,uHour));
    float dusk=smoothstep(1.1,1.7,uHour)*(1.-smoothstep(2.1,2.62,uHour));
    float fade=smoothstep(34.,148.,range)*fog+valley+.27*dusk*smoothstep(42.,70.,range);
    float overhead=smoothstep(50.,132.,radius+22.*(wash.y-.5));
    vec3 haze=air()+vec3(.05,.09,.10)*bank*wash.x;
    return mix(color,haze,mix(min(.95,fade),overhead,uLift));
  }
`;

export function createBoatMaterials({scrollTex, woodTex, mirrorTex, foliageTex}) {
  const shared = {
    uTime: {value: 0},
    uHour: {value: 0},
    uLift: {value: 0},
    uReflection: {value: 1},
    uScroll: {value: scrollTex},
    uBowLamp: {value: new Vector3(0.55, 0.96, 13.0)},
    uHarborLights: {
      value: [
        new Vector3(-30.6, 5, 30.5),
        new Vector3(-1, 3, 24),
        new Vector3(22, 7, 11),
        new Vector3(30, 7, 11),
        new Vector3(-29, 3, -5),
        new Vector3(-24, 6, -31),
      ],
    },
    uWood: {value: woodTex},
    uFoliage: {value: foliageTex},
    uMirror: {value: mirrorTex},
    uResolution: {value: new Vector2(1, 1)},
    uBoatPos: {value: new Vector3(0, 0, 15)},
    uBoatAxis: {value: new Vector2()},
    uOarBounds: {value: new Vector4()},
    uBoatSpeed: {value: 1},
    // Eight world-space oar water events: (worldX, worldZ, eventTime, kind: 0=entry ring, 1=pull trail foam, 2=lift drip)
    uOarEvents: {
      value: Array.from({length: 8}, () => new Vector3(0, 0, -99)),
    },
    uOarImpact: {
      value: Array.from({length:8},()=>new Vector3()),
    },
    // Exact y=0 waterline cut positions, XZ blade axes & continuous immersion depth (0 in air, 0.12..1.0 submerged)
    uBladeR: {value: new Vector3(1.3, 1.0, 14.0)},
    uBladeL: {value: new Vector3(-1.3, 1.0, 14.0)},
    uBladeAxisR: {value: new Vector2(1, 0)},
    uBladeAxisL: {value: new Vector2(-1, 0)},
    uBladeSub: {value: new Vector2(0, 0)},
  };

  // 1) Close-up Hero Wooden Skiff Shader (balanced warm oiled cedar, never oversaturated orange!)
  const hullMat = new ShaderMaterial({
    uniforms: shared,
    side: DoubleSide,
    vertexShader: /* glsl */`
      uniform float uReflection;
      attribute vec3 pigment;
      attribute vec3 meta;
      varying vec3 vPos, vNormal, vPigment, vMeta, vLocal;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vPigment = pigment;
        vMeta = meta;
        vLocal = position;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPos = world.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec3 vp = world.xyz;
        vp.y *= uReflection;
        gl_Position = projectionMatrix * viewMatrix * vec4(vp, 1.0);
      }
    `,
    fragmentShader: commonGlsl + /* glsl */`
      uniform sampler2D uWood;
      uniform vec2 uBoatAxis;
      uniform vec3 uBoatPos;
      varying vec3 vPos, vNormal, vPigment, vMeta, vLocal;
      varying vec2 vUv;
      void main() {
        // Clip any submerged oar/hull fragment from upside-down reflection AND let opaque water cleanly slice y < 0!
        if (uReflection < 0.0 && vPos.y < -0.004) discard;
        if (uReflection > 0.0 && vPos.y < -0.006) discard;

        vec3 n = normalize(vNormal);
        vec3 eye = cameraPosition;
        eye.y *= uReflection;
        vec3 viewDir = normalize(eye - vPos);
        if (dot(n, viewDir) < 0.0) n = -n;

        vec4 woodSample = texture2D(uWood, vUv);
        float hC = woodSample.a;
        float hX = texture2D(uWood, vUv + vec2(0.0022, 0.0)).a;
        float hY = texture2D(uWood, vUv + vec2(0.0, 0.0022)).a;
        vec3 bump = vec3((hC - hX) * 0.55, (hC - hY) * 0.55, 0.0) * vMeta.x;
        n = normalize(n + bump);

        // Distinguish outboard oar timber from interior cockpit so oars get warm rim wood sheen without making cockpit orange!
        float isOutboard = smoothstep(0.68, 0.96, abs(dot(vPos.xz-uBoatPos.xz,vec2(uBoatAxis.x,-uBoatAxis.y))));
        vec3 baseWood = vPigment * mix(vec3(1.0), woodSample.rgb * 1.92, vMeta.x);

        // Smooth damp darkening near waterline (gentler on outboard blades so wood grain stays legible!)
        float damp = smoothstep(0.26, -0.02, vPos.y);
        baseWood *= mix(1.0, mix(0.60, 0.78, isOutboard), damp);

        if (vMeta.z > 0.5) {
          float flicker = 0.94 + 0.06 * sin(uTime * 4.8 + vLocal.y * 8.0);
          vec3 coreGlow = mix(vec3(1.0, 0.62, 0.22), vec3(1.0, 0.93, 0.70), smoothstep(-0.26, -0.12, vLocal.y));
          gl_FragColor = vec4(coreGlow * ((.91+.42*lamp(vPos)) * flicker), 1.0);
          return;
        }

        // Cool twilight skylight + emerald water up-bounce + moon key so oars show crisp 3D wood volume (never pitch-black!)
        vec3 moonDir = normalize(vec3(-0.34, 0.72, -0.60));
        float key = max(0.0, dot(n, moonDir));
        float hemi = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 skyAmbient = mix(vec3(0.16, 0.34, 0.38), vec3(0.45, 0.62, 0.72), hemi);
        vec3 color = baseWood * (skyAmbient * (1.05 + 0.28 * isOutboard) + vec3(0.52, 0.68, 0.78) * key * (0.64 + 0.24 * isOutboard));

        // Tight local warm bow lantern kiss on bow rim & bollard, plus warm lantern wood-edge catch on BOTH oars!
        vec3 warm = evalLanternLight(vPos, n, 0.84);
        color += baseWood * warm * 0.95;

        vec3 toBowL = uBowLamp - vPos;
        float bowD2 = dot(toBowL, toBowL);
        vec3 bowDir = normalize(toBowL);
        float bowWrap = clamp(dot(n, bowDir) * 0.65 + 0.35, 0.0, 1.0);
        // Share the oars' warm edge light with the bow's marked receivers.
        float edgeWeight = isOutboard + max(0.0, -vMeta.z);
        float edgeLight = edgeWeight * bowWrap / (0.45 + 0.42 * bowD2);
        color += baseWood * vec3(1.0, 0.72, 0.38) * edgeLight * 0.92;

        // Satin rim sheen on wooden oars, gunwale edges & weathered bronze oarlocks
        vec3 halfVec = normalize(bowDir + viewDir);
        vec3 moonHalf = normalize(moonDir + viewDir);
        float specPow = mix(32.0, 14.0, vMeta.y * (1.0 - damp * 0.45));
        float bowSpec = pow(max(0.0, dot(n, halfVec)), specPow) / (0.45 + 0.95 * bowD2);
        float moonSpec = pow(max(0.0, dot(n, moonHalf)), 18.0);
        float fresnel = pow(1.0 - max(0.0, dot(n, viewDir)), 2.5);
        color += vec3(1.0, 0.78, 0.46) * bowSpec * (0.28 + 0.42 * isOutboard + 0.28 * (1.0 - vMeta.x));
        color += vec3(0.48, 0.72, 0.76) * (moonSpec * (0.18 + 0.14 * isOutboard) + fresnel * (0.16 + 0.22 * damp));

        // Crisp whisper-thin wet meniscus catch right at the y=0 waterline cut on outboard wood!
        float cutLine = isOutboard * smoothstep(0.036, 0.002, abs(vPos.y - 0.010));
        color += vec3(0.68, 0.88, 0.86) * cutLine * 0.38;

        // Cockpit floor AO strictly inside the hull — never darken outboard oars!
        float ao = mix(smoothstep(-0.04, 0.44, vLocal.y), 1.0, isOutboard);
        color *= .8 + .25 * ao;
        color += baseWood * lightCycle(vec3(.45,.29,.18),vec3(.41,.39,.3),vec3(.56,.25,.11),vec3(.42,.29,.21));

        gl_FragColor = vec4(color + dither(), 1.0);
      }
    `,
  });

  // 2) World Architecture, Rocks, Steps, Lone Pavilion, Ancient Tree & Glowing Mullion Windows
  const worldMat = new ShaderMaterial({
    uniforms: shared,
    side: DoubleSide,
    vertexShader: /* glsl */`
      uniform float uTime, uReflection;
      attribute vec3 pigment, stoneTint, sprig;
      attribute float windowGlow;
      varying vec3 vPos, vNormal, vPigment, vStone, vSprig;
      varying float vWinGlow;
      void main() {
        vPigment = pigment;
        vStone = stoneTint;
        vSprig = sprig;
        // The boat uses only the top row of the shared foliage artwork.
        if (sprig.z > 0.5) vSprig.y = sprig.y * 2.0 - 1.0;
        vWinGlow = windowGlow;
        vec3 n = normal;
        vec4 local = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
          mat3 basis = mat3(instanceMatrix);
          n = basis * (n / vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2])));
          if (stoneTint.g == 0.0 && sprig.z > 0.2) {
            float breeze = uTime * 0.85 + instanceMatrix[3].z * 0.45 + instanceMatrix[3].x * 0.35;
            float tip = smoothstep(0.15, 0.65, position.y);
            local.x += tip * 0.05 * sin(breeze + position.z * 3.0);
            local.z += tip * 0.03 * cos(breeze * 1.2 + position.x * 4.0);
          }
        #else
          if (sprig.z > 0.5) {
            float breeze = uTime * 0.9 + position.z * 0.4 + position.x * 0.3;
            local.x += 0.026 * sin(breeze);
            local.y += 0.014 * cos(breeze * 1.3);
          }
        #endif
        if (windowGlow < -1.5 && windowGlow > -2.5) {
          local.y += .5*max(0.,position.y-6.95)*sin(8.*uTime + position.x*7.);
        }
        vec4 world = modelMatrix * local;
        vPos = world.xyz;
        vNormal = mat3(modelMatrix) * n;
        vec3 vp = world.xyz;
        vp.y *= uReflection;
        gl_Position = projectionMatrix * viewMatrix * vec4(vp, 1.0);
      }
    `,
    fragmentShader: commonGlsl + /* glsl */`
      uniform sampler2D uFoliage;
      varying vec3 vPos, vNormal, vPigment, vStone, vSprig;
      varying float vWinGlow;
      void main() {
        // The opaque water plane covers the entire near bank. Keep a
        // collar for multisample coverage and the original mirror cutoff.
        if (vPos.y < -0.02 && (uReflection < 0.0 || (vPos.z > -72.0 && vPos.y < -0.15))) discard;

        vec3 dye = vPigment;
        if (vSprig.z > 0.5) {
          vec4 brush = texture2D(uFoliage, vSprig.xy);
          if (brush.a < 0.36) discard;
          if (dye.r > dye.g * 1.15) dye *= .68 + brush.g*.87;
          else dye *= brush.rgb*1.35;
        }

        vec3 eye = cameraPosition;
        eye.y *= uReflection;
        vec3 rawFacet = cross(dFdx(vPos), dFdy(vPos));
        vec3 facetN = normalize(dot(rawFacet, rawFacet) > 1e-8 ? rawFacet : vec3(0.0, 1.0, 0.0));
        vec3 smoothN = normalize(dot(vNormal, vNormal) > 0.0001 ? vNormal : facetN);
        bool isRock = vStone.g > 0.01;
        vec3 n = smoothN;
        vec3 viewDir = normalize(eye - vPos);
        if (dot(n, viewDir) < 0.0) n = -n;

        float dist = length(vPos - cameraPosition);
        vec3 color = dye;

        if (vWinGlow < -2.5) {
          vec2 stream=vec2(vPos.x*1.54+vPos.z*.36, vPos.y*.19+uTime*1.34);
          float spray=texture2D(uScroll,stream).a;
          float veil=texture2D(uScroll,stream*vec2(.34,.45)).r;
          float foot=1.-smoothstep(.12,1.24,vPos.y);
          if(vWinGlow < -3.5 && spray+.36*veil<.43)discard;
          float light=.08+.56*spray+.29*veil+foot*.18;
          if(vWinGlow < -3.5)light*=.76;
          vec3 foam=mix(vec3(.11,.33,.44),vec3(.91,.99,1.),light);
          gl_FragColor=vec4(distantAir(foam,vPos,dist),1.);
          return;
        }
        if (vWinGlow < -1.5) {
          vec2 flame=vec2(vPos.x+vPos.z,vPos.y-uTime*2.);
          float fire=texture2D(uScroll,flame*vec2(2.2,.76)).a;
          gl_FragColor=vec4(distantAir(vec3(1.,.16+.87*fire,.06),vPos,dist),1.);
          return;
        }
        bool timber = !isRock && vSprig.z == 0.0 && vWinGlow == 0.0 &&
          dye.r > dye.g * 1.12 && dye.r < 0.80;
        if (isRock) {
          // Project across the grain at two angles. Use both channels of
          // the existing wash for pale seams, dark fractures and lichen.
          vec2 p = vec2(vPos.x + vPos.z * 0.53, vPos.y - vPos.z * 0.46);
          vec2 q = vec2(vPos.z - 0.64 * vPos.x, vPos.y + 0.38 * vPos.x);
          vec4 bed = texture2D(uScroll, p * 0.24);
          vec4 chip = texture2D(uScroll, q * 0.82 + 0.09 * bed.ra);
          vec4 grit = texture2D(uScroll, p * 3.1 + 0.17 * chip.ra);
          vec4 fault = texture2D(uScroll, q * 0.23 + 0.037 * bed.ar);
          float close = 1.0 - smoothstep(13.0, 40.0, dist);
          float seam = abs(fault.a - 0.46 + (chip.a - 0.5) * 0.19);
          float split = (1.0 - smoothstep(0.006, 0.05, seam)) * smoothstep(0.26, 0.62, bed.a);
          vec3 facet = dot(facetN, viewDir) < 0.0 ? -facetN : facetN;
          n = normalize(mix(n, facet, 0.095) +
            vec3(chip.a - chip.r, bed.a - fault.a, grit.a - grit.r) * vec3(0.94, 0.3, 0.92) * close);
          float shelf = smoothstep(0.24, 0.82, n.y);
          float grain = 0.74 + 0.22 * bed.a + 0.21 * chip.a + 0.17 * (grit.a - 0.5);
          grain += (chip.b - chip.g) * 0.094 + (grit.b - grit.g) * 0.13 - split * 0.175;
          color = dye * grain * mix(vec3(0.85, 0.91, 0.97), vec3(1.08, 1.07, 1.01), shelf);
          float moss = smoothstep(0.53, 0.80, bed.a * 0.62 + chip.r * 0.38 + grit.g * 0.09);
          color *= mix(vec3(1.0), vec3(0.63, 0.78, 0.56), moss * (0.26 + 0.74 * shelf));
          if (vWinGlow > 0.1) {
            // Split ashlar bond follows the wall, never the water.
            vec2 wall = vec2(dot(vPos.xz, vec2(smoothN.z, -smoothN.x)), vPos.y) * vec2(1.24, 2.92);
            wall.x += floor(wall.y) * 0.51;
            vec2 mortar = abs(fract(wall + 0.044 * (grit.ra - 0.5)) - 0.5);
            float edge = smoothstep(0.436, 0.5, max(mortar.y, mortar.x * 0.965));
            color *= 0.82 + 0.28 * hash21(floor(wall)) - 0.4 * edge;
          }
        } else if (timber) {
          vec2 grain = vec2(vPos.x - vPos.z * 0.8, vPos.y);
          vec4 bark = texture2D(uScroll, grain * vec2(1.72, 0.39));
          color *= 0.77 + 0.40 * bark.a + 0.31 * (bark.b - bark.g);
        } else {
          float paperTex = texture2D(uScroll, (vPos.xy + vPos.z * vec2(0.6, 0.1)) * vec2(0.16, 0.08)).a - 0.5;
          color = dye * (1.0 + paperTex * 0.14);
        }

        vec3 moonDir = normalize(vec3(-0.42, 0.74, -0.52));
        float key = max(0.0, dot(n, moonDir));
        float hemi = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
        float fresnel = pow(1.0 - max(0.0, dot(n, viewDir)), 3.0);

        // Sculptural twilight light + subtle river bounce
        vec3 lightTone = mix(vec3(0.20, 0.32, 0.42), vec3(0.90, 0.96, 0.98), hemi * 0.36 + key * 0.64);
        vec3 waterBounce = vec3(0.05, 0.21, 0.24) * max(0.0, -n.y) * smoothstep(7.0, 0.0, vPos.y) * (isRock ? 0.36 : 0.88);
        lightTone += lightCycle(vec3(.41,.31,.19),vec3(.42,.39,.32),vec3(.51,.23,.11),vec3(.16,.145,.155));
        color = color * lightTone + waterBounce * 0.53;
        if (!isRock && vSprig.z==0. && dye.r>.68 && dye.g>.43 && dye.b<.39) {
          float spec=pow(max(0.,dot(n,normalize(viewDir+vec3(-.35,.82,.45)))),18.);
          color = color * (.76+.22*hemi) + vec3(.89,.68,.32) * (spec*.73+fresnel*.42);
        }
        if (timber) {
          // Soft reflected river light rolls around the sides of the piles.
          float edge = 1.0 - max(0.0, dot(n, viewDir));
          color += vec3(0.056, 0.10, 0.13) * (0.22 + edge) * (1.0 - smoothstep(0.3, 3.4, vPos.y));
        }

        // Backlit layered twilight rim on pine/tree needle clusters + subtle warm under-lantern bounce
        if (vSprig.z > 0.5) {
          float backRim = pow(1.0 - max(0.0, dot(n, viewDir)), 2.2) * smoothstep(0.2, 2.2, vPos.y);
          float topSky = smoothstep(-0.1, 0.85, n.y);
          color += vec3(0.26, 0.46, 0.48) * (backRim * 0.25 + topSky * 0.10 + 0.048);
          // Darken inner shaded leaf undersides for front-to-back crown volume
          color *= 0.82 + 0.26 * hemi;
        }

        // Restrained catchlight edges on bridge arch stones & timber pilings + crisp arch soffit shadow
        bool onBridge = abs(vPos.x + 29.) < 1.4 && abs(vPos.z-35.) < 7.6;
        if (onBridge && n.y < -0.15) {
          color *= 0.44;
        } else if (onBridge && isRock) {
          vec3 bHalf = normalize(moonDir + viewDir);
          float archEdge = pow(max(0.0, dot(n, bHalf)), 22.0) * smoothstep(0.05, 0.65, n.y);
          color += vec3(0.46, 0.58, 0.62) * (archEdge * 0.32 + fresnel * 0.10);
        }
        // Subtle moonlit edge catch on weathered stone ledges & wooden pilings
        if (isRock && dist < 42.0) {
          vec3 rHalf = normalize(moonDir + viewDir);
          float ledgeRim = pow(max(0.0, dot(n, rHalf)), 20.0) * smoothstep(0.35, 0.90, n.y);
          color += vec3(0.44, 0.56, 0.60) * ledgeRim * 0.22;
        }

        // Local coordinates on the galleries. Project along the pitch on
        // the original kiosk tiles. Fade the flute pattern below pixel size.
        bool galleryTile = vSprig.z < -0.5;
        bool isSlateRoof = !isRock && vSprig.z == 0.0 && dye.b > dye.r * 1.05 &&
          dye.g > dye.r * 1.03 && dye.b < 0.55 && n.y > 0.10 && vPos.y > 2.5;
        if (galleryTile || isSlateRoof) {
          vec2 uv = galleryTile ? vSprig.xy :
            vec2((vPos.x * 0.943 - vPos.z * 0.333) * 6.0, (vPos.z * 0.943 + vPos.x * 0.333) * 5.0);
          float visible = 1.0 - smoothstep(0.17, 0.58, fwidth(uv.x));
          float rib = 0.5 + 0.5 * cos(uv.x * 6.283);
          float sheen = rib * rib * rib * visible;
          float overlap = smoothstep(0.84, 1.0, fract(uv.y)) * (1.0 - smoothstep(0.12, 0.48, fwidth(uv.y)));
          color *= 0.8 + (rib - 0.4) * visible * 0.39 - overlap * 0.24;
          color += vec3(0.15, 0.22, 0.25) * (0.10 + 0.23 * key + 0.25 * fresnel) * sheen;
        }
        // Subtle eave under-shadow on architecture walls just beneath overhanging roofs
        if (!isRock && vSprig.z < 0.2 && abs(n.y) < 0.35 && vWinGlow == 0.0 && vPos.y > 1.2) {
          float eaveShade = smoothstep(0.75, 0.96, fract(vPos.y * 0.42));
          color *= 1.0 - 0.24 * eaveShade;
        }

        // Local warm harbor & bridge lighting (skip far mountains for speed)
        if (dist < 78.0) {
          vec3 warm = evalLanternLight(vPos, n, 0.48);
          color *= 1.0 + warm * (isRock ? 1.45 : 1.16);
          color += dye * warm * (isRock ? 0.35 : 0.46);
        }

        bool glbWindowPaper = !isRock && vSprig.z == 0.0 && dye.r > 0.86 && dye.g > 0.68 &&
          dye.b > 0.36 && dye.b < 0.72 && abs(n.y) < 0.35;
        bool glbLantern = vPos.z > -57. && !isRock && vSprig.z == 0.0 && dye.r > 0.85 && dye.g > 0.24 &&
          dye.g < 0.72 && dye.b < 0.38;
        if (!isRock && dye.r > 0.73 && dye.b > 0.51 && dye.r > 1.18 * dye.g && vPos.y < 0.23) {
          color = mix(color, dye, 0.43);
        }
        if (vWinGlow < -0.5) {
          float pulse = 0.96 + 0.04 * sin(uTime * 4.1 + vPos.x * 1.7 + vPos.z);
          float wick = 1.0 - smoothstep(0.06, 0.59, abs(vSprig.y - 0.5));
          float ribs = 0.98 + 0.02 * sin(vSprig.y * 36.0);
          color = mix(vec3(0.92, 0.53, 0.17), vec3(1.11, 0.99, 0.62), wick) * ribs * pulse * (.57+.63*lamp(vPos));
        } else if (vWinGlow > 0.5 || glbWindowPaper) {
          float horiz = abs(n.x) > 0.5 ? vPos.z : vPos.x;
          vec2 uv = vWinGlow > 0.5 ? vSprig.xy : vec2(horiz * 0.7, vPos.y * 0.74);
          vec2 pane = fract(uv);
          float bay = hash21(vec2(floor(uv.x) + 3.0, vWinGlow > 0.5 ? floor(vWinGlow + 0.5) : floor(uv.y)));
          float slat = abs(fract(uv.x * 6.0) - 0.5);
          float bar = min(abs(pane.y - 0.71), abs(pane.y - 0.85));
          float glass = (1.0 - smoothstep(0.37, 0.47, slat)) * smoothstep(0.014, 0.043, bar);
          glass *= smoothstep(0.026, 0.064, min(pane.x, 1.0 - pane.x));
          float pool = 1.0 - smoothstep(0.0, 0.79, length(pane - vec2(0.28 + 0.44 * bay, 0.24)));
          float intensity = smoothstep(0.29, 1.0, bay) * (0.24 + 0.76 * pool);
          vec3 paper = mix(vec3(0.12, 0.18, 0.22), vec3(0.25, 0.21, 0.17), bay);
          paper += vec3(0.81, 0.46, 0.16) * intensity * lamp(vPos);
          paper *= 0.98 - 0.25 * smoothstep(0.76, 1.0, pane.y);
          color = mix(vec3(0.125, 0.078, 0.058) + 0.09 * intensity, paper, glass);
        } else if (glbLantern) {
          float pulse = 0.96 + 0.04 * sin(uTime * 3.8 + vPos.x + vPos.z);
          color = mix(color, dye * vec3(1.3, 1.24, 1.03) * pulse, 0.75);
        }

        // Damp stone and cedar pick up a thin glint at the waterline.
        bool isLotus = !isRock && vPos.y > 0.005 && vPos.y < 0.26 && (dye.g > dye.r * 1.10 || (dye.r > 0.73 && dye.b > 0.51));
        if (vPos.y < 0.44 && vWinGlow >= 0.0 && !isLotus) {
          float waveEdge = (texture2D(uScroll, vPos.xz * 0.42).r - 0.5) * 0.07;
          float wy = vPos.y + waveEdge;
          float wetBand = 1.0 - smoothstep(0.064, 0.28, wy);
          color *= mix(1.0, 0.38, wetBand * 0.84);
          // Glossy wet moonlight & water sheen right along the damp collar
          vec3 wetHalf = normalize(moonDir + viewDir);
          float wetSpec = pow(max(0.0, dot(n, wetHalf)), 28.0) * wetBand;
          color += vec3(0.28, 0.60, 0.64) * (fresnel * 0.28 * wetBand + wetSpec * 0.32);
          float submerge = 1.0 - smoothstep(-0.38, 0.04, wy);
          color = mix(color, vec3(0.06, 0.28, 0.33), submerge * 0.88);
        }

        color = distantAir(color,vPos,dist);
        gl_FragColor = vec4(color + dither(), 1.0);
      }
    `,
  });
  for (const attr of ['stoneTint', 'sprig', 'normal']) worldMat.defaultAttributeValues[attr] = [0, 0, 0];
  worldMat.defaultAttributeValues.windowGlow = [0];

  // 3) Clear Turquoise-Teal Twilight Water Shader (Silky Mirror Reflections + Crisp Oar Ripples + V-Wake + Gold Shimmer)
  const waterMat = new ShaderMaterial({
    uniforms: shared,
    vertexShader: /* glsl */`
      varying vec3 vPos;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPos = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: commonGlsl + /* glsl */`
      uniform sampler2D uMirror;
      uniform vec2 uResolution;
      uniform vec3 uBoatPos;
      uniform vec2 uBoatAxis;
      uniform vec4 uOarBounds;
      uniform float uBoatSpeed;
      uniform vec3 uOarEvents[8];
      uniform vec3 uOarImpact[8];
      uniform vec3 uBladeR, uBladeL;
      uniform vec2 uBladeAxisR, uBladeAxisL;
      uniform vec2 uBladeSub;
      varying vec3 vPos;

      void bladeWaves(vec2 p, inout float wx, inout float wz, inout float rippleCrest,
                      inout float rippleTrough, inout float meniscus, inout float oarSpray,
                      inout float subBladeShade) {
        if (p.x < uOarBounds.x || p.y < uOarBounds.y ||
            p.x > uOarBounds.z || p.y > uOarBounds.w) return;
        float fineN1 = texture2D(uScroll, p * 3.2 + vec2(uTime * 0.16, -uTime * 0.12)).r;
        float fineN2 = texture2D(uScroll, p * 7.4 - vec2(uTime * 0.24, uTime * 0.18)).a;
        float speck = smoothstep(0.44, 0.78, fineN1 * 0.50 + fineN2 * 0.50);

        for (int b = 0; b < 2; b++) {
          vec3 bl = b == 0 ? uBladeR : uBladeL;
          vec2 ax = b == 0 ? uBladeAxisR : uBladeAxisL;
          float subDepth = b == 0 ? uBladeSub.x : uBladeSub.y;
          if (subDepth > 0.05) {
            vec2 dp = p - bl.xz;
            // Local coordinates aligned to exact blade cut: along = outward along blade, aft = push direction sternward!
            float along = dot(dp, ax);
            // Anchor shear to the current heading through both turns.
            vec2 pushDir = normalize(vec2(-ax.y * (b == 0 ? 1.0 : -1.0), ax.x * (b == 0 ? 1.0 : -1.0)));
            if (dot(pushDir, uBoatAxis.yx) < 0.0) pushDir = -pushDir;
            float aft = dot(dp, pushDir);

            // (1) Translucent shallow-emerald bleed of the submerged lower half of the blade (along in [0..0.34m])
            if (along > -0.04 && along < 0.38 && abs(aft) < 0.14) {
              float bladeW = 0.095 * smoothstep(0.36, 0.04, along);
              float inBlade = (1.0 - smoothstep(bladeW * 0.55, bladeW, abs(aft))) * smoothstep(-0.02, 0.04, along) * exp(-along * 4.5);
              subBladeShade += inBlade * subDepth;
            }

            // (2) Short, irregular, narrow luminous meniscus ridge hugging exact wood-water cut line!
            float jitter = (fineN1 - 0.5) * 0.045 + (fineN2 - 0.5) * 0.025;
            if (abs(along) < 0.26 && abs(aft) < 0.22) {
              float ridgeLine = exp(-pow((aft - jitter) / 0.032, 2.0)) * exp(-pow((along - 0.04) / 0.135, 2.0));
              float breakUp = 0.55 + 0.45 * smoothstep(0.28, 0.78, fineN2);
              meniscus += ridgeLine * breakUp * (0.65 + 0.35 * subDepth);
            }

            // (3) Directional broken spray plume & strong reflection-twisting normal shear behind pushing blade!
            if (aft > -0.08 && aft < 1.28 && abs(along) < 0.65) {
              float across=(along-.12*aft-jitter*3.)/(.17+.18*aft);
              float plumeEnv = smoothstep(-.07,.08,aft)*(1.-smoothstep(.12,1.28,aft))*exp(-across*across);
              oarSpray += plumeEnv * (.38+.81*speck) * subDepth * 1.32;
              // Strong directional normal distortion visibly twists & fractures reflections behind the blade!
              float shear = sin(aft * 24.0 - uTime * 9.0 + fineN1 * 4.0) * plumeEnv * subDepth;
              wx += (pushDir.x * 0.52 + ax.x * 0.22) * shear;
              wz += (pushDir.y * 0.52 + ax.y * 0.22) * shear;
              rippleCrest += max(0.0, shear) * 0.72;
              rippleTrough += max(0.0, -shear) * 0.68;
            }
          }
        }

        // (4) World-anchored directional afterglow wave strands (legible over dark tree reflections, ZERO big white circles!)
        for (int i = 0; i < 8; i++) {
          float age = uTime - uOarEvents[i].z;
          float kind = uOarImpact[i].x;
          if (age >= 0.0 && age < 2.2) {
            vec2 dp = p - uOarEvents[i].xy;
            float r = length(dp);
            if (r < 1.55) {
              // Break circles asymmetrically into wispy organic wave strands (never a closed 360-deg neon ring!)
              float ang = atan(dp.y, dp.x);
              float strandMask = smoothstep(0.18, 0.82, 0.5 + 0.5 * sin(ang * 2.0 + float(i) * 1.9 + fineN1 * 3.8))
                               * smoothstep(0.15, 0.78, 0.5 + 0.5 * cos(ang * 3.0 - fineN2 * 4.2));
              if (kind < 0.5) {
                // Kind 0: First touch — tight broken meniscus ripple expanding gently
                float front = r - (0.06 + age * 0.44) + (fineN1 - 0.5) * 0.07;
                float env = exp(-front * front * 34.0) * (1.0 - smoothstep(0.12, 1.85, age)) * smoothstep(0.0, 0.03, age);
                float slope = cos(front * 22.0) * env * (0.35 + 0.65 * strandMask);
                rippleCrest += max(0.0, slope) * 0.85;
                rippleTrough += max(0.0, -slope) * 0.78;
                if (r > 0.02) {
                  vec2 dir = dp / r;
                  wx += dir.x * slope * 0.42;
                  wz += dir.y * slope * 0.42;
                }
                float impactFade = 1.0 - smoothstep(0.02, 0.48, age);
                oarSpray += exp(-r * r * 34.0) * speck * impactFade * 0.58;
              } else if (kind < 1.5) {
                // Kind 1: Submerged drive trail — directional fragmented spray flecks + warped reflection eddies
                float fade = 1.0 - smoothstep(0.06, 1.35, age);
                // Keep each broken tail on its own course as the skiff turns.
                vec2 aft=uOarImpact[i].yz;
                float along=dot(dp,aft);
                float across=dot(dp,vec2(aft.y,-aft.x))+(fineN1-.5)*.20;
                float spread = 0.18 + age * 0.30;
                float patchMask = exp(-across*across/(spread*spread)-2.9*(along-.32)*(along-.32));
                float waveArc = exp(-pow((r - spread * 0.92 + (fineN1 - 0.5) * 0.06) / 0.055, 2.0)) * strandMask;
                oarSpray += patchMask * (.3+1.12*speck) * (.66+.6*strandMask) * fade;
                rippleCrest += waveArc * fade * 0.76;
                rippleTrough += exp(-pow((r - spread * 1.12) / 0.06, 2.0)) * strandMask * fade * 0.62;
                if (r > 0.02) {
                  vec2 dir = dp / r;
                  wx += dir.x * (patchMask * 0.34 + waveArc * 0.38) * fade;
                  wz += dir.y * (patchMask * 0.34 + waveArc * 0.38) * fade;
                }
              } else {
                // Kind 2: Lift exit — several crisp, fading, water-colored afterglow strands at fixed world spot!
                float fade = 1.0 - smoothstep(0.12, 1.95, age);
                float front1 = r - (0.09 + age * 0.46) + (fineN1 - 0.5) * 0.065;
                float front2 = r - (0.04 + age * 0.29) + (fineN2 - 0.5) * 0.055;
                float s1 = exp(-front1 * front1 * 38.0) * strandMask;
                float s2 = exp(-front2 * front2 * 44.0) * (1.0 - strandMask * 0.45) * smoothstep(0.22, 0.80, fineN1);
                float combined = (s1 + s2 * 0.78) * fade;
                rippleCrest += combined * 0.96;
                rippleTrough += exp(-pow((front1 + 0.065) / 0.055, 2.0)) * strandMask * fade * 0.72;
                float dripFade = 1.0 - smoothstep(0.02, 0.36, age);
                oarSpray += exp(-r * r * 42.0) * speck * dripFade * 0.36;
                if (r > 0.02) {
                  vec2 dir = dp / r;
                  wx += dir.x * combined * 0.46;
                  wz += dir.y * combined * 0.46;
                }
              }
            }
          }
        }
      }

      float waveHeight(vec2 p) {
        vec2 p1 = mat2(.22,.035,-.051,.42) * p + vec2(uTime * 0.018, -uTime * 0.045);
        vec2 p2 = mat2(.53,-.15,.13,.89) * p + vec2(-uTime * 0.028, uTime * 0.034);
        float a = texture2D(uScroll, p1).a - 0.5;
        float b = texture2D(uScroll, p2).r - 0.5;
        float c = sin(p.y * 3.1 + p.x * 1.1 - uTime * 1.6) * 0.14;
        return a * 0.55 + b * 0.30 + c * 0.22;
      }

      void main() {
        vec2 p = vPos.xz;
        vec3 toEye = cameraPosition - vPos;
        float dist = length(toEye);
        vec3 viewDir = toEye / max(dist, 0.001);

        float w = waveHeight(p);
        float wx = waveHeight(p + vec2(0.18, 0.0)) - w;
        float wz = waveHeight(p + vec2(0.0, 0.18)) - w;

        // Boat-relative coordinates for hull contact shadow & V-shaped bow wave
        vec2 rel = p - uBoatPos.xz;
        float ch = uBoatAxis.x, sh = uBoatAxis.y;
        vec2 local = vec2(rel.x * ch - rel.y * sh, rel.x * sh + rel.y * ch);
        float hullMask = length(local * vec2(1.18, 0.42));
        float hullShade = 0.52 + 0.48 * smoothstep(0.54, 1.38, hullMask);

        float behindBow = local.y + 2.38;
        float wakeFoam = 0.0;
        if (behindBow > 0.0 && behindBow < 13.0 && abs(local.x) < 6.0) {
          vec2 churn = texture2D(uScroll,p*.46+vec2(0.,uTime*.22)).ra;
          float spread=abs(local.x)-(.28+behindBow*.28)+(churn.x-.5)*.42;
          float vWave=exp(-spread*spread*6.)*smoothstep(0.,.85,behindBow)*(1.-smoothstep(2.,7.,behindBow));
          wakeFoam += vWave*(.14+.55*smoothstep(.37,.84,churn.y))*uBoatSpeed;
          float stern=smoothstep(1.9,3.,local.y)*(1.-smoothstep(3.,6.,local.y));
          wakeFoam += stern * exp(-local.x*local.x*1.3) * smoothstep(.4,.86,churn.y) * uBoatSpeed*.7;
          wx += sign(local.x) * vWave * 0.11 * uBoatSpeed;
        }
        float hullLap = smoothstep(0.76, 0.96, hullMask) * (1.0 - smoothstep(1.04, 2.15, hullMask))
          * smoothstep(0.60, 0.96, sin(hullMask * 20.0 - uTime * 3.2 + w * 2.8));
        wakeFoam += hullLap * 0.14;

        // Five-part fluid force expression — ZERO white neon rings, ZERO chasing lifted oar!
        //  (1) Submerged underwater blade tint (water genuinely eats & cyan-tints the submerged lower half of the blade!)
        //  (2) Short, irregular, narrow luminous meniscus ridge right along the exact wood-water cut line
        //  (3) Directional broken spray + strong reflection-warping normal shear aft of the pushing blade
        //  (4) Clearly readable, world-anchored, broken jade-cyan afterglow wave strands (legible even on dark tree shadows!)
        float rippleCrest = 0.0;
        float rippleTrough = 0.0;
        float meniscus = 0.0;
        float oarSpray = 0.0;
        float subBladeShade = 0.0;
        bladeWaves(p, wx, wz, rippleCrest, rippleTrough, meniscus, oarSpray, subBladeShade);

        // Silky wave-distorted planar mirror reflection (smooth & readable like Ref Images 1, 3 & 4!)
        vec2 uv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
        float distCalm = mix(0.65, 1.0, smoothstep(5.0, 26.0, dist));
        vec2 distort = vec2(wx * 0.036 + w * 0.008, wz * 0.052 + w * 0.014) * distCalm;
        vec2 sampleUv = clamp(uv + distort, vec2(0.004), vec2(0.996));
        vec3 reflected = texture2D(uMirror, sampleUv).rgb;

        // Clear turquoise-teal water body (Ref Image 4 clarity + Ref Image 1 twilight richness!)
        float nearClear = smoothstep(46.0, 4.0, dist);
        vec3 deepTeal = vec3(0.070, 0.255, 0.305);
        vec3 clearJade = vec3(0.130, 0.460, 0.475);
        vec3 waterBody = mix(deepTeal, clearJade, nearClear * 0.66 + clamp(w + 0.5, 0.0, 1.0) * 0.24);

        float ndv = clamp(viewDir.y + w * 0.06, 0.03, 1.0);
        float fresnel = clamp(0.18 + 0.74 * pow(1.0 - ndv, 2.25), 0.18, 0.88);
        waterBody *= lightCycle(vec3(1.44,1.1,1.),vec3(1.05,1.22,1.2),vec3(1.5,.94,.86),vec3(.73,.68,.78));
        vec3 color = mix(waterBody, reflected, fresnel);
        color += air() * smoothstep(.12,.37,w+wx*.5)*.14*(1.-uLift);

        // Principle 1: Deep, smooth arch shadow on water merging with the bridge soffit above
        float archZ = 1.0 - smoothstep(0.9, 5.2, abs(p.x + 29.0));
        float archX = 1.0 - smoothstep(3.5, 11.5, abs(p.y-35.));
        float archBand = archZ * (0.45 + 0.55 * archX);
        color *= 1.0 - 0.50 * archBand;
        color *= hullShade;

        // Warm golden lantern water shimmer (soft elongated ribbons)
        vec3 waterN = normalize(vec3(-wx * 2.2, 1.0, -wz * 2.2));
        vec3 bowDir = normalize(uBowLamp - vPos);
        float bowDist2 = dot(uBowLamp - vPos, uBowLamp - vPos);
        vec3 bowHalf = normalize(bowDir + viewDir);
        float bowGlint = pow(max(0.0, dot(waterN, bowHalf)), 32.0) / (0.65 + 0.35 * bowDist2);
        color += vec3(1.0, 0.72, 0.30) * bowGlint * (.72+.72*lamp(vPos));

        vec2 viewHoriz = normalize(toEye.xz);
        float ribbonMask = smoothstep(-0.06, 0.24, w + wx * 1.2);
        float poolMask = 0.45 + 0.55 * abs(w);
        for (int i = 0; i < 6; i++) {
          vec3 lp = uHarborLights[i];
          vec2 toL = lp.xz - p;
          float d2 = dot(toL, toL);
          float align = max(0.0, dot(normalize(toL), -viewHoriz));
          float ribbon = pow(align, 28.0) * exp(-sqrt(d2) * 0.080) * ribbonMask * (1.-uLift);
          float pool = exp(-d2 * 0.060) * poolMask;
          color += vec3(1.0, 0.74, 0.32) * (ribbon * 0.72 + pool * 0.20)*lamp(lp);
        }

        // Underwater submerged blade shallow-teal silhouette (water visibly eats & cyan-tints the submerged lower half!)
        color = mix(color, vec3(0.055, 0.235, 0.248), clamp(subBladeShade * 0.62, 0.0, 0.62));

        // Readable twilight-jade ripple strands (legible even against dark pine reflections, ZERO neon white circles!)
        vec3 crestTint = mix(vec3(0.36, 0.68, 0.70), vec3(0.56, 0.80, 0.79), clamp(ndv + 0.22, 0.0, 1.0));
        vec3 troughTint = vec3(0.032, 0.130, 0.168);
        color = mix(color, troughTint, clamp(rippleTrough * 0.58, 0.0, 0.52));
        color = mix(color, crestTint, clamp(rippleCrest * 0.56, 0.0, 0.56));

        // Short, irregular narrow bright meniscus ridge right along wood-water cut line
        vec3 meniscusCol = mix(vec3(0.68, 0.90, 0.88), vec3(0.96, 0.88, 0.68), clamp(1.0 / (0.85 + 0.25 * bowDist2), 0.0, 0.58));
        color = mix(color, meniscusCol, clamp(meniscus * 0.72, 0.0, 0.72));

        // Directional broken micro-spray flecks (softly capped <= 0.56, never solid white circle!)
        float foam = clamp(wakeFoam * 0.67 + oarSpray * 0.62, 0.0, 0.56);
        vec3 foamTint = mix(vec3(0.58, 0.80, 0.80), vec3(0.86, 0.78, 0.60), clamp(1.0 / (0.85 + 0.22 * bowDist2), 0.0, 0.52));
        color = mix(color, foamTint, foam);
        // Just the crests of the blade eddies catch sky light. A lifted
        // blade leaves these highlights at the point where it left the water.
        color+=vec3(.27,.35,.37)*smoothstep(.26,1.18,oarSpray);

        float moonSpark = smoothstep(0.24, 0.42, w + wz * 0.6) * smoothstep(5.0, 32.0, dist) * (1.0 - archBand * 0.8);
        color += vec3(0.45, 0.72, 0.78) * moonSpark * 0.14;

        // Match the disk in the sky. Break the path of moonlight with
        // the same surface slopes that move the reflected silhouettes.
        vec3 reflection=reflect(-viewDir,normalize(vec3(wx*.72,1.,wz*.61)));
        vec3 lunar=normalize(vec3(-.093,.312,-1.));
        vec3 delta=(reflection-lunar)*vec3(1.,.46,1.);
        float moon=exp(-dot(delta,delta)*183.)*smoothstep(2.28,2.96,uHour);
        color+=vec3(.74,.93,1.18)*moon*(.82+1.2*w);
        color = distantAir(color, vPos, dist);
        gl_FragColor = vec4(color + dither(), 1.0);
      }
    `,
  });

  // 4) Clear Twilight Indigo Sky Dome (DoubleSide so Y-mirrored reflection never culls!)
  const skyMat = new ShaderMaterial({
    uniforms: shared,
    side: DoubleSide,
    depthWrite: false,
    vertexShader: /* glsl */`
      uniform float uReflection;
      varying vec3 vDir;
      void main() {
        vec3 p = position;
        vDir = normalize(p);
        // Reflect the sky direction about the eye, not the height of
        // the entire sphere. The latter clips the portrait crane shot.
        vec3 worldPos = cameraPosition + vec3(p.x,p.y*uReflection,p.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: commonGlsl + /* glsl */`
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = clamp(d.y, -0.1, 1.0);
        vec3 zenith = lightCycle(vec3(.33,.6,.72),vec3(.12,.52,.7),vec3(.35,.35,.54),vec3(.06,.10,.22));
        vec3 midSky = lightCycle(vec3(.69,.81,.85),vec3(.43,.77,.86),vec3(.93,.47,.29),vec3(.10,.23,.41));
        vec3 horizon = air();
        vec3 sky = mix(horizon, midSky, smoothstep(0.005, 0.31, y));
        sky = mix(sky, zenith, smoothstep(0.19, 0.76, y));

        float ahead = max(0.0, -d.z);
        float glowBand = exp(-abs(y - 0.055) * 8.2) * (0.45 + 0.55 * pow(ahead, 1.6));
        sky += vec3(0.24, 0.22, 0.18) * glowBand * 0.65;

        vec2 cUv = vec2(atan(d.x, -d.z) * 0.42 + uTime * 0.0025, y * 2.2);
        float c1 = texture2D(uScroll, cUv).a;
        float c2 = texture2D(uScroll, cUv * 2.1 - vec2(uTime * 0.003, 0.0)).r;
        float cloud = smoothstep(0.42, 0.78, c1 * 0.62 + c2 * 0.38) * smoothstep(0.03, 0.20, y) * (1.0 - smoothstep(0.55, 0.85, y));
        vec3 cloudCol = mix(vec3(0.24, 0.36, 0.46), vec3(0.48, 0.44, 0.44), glowBand);
        sky = mix(sky, cloudCol, cloud * 0.34);

        vec3 moonDir = normalize(lightCycle(vec3(.93,.24,-.19),vec3(.24,.87,-.82),vec3(-.91,.24,-.34),vec3(-.093,.312,-1.)));
        float mDist = length(d - moonDir);
        sky += vec3(0.62, 0.80, 0.88) * (0.38 * exp(-mDist * 10.0) + 0.06 * exp(-mDist * 2.4));
        float disk = 1.0 - smoothstep(0.027, 0.030, mDist);
        sky = mix(sky, vec3(0.96, 0.96, 0.88), disk * 0.92);

        if (y > 0.22 && uHour>2.) {
          vec2 sf = d.xz / (y + 0.15) * 42.0;
          float st = hash21(floor(sf));
          float pt = 1.0 - smoothstep(0.04, 0.16, length(fract(sf) - 0.5));
          sky += vec3(0.85, 0.92, 1.0) * step(0.992, st) * pt * smoothstep(0.22, 0.52, y) * (uHour-2.) * 0.55;
        }

        gl_FragColor = vec4(sky + dither(), 1.0);
      }
    `,
  });

  // 5) Soft Warm Harbor Lantern Glow Halo Billboards
  const harborHaloMat = new ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    vertexShader: /* glsl */`
      uniform float uReflection;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        #ifdef USE_INSTANCING
          vec4 center = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float size = length((modelMatrix * instanceMatrix)[0].xyz);
          vPhase = instanceMatrix[3].x * 1.3 + instanceMatrix[3].z * 0.7;
        #else
          vec4 center = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float size = length(modelMatrix[0].xyz);
          vPhase = 0.0;
        #endif
        center.y *= uReflection;
        vec4 viewPos = viewMatrix * center;
        viewPos.xy += position.xy * size;
        gl_Position = projectionMatrix * viewPos;
        vUv = position.xy;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime, uHour;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        float r = length(vUv) * 2.0;
        if (r > 1.0) discard;
        float core = exp(-r * r * 6.5);
        float aura = (1.0 - r) * (1.0 - r);
        float flick = 0.92 + 0.08 * sin(uTime * 3.6 + vPhase);
        vec3 col = mix(vec3(1.0, 0.36, 0.09), vec3(1.0, 0.62, 0.24), core);
        gl_FragColor = vec4(col, (core * 0.46 + aura * 0.21) * flick * (.27+.84*smoothstep(1.3,2.4,uHour)));
      }
    `,
  });

  // 6) Lantern motes and spray where the two falls strike the pool.
  const moteMat = new ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uTime, uReflection;
      uniform vec2 uResolution;
      attribute float aPhase;
      varying float vAlpha, vSpray;
      void main() {
        vec3 p = position;
        vSpray=step(aPhase,-.1);
        if(vSpray>.5){
          float age=fract(.65*uTime+aPhase);
          p.x+=sin(47.*aPhase)*age*1.8;
          p.y+=age*(1.2+.64*sin(36.*aPhase));
          p.z+=age*1.35;
          vec4 eye=viewMatrix*vec4(p,1.);
          gl_Position=projectionMatrix*eye;
          bool drop=aPhase< -1.65;
          gl_PointSize=clamp(projectionMatrix[1][1]*uResolution.y*(drop?.073:.84)*(1.+age)/max(1.,-eye.z),2.,116.);
          vAlpha=(drop?.95:.19)*sin(age*3.14159);
          return;
        }
        p.x += sin(uTime * 0.45 + aPhase * 6.28) * 0.85;
        p.y += sin(uTime * 0.62 + aPhase * 9.1) * 0.35;
        p.z += cos(uTime * 0.38 + aPhase * 5.4) * 0.75;
        p.y *= uReflection;
        vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(24.0 / max(1.0, -mv.z), 1.5, 5.2);
        vAlpha = (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 2.1 + aPhase * 12.0))) * step(0.0, uReflection);
      }
    `,
    fragmentShader: /* glsl */`
      varying float vAlpha, vSpray;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float g = (1.0 - d) * (1.0 - d);
        gl_FragColor = vec4(mix(vec3(1.,.8,.42),vec3(.71,.91,1.),vSpray),g*vAlpha*.62);
      }
    `,
  });

  return {
    shared,
    hullMat,
    worldMat,
    waterMat,
    skyMat,
    harborHaloMat,
    moteMat,
    dispose() {
      hullMat.dispose();
      worldMat.dispose();
      waterMat.dispose();
      skyMat.dispose();
      harborHaloMat.dispose();
      moteMat.dispose();
    },
  };
}
