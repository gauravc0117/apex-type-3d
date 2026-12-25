import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Racer, Vehicle, AIDifficulty, GraphicsQuality, ThemeMode } from '../../types/game';
import { VEHICLES } from '../../data/vehicles';
import { buildCarMesh, updateCarDynamics } from './CarMesh';
import { loadExternalCarModel } from './externalCarModels';
import {
  createAsphaltNormalTexture,
  createAsphaltRoughnessTexture,
  createCatchFenceTexture,
  createCheckeredTexture,
  createContactShadowTexture,
  createDayCloudsGroup,
  createDayEnvTexture,
  createDaySkyDome,
  createDistanceMarkerTexture,
  createGlowSpriteTexture,
  createGrandstandTexture,
  createGrassTexture,
  createGravelTexture,
  createMoodyCloudsGroup,
  createMoodyDaylightEnvTexture,
  createMoodyDaylightSkyDome,
  createRaceAsphaltTexture,
  createRaceCurbTexture,
  createSunGlowSpriteTexture,
  createTrackBannerTexture,
} from './studioAssets';
import { audio } from '../../utils/audio';
import {
  calculateAITargetKmh,
  KMH_TO_WORLD_UNITS,
  MIN_PLAYER_KMH,
} from '../../utils/racePhysics';

interface RaceCanvasProps {
  raceId: number;
  playerVehicle: Vehicle;
  racers: Racer[];
  trackLength?: number;
  difficulty: AIDifficulty;
  graphicsQuality: GraphicsQuality;
  themeMode?: ThemeMode;
  isRaceActive: boolean;
  lastKeyTime: number;
  boostPulse: { id: number; surgeKmh: number } | null;
  multiplayerSynced?: boolean;
  onLocalProgress?: (stats: { distance: number; speed: number; wpm: number }) => void;
  onUpdateRacers: (updated: Racer[]) => void;
  onRaceFinish: (finalRacers: Racer[]) => void;
}

const LANE_X = [-6.4, -3.2, 0, 3.2, 6.4];
const DEFAULT_TRACK_LENGTH = 500;
const MAX_TRAIL_PARTICLES = 180;

function addCircuitGantry(
  scene: THREE.Scene,
  disposables: Array<{ dispose: () => void }>,
  zPos: number,
  accentHex: number,
  isDay: boolean,
  isStartGantry = false,
) {
  const steelMat = new THREE.MeshStandardMaterial({
    color: isDay ? 0x334155 : 0x1a202c,
    metalness: 0.78,
    roughness: 0.32,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    metalness: 0.3,
    roughness: 0.38,
  });
  const pillarGeo = new THREE.BoxGeometry(0.68, 7.0, 0.68);
  const subPillarGeo = new THREE.BoxGeometry(0.32, 7.0, 0.32);
  [-10.6, 10.6].forEach((x) => {
    const p = new THREE.Mesh(pillarGeo, steelMat);
    p.position.set(x, 3.5, zPos);
    p.castShadow = true;
    scene.add(p);

    const sub = new THREE.Mesh(subPillarGeo, steelMat);
    sub.position.set(x > 0 ? x + 0.75 : x - 0.75, 3.5, zPos);
    scene.add(sub);
  });

  const beamGeo = new THREE.BoxGeometry(22.6, 1.32, 0.95);
  const beam = new THREE.Mesh(beamGeo, steelMat);
  beam.position.set(0, 6.4, zPos);
  beam.castShadow = true;
  scene.add(beam);

  const stripeGeo = new THREE.BoxGeometry(20.4, 0.28, 1.02);
  const stripe = new THREE.Mesh(stripeGeo, accentMat);
  stripe.position.set(0, 6.55, zPos);
  scene.add(stripe);

  disposables.push(steelMat, accentMat, pillarGeo, subPillarGeo, beamGeo, stripeGeo);

  if (isStartGantry) {
    const podGeo = new THREE.BoxGeometry(4.6, 0.64, 0.35);
    const podMat = new THREE.MeshStandardMaterial({ color: 0x0b0e14, metalness: 0.5, roughness: 0.4 });
    const pod = new THREE.Mesh(podGeo, podMat);
    pod.position.set(0, 5.42, zPos - 0.42);
    scene.add(pod);

    const bulbGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.08, 16);
    bulbGeo.rotateX(Math.PI / 2);
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.24, 0.18) });
    for (let i = -2; i <= 2; i++) {
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(i * 0.82, 5.42, zPos - 0.6);
      scene.add(bulb);
    }
    disposables.push(podGeo, podMat, bulbGeo, bulbMat);
  }
}

export const RaceCanvas: React.FC<RaceCanvasProps> = ({
  raceId,
  playerVehicle,
  racers: racersProp,
  trackLength = DEFAULT_TRACK_LENGTH,
  difficulty,
  graphicsQuality,
  themeMode = 'night',
  isRaceActive,
  lastKeyTime,
  boostPulse,
  multiplayerSynced = false,
  onLocalProgress,
  onUpdateRacers,
  onRaceFinish,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const racersRef = useRef<Racer[]>(racersProp.map((r) => ({ ...r })));
  const externalTargetsRef = useRef<
    Map<string, { distance: number; speed: number; wpm: number; finished: boolean; finishTime: number | null }>
  >(new Map());
  const isRaceActiveRef = useRef<boolean>(isRaceActive);
  const finishedRef = useRef<boolean>(false);
  const lastKeyTimeRef = useRef<number>(lastKeyTime);
  const activeSurgeRef = useRef<number>(0);
  const onUpdateRacersRef = useRef(onUpdateRacers);
  const onRaceFinishRef = useRef(onRaceFinish);
  const onLocalProgressRef = useRef(onLocalProgress);

  useEffect(() => {
    onUpdateRacersRef.current = onUpdateRacers;
  }, [onUpdateRacers]);

  useEffect(() => {
    onRaceFinishRef.current = onRaceFinish;
  }, [onRaceFinish]);

  useEffect(() => {
    onLocalProgressRef.current = onLocalProgress;
  }, [onLocalProgress]);

  useEffect(() => {
    isRaceActiveRef.current = isRaceActive;
  }, [isRaceActive]);

  useEffect(() => {
    lastKeyTimeRef.current = lastKeyTime;
  }, [lastKeyTime]);

  useEffect(() => {
    if (boostPulse && boostPulse.surgeKmh > 0) {
      activeSurgeRef.current = boostPulse.surgeKmh;
    }
  }, [boostPulse]);

  useEffect(() => {
    racersProp.forEach((incoming) => {
      const live = racersRef.current.find((r) => r.id === incoming.id);
      if (live && incoming.isPlayer) {
        live.targetSpeed = incoming.targetSpeed;
        live.wpm = incoming.wpm;
      } else if (multiplayerSynced && !incoming.isPlayer) {
        externalTargetsRef.current.set(incoming.id, {
          distance: incoming.distance,
          speed: incoming.speed,
          wpm: incoming.wpm,
          finished: incoming.finished,
          finishTime: incoming.finishTime,
        });
      }
    });
  }, [racersProp, multiplayerSynced]);

  useEffect(() => {
    finishedRef.current = false;
    activeSurgeRef.current = 0;
    externalTargetsRef.current.clear();
    racersRef.current = racersProp.map((r) => ({ ...r }));
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [raceId]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    const isDay = themeMode === 'day';

    // 1. Scene & Atmospheric Depth Fog (Moody Daylight Contrast vs Bright Day)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isDay ? 0x8ec5fc : 0x364966);
    scene.fog = new THREE.FogExp2(
      isDay ? 0xc2dcf8 : 0x4b5c73,
      graphicsQuality === 'low' ? 0.0028 : 0.0018,
    );

    // 2. Low, Close Third-Person Chase Camera
    const camera = new THREE.PerspectiveCamera(54, width / height, 0.1, 1000);
    camera.position.set(0, 1.84, -4.65);

    // 3. Renderer with ACES Filmic Tone Mapping, Soft Shadows & Depth-Aware SSAO + Speed Composite
    const renderer = new THREE.WebGLRenderer({
      antialias: graphicsQuality !== 'low',
      powerPreference: 'high-performance',
    });
    const useSpeedPostPass = graphicsQuality !== 'low';
    const dpr = Math.min(window.devicePixelRatio || 1, graphicsQuality === 'high' ? 2 : 1.35);
    const enableSSAO = graphicsQuality !== 'low';

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    // Tone mapping & sRGB output happen once inside postMat when useSpeedPostPass is active
    renderer.toneMapping = useSpeedPostPass ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isDay ? 1.0 : 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const ssaoData = enableSSAO ? createSSAO(width, height, dpr) : null;

    // 4. Baked Static Environment Map + Depth-Aware SSAO & Filmic Speed Blur Composite
    const envTex = isDay ? createDayEnvTexture(renderer) : createMoodyDaylightEnvTexture(renderer);
    scene.environment = envTex;

    const disposables: Array<{ dispose: () => void }> = [envTex];

    let postTarget: THREE.WebGLRenderTarget | null = null;
    let postScene: THREE.Scene | null = null;
    let postCam: THREE.OrthographicCamera | null = null;
    let postMat: THREE.ShaderMaterial | null = null;
    if (useSpeedPostPass) {
      const rtW = Math.max(1, Math.floor(width * dpr));
      const rtH = Math.max(1, Math.floor(height * dpr));
      const sceneDepthTex = new THREE.DepthTexture(rtW, rtH, THREE.UnsignedIntType);
      sceneDepthTex.format = THREE.DepthFormat;
      sceneDepthTex.minFilter = THREE.NearestFilter;
      sceneDepthTex.magFilter = THREE.NearestFilter;

      postTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
        type: THREE.HalfFloatType,
        depthBuffer: true,
        depthTexture: sceneDepthTex,
        samples: 0,
      });
      postScene = new THREE.Scene();
      postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const postGeo = new THREE.PlaneGeometry(2, 2);
      postMat = new THREE.ShaderMaterial({
        uniforms: {
          uSceneTex: { value: postTarget.texture },
          uSSAOTex: { value: ssaoData ? ssaoData.ssaoRenderTarget.texture : null },
          uHasSSAO: { value: ssaoData ? 1.0 : 0.0 },
          uTexelSize: { value: new THREE.Vector2(1 / rtW, 1 / rtH) },
          uExposure: { value: isDay ? 1.02 : 1.08 },
          uSpeedBlur: { value: 0.0 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D uSceneTex;
          uniform sampler2D uSSAOTex;
          uniform float uHasSSAO;
          uniform vec2 uTexelSize;
          uniform float uExposure;
          uniform float uSpeedBlur;
          varying vec2 vUv;

          vec3 acesFilmic(vec3 x) {
            float a = 2.51;
            float b = 0.03;
            float c = 2.43;
            float d = 0.59;
            float e = 0.14;
            return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
          }

          float luma(vec3 c) {
            return dot(c, vec3(0.299, 0.587, 0.114));
          }

          void main() {
            vec2 toEdge = vUv - 0.5;
            float dist = length(toEdge);
            float edgeMask = smoothstep(0.32, 0.74, dist);
            float blurAmt = uSpeedBlur * edgeMask;

            vec3 col = texture2D(uSceneTex, vUv).rgb;

            // Fast edge-aware anti-aliasing across high-contrast edges
            vec3 nCol = texture2D(uSceneTex, clamp(vUv + vec2(0.0, uTexelSize.y), 0.001, 0.999)).rgb;
            vec3 sCol = texture2D(uSceneTex, clamp(vUv - vec2(0.0, uTexelSize.y), 0.001, 0.999)).rgb;
            vec3 eCol = texture2D(uSceneTex, clamp(vUv + vec2(uTexelSize.x, 0.0), 0.001, 0.999)).rgb;
            vec3 wCol = texture2D(uSceneTex, clamp(vUv - vec2(uTexelSize.x, 0.0), 0.001, 0.999)).rgb;
            float lCenter = luma(col);
            float lMin = min(lCenter, min(min(luma(nCol), luma(sCol)), min(luma(eCol), luma(wCol))));
            float lMax = max(lCenter, max(max(luma(nCol), luma(sCol)), max(luma(eCol), luma(wCol))));
            float edgeContrast = lMax - lMin;
            if (edgeContrast > 0.08) {
              vec3 avgNeighbors = (nCol + sCol + eCol + wCol) * 0.25;
              col = mix(col, avgNeighbors, clamp((edgeContrast - 0.08) * 1.1, 0.0, 0.42));
            }

            if (blurAmt > 0.0005) {
              vec2 stepUv = toEdge * blurAmt;
              float chroma = edgeMask * (uSpeedBlur / 0.022) * 0.0022;
              vec3 c1 = texture2D(uSceneTex, clamp(vUv - stepUv * 0.35, 0.001, 0.999)).rgb;
              vec3 c2 = texture2D(uSceneTex, clamp(vUv - stepUv * 0.70, 0.001, 0.999)).rgb;
              vec3 c3 = texture2D(uSceneTex, clamp(vUv - stepUv * 1.05, 0.001, 0.999)).rgb;
              vec3 c4 = texture2D(uSceneTex, clamp(vUv - stepUv * 1.40, 0.001, 0.999)).rgb;
              col = col * 0.36 + c1 * 0.24 + c2 * 0.18 + c3 * 0.13 + c4 * 0.09;
              if (chroma > 0.0001) {
                col.r = mix(col.r, texture2D(uSceneTex, clamp(vUv + toEdge * chroma, 0.001, 0.999)).r, 0.65);
                col.b = mix(col.b, texture2D(uSceneTex, clamp(vUv - toEdge * chroma, 0.001, 0.999)).b, 0.65);
              }
            }

            // Smooth 4-tap bilateral-friendly SSAO composite
            if (uHasSSAO > 0.5) {
              vec2 aoStep = uTexelSize * 1.5;
              float ao = (
                texture2D(uSSAOTex, vUv).r +
                texture2D(uSSAOTex, clamp(vUv + vec2(aoStep.x, 0.0), 0.001, 0.999)).r +
                texture2D(uSSAOTex, clamp(vUv - vec2(aoStep.x, 0.0), 0.001, 0.999)).r +
                texture2D(uSSAOTex, clamp(vUv + vec2(0.0, aoStep.y), 0.001, 0.999)).r +
                texture2D(uSSAOTex, clamp(vUv - vec2(0.0, aoStep.y), 0.001, 0.999)).r
              ) * 0.2;
              col *= mix(1.0, ao, 0.62);
            }

            col *= uExposure;
            col = acesFilmic(col);
            col = mix(col, col * col * (3.0 - 2.0 * col), 0.12);
            col *= 1.0 - smoothstep(0.46, 0.94, dist) * 0.18;
            col = pow(col, vec3(1.0 / 2.2));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        depthTest: false,
        depthWrite: false,
      });
      postScene.add(new THREE.Mesh(postGeo, postMat));
      disposables.push(sceneDepthTex, postTarget, postGeo, postMat);
    }

    // 5. Sky Dome + Warm Solar Corona Halo
    const skyDome = isDay ? createDaySkyDome() : createMoodyDaylightSkyDome();
    scene.add(skyDome);

    const sunGlowTex = createSunGlowSpriteTexture();
    const sunSpriteMat = new THREE.SpriteMaterial({
      map: sunGlowTex,
      color: isDay ? 0xfff5dc : 0xffcfa0,
      transparent: true,
      opacity: isDay ? 0.72 : 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const sunSprite = new THREE.Sprite(sunSpriteMat);
    sunSprite.scale.set(95, 95, 1);
    sunSprite.position.set(175, 118, 280);
    scene.add(sunSprite);
    disposables.push(sunGlowTex, sunSpriteMat);

    const cloudCount =
      graphicsQuality === 'low'
        ? Math.min(20, Math.max(10, Math.round(trackLength / 200)))
        : Math.min(40, Math.max(18, Math.round(trackLength / 100)));
    const clouds = isDay
      ? createDayCloudsGroup(cloudCount, 140, -30, trackLength + 200, 48, 92)
      : createMoodyCloudsGroup(cloudCount, 160, -30, trackLength + 220, 56, 98);
    scene.add(clouds.group);
    disposables.push(clouds);

    // 6. Lighting: Sky/Ground Hemisphere + Tight Razor-Sharp Directional Sun Shadows + Cool Rim Fill
    const hemi = new THREE.HemisphereLight(
      isDay ? 0xa5ccfa : 0x8298b8,
      isDay ? 0x3b4d2b : 0x1e242b,
      isDay ? 0.92 : 0.78,
    );
    scene.add(hemi);

    const sunDir = new THREE.DirectionalLight(isDay ? 0xfff3d6 : 0xffdfba, isDay ? 2.45 : 2.2);
    sunDir.position.set(26, 32, 26);
    sunDir.castShadow = true;
    const shadowRes = graphicsQuality === 'low' ? 1024 : 2048;
    sunDir.shadow.mapSize.set(shadowRes, shadowRes);
    sunDir.shadow.camera.near = 2;
    sunDir.shadow.camera.far = 115;
    sunDir.shadow.camera.left = -13;
    sunDir.shadow.camera.right = 13;
    sunDir.shadow.camera.top = 56;
    sunDir.shadow.camera.bottom = -14;
    sunDir.shadow.bias = -0.00035;
    sunDir.shadow.normalBias = 0.018;
    scene.add(sunDir);
    scene.add(sunDir.target);

    const rimFill = new THREE.DirectionalLight(isDay ? 0xbae6fd : 0x7fa3cc, 0.52);
    rimFill.position.set(-22, 16, -18);
    scene.add(rimFill);

    // 7. Track Surface, Textured Grass Terrain, Gravel Runoff, Curbs & Armco Barriers
    const trackTotalLen = trackLength + 180;
    const trackCenterZ = trackLength / 2 + 25;

    // Roadside grass terrain
    const grassTex = createGrassTexture(isDay);
    grassTex.repeat.set(34, Math.max(20, Math.round(trackTotalLen / 16)));
    const terrainGeo = new THREE.PlaneGeometry(560, trackTotalLen + 260);
    terrainGeo.rotateX(-Math.PI / 2);
    const terrainMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.25,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.position.set(0, -0.04, trackCenterZ);
    terrain.receiveShadow = true;
    scene.add(terrain);
    disposables.push(grassTex, terrainGeo, terrainMat);

    // Gravel runoff shoulders flanking both curbs
    const gravelTex = createGravelTexture(isDay);
    gravelTex.repeat.set(1, Math.max(28, Math.round(trackTotalLen / 8)));
    const gravelGeo = new THREE.PlaneGeometry(1.85, trackTotalLen);
    gravelGeo.rotateX(-Math.PI / 2);
    const gravelMat = new THREE.MeshStandardMaterial({
      map: gravelTex,
      roughness: 0.92,
      metalness: 0.04,
      envMapIntensity: 0.25,
    });
    [-10.45, 10.45].forEach((x) => {
      const gravel = new THREE.Mesh(gravelGeo, gravelMat);
      gravel.position.set(x, -0.015, trackCenterZ);
      gravel.receiveShadow = true;
      scene.add(gravel);
    });
    disposables.push(gravelTex, gravelGeo, gravelMat);

    // High-Res 1024x1024 Asphalt with Tangent-Space Normal Map & Lane-Groove Roughness Map
    const asphaltTex = createRaceAsphaltTexture(isDay);
    const asphaltNormalTex = createAsphaltNormalTexture();
    const asphaltRoughTex = createAsphaltRoughnessTexture();
    const asphaltRepeatZ = Math.max(18, Math.round(trackTotalLen / 18));
    asphaltTex.repeat.set(1, asphaltRepeatZ);
    asphaltRoughTex.repeat.set(1, asphaltRepeatZ);
    asphaltNormalTex.repeat.set(4, Math.max(48, Math.round(trackTotalLen / 4)));

    const trackGeo = new THREE.PlaneGeometry(17.8, trackTotalLen);
    trackGeo.rotateX(-Math.PI / 2);
    const trackMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      normalMap: asphaltNormalTex,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: asphaltRoughTex,
      roughness: 0.72,
      metalness: 0.08,
      envMapIntensity: 0.85,
    });
    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    trackMesh.position.set(0, 0, trackCenterZ);
    trackMesh.receiveShadow = true;
    scene.add(trackMesh);
    disposables.push(asphaltTex, asphaltNormalTex, asphaltRoughTex, trackGeo, trackMat);

    // Painted Rumble Curbs along both track edges
    const curbTex = createRaceCurbTexture(isDay);
    curbTex.repeat.set(1, Math.max(28, Math.round(trackTotalLen / 10)));
    const curbGeo = new THREE.BoxGeometry(0.95, 0.06, trackTotalLen);
    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: 0.72,
      metalness: 0.05,
    });
    [-9.25, 9.25].forEach((x) => {
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(x, 0.022, trackCenterZ);
      curb.receiveShadow = true;
      scene.add(curb);
    });
    disposables.push(curbTex, curbGeo, curbMat);

    // Painted Dashed Lane Lines (Instanced)
    const dummy = new THREE.Object3D();
    const dashCountPerLane = Math.floor((trackLength + 90) / 10);
    const dashGeo = new THREE.BoxGeometry(0.14, 0.012, 3.8);
    const dashMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0xf1f5f9 : 0xcbd5e1,
      roughness: 0.65,
      metalness: 0.02,
    });
    const dashInstanced = new THREE.InstancedMesh(dashGeo, dashMat, dashCountPerLane * 4);
    let dIdx = 0;
    for (let l = 1; l < 5; l++) {
      const lineX = -8 + l * 3.2;
      for (let i = 0; i < dashCountPerLane; i++) {
        dummy.position.set(lineX, 0.01, -20 + i * 10);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        dashInstanced.setMatrixAt(dIdx++, dummy.matrix);
      }
    }
    dashInstanced.receiveShadow = true;
    scene.add(dashInstanced);
    disposables.push(dashGeo, dashMat);

    // Realistic Concrete + Steel Armco Guardrails & Instanced Barrier Posts
    const concreteMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x94a3b8 : 0x3b424f,
      roughness: 0.85,
      metalness: 0.08,
    });
    const guardrailMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0xcbd5e1 : 0x64748b,
      roughness: 0.38,
      metalness: 0.78,
      envMapIntensity: 0.9,
    });
    const baseWallGeo = new THREE.BoxGeometry(0.46, 0.42, trackTotalLen);
    const armcoGeo = new THREE.BoxGeometry(0.22, 0.34, trackTotalLen);
    [-11.35, 11.35].forEach((x) => {
      const wall = new THREE.Mesh(baseWallGeo, concreteMat);
      wall.position.set(x, 0.21, trackCenterZ);
      wall.receiveShadow = true;
      wall.castShadow = true;
      scene.add(wall);

      const rail = new THREE.Mesh(armcoGeo, guardrailMat);
      rail.position.set(x > 0 ? x - 0.14 : x + 0.14, 0.58, trackCenterZ);
      rail.receiveShadow = true;
      scene.add(rail);
    });
    disposables.push(concreteMat, guardrailMat, baseWallGeo, armcoGeo);

    // Instanced Steel Barrier Posts & Safety Reflectors
    const postSpacing = 8;
    const postSteps = Math.floor((trackTotalLen - 20) / postSpacing);
    const postGeo = new THREE.BoxGeometry(0.14, 0.78, 0.14);
    const reflectorGeo = new THREE.BoxGeometry(0.06, 0.14, 0.18);
    const reflectorMat = new THREE.MeshStandardMaterial({
      color: 0xff4d3d,
      roughness: 0.35,
      metalness: 0.2,
      emissive: new THREE.Color(0x5a1810),
    });
    const postInst = new THREE.InstancedMesh(postGeo, guardrailMat, postSteps * 2);
    const reflInst = new THREE.InstancedMesh(reflectorGeo, reflectorMat, Math.ceil(postSteps / 2) * 2);
    let pIdx = 0;
    let rIdx = 0;
    for (let i = 0; i < postSteps; i++) {
      const z = -25 + i * postSpacing;
      [-11.18, 11.18].forEach((x) => {
        dummy.position.set(x, 0.39, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postInst.setMatrixAt(pIdx++, dummy.matrix);

        if (i % 2 === 0 && rIdx < reflInst.count) {
          dummy.position.set(x > 0 ? x - 0.1 : x + 0.1, 0.62, z);
          dummy.updateMatrix();
          reflInst.setMatrixAt(rIdx++, dummy.matrix);
        }
      });
    }
    scene.add(postInst);
    scene.add(reflInst);
    disposables.push(postGeo, reflectorGeo, reflectorMat);

    // 8. Checkered Start & Finish Lines + Steel Circuit Gantries
    const checkerTex = createCheckeredTexture(20, 3);
    const checkerGeo = new THREE.PlaneGeometry(17.8, 3.2);
    checkerGeo.rotateX(-Math.PI / 2);
    const checkerMat = new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.58 });

    const startChecker = new THREE.Mesh(checkerGeo, checkerMat);
    startChecker.position.set(0, 0.015, 2.5);
    startChecker.receiveShadow = true;
    scene.add(startChecker);

    const finishChecker = new THREE.Mesh(checkerGeo, checkerMat);
    finishChecker.position.set(0, 0.015, trackLength);
    finishChecker.receiveShadow = true;
    scene.add(finishChecker);
    disposables.push(checkerTex, checkerGeo, checkerMat);

    addCircuitGantry(scene, disposables, 2.5, 0xff4d3d, isDay, true);
    addCircuitGantry(scene, disposables, trackLength, 0xf5b942, isDay, false);

    // 9. Instanced Roadside Environment (Trees, Grandstands, Track Banners, Distance Signs, Light Poles)
    // 9a. Repeating Low-Poly Trees (2-tier foliage + trunk, per-instance color variation)
    const treeCount =
      graphicsQuality === 'low'
        ? Math.min(110, Math.max(40, Math.round(trackLength / 35)))
        : Math.min(280, Math.max(84, Math.round(trackLength / 16)));
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 2.5, 6);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x5c4033 : 0x3b2d23,
      roughness: 0.92,
    });
    const lowerCrownGeo = new THREE.ConeGeometry(1.75, 3.6, 7);
    const upperCrownGeo = new THREE.ConeGeometry(1.26, 3.0, 7);
    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.02,
    });

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const lowerCrownInst = new THREE.InstancedMesh(lowerCrownGeo, foliageMat, treeCount);
    const upperCrownInst = new THREE.InstancedMesh(upperCrownGeo, foliageMat, treeCount);

    const treePalette = isDay
      ? [new THREE.Color(0x1e6b34), new THREE.Color(0x287a3d), new THREE.Color(0x18582c), new THREE.Color(0x368042)]
      : [new THREE.Color(0x213a25), new THREE.Color(0x29462b), new THREE.Color(0x1a3020), new THREE.Color(0x324d2d)];

    for (let i = 0; i < treeCount; i++) {
      const zPos = -20 + (i / treeCount) * (trackLength + 120);
      const isRight = i % 2 === 0;
      const bandOffset = ((i * 19) % 24) + (((i * 7) % 5) * 1.4);
      const xPos = (isRight ? 1 : -1) * (16.5 + bandOffset);
      const scale = 0.85 + ((i * 11) % 6) * 0.14;
      const rotY = ((i * 47) % 360) * (Math.PI / 180);

      dummy.position.set(xPos, 1.25 * scale, zPos);
      dummy.scale.set(scale, scale, scale);
      dummy.rotation.set(0, rotY, 0);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(xPos, 3.3 * scale, zPos);
      dummy.updateMatrix();
      lowerCrownInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(xPos, 5.1 * scale, zPos);
      dummy.updateMatrix();
      upperCrownInst.setMatrixAt(i, dummy.matrix);

      const tint = treePalette[i % treePalette.length];
      lowerCrownInst.setColorAt(i, tint);
      upperCrownInst.setColorAt(i, tint);
    }
    if (lowerCrownInst.instanceColor) lowerCrownInst.instanceColor.needsUpdate = true;
    if (upperCrownInst.instanceColor) upperCrownInst.instanceColor.needsUpdate = true;
    scene.add(trunkInst);
    scene.add(lowerCrownInst);
    scene.add(upperCrownInst);
    disposables.push(trunkGeo, trunkMat, lowerCrownGeo, upperCrownGeo, foliageMat);

    // 9b. Populated Instanced Grandstands + Start-Straight Pit-Lane Garage Complex
    const grandstandTex = createGrandstandTexture(isDay);
    const standZSteps: number[] = [];
    for (let sz = 52; sz <= trackLength - 12; sz += 128) {
      standZSteps.push(sz);
    }
    if (standZSteps.length > 0) {
      const standCount = standZSteps.length * 2;
      const standBaseGeo = new THREE.BoxGeometry(6.8, 3.8, 28);
      const standBaseMat = new THREE.MeshStandardMaterial({
        map: grandstandTex,
        roughness: 0.78,
        metalness: 0.2,
      });
      const standRoofGeo = new THREE.BoxGeometry(8.0, 0.34, 29);
      const standRoofMat = new THREE.MeshStandardMaterial({
        color: isDay ? 0x1e293b : 0x141922,
        roughness: 0.45,
        metalness: 0.65,
      });
      const standTrimGeo = new THREE.BoxGeometry(0.24, 0.38, 29.1);
      const standTrimMat = new THREE.MeshStandardMaterial({
        color: 0xff4d3d,
        roughness: 0.42,
        metalness: 0.2,
      });

      const standInst = new THREE.InstancedMesh(standBaseGeo, standBaseMat, standCount);
      const roofInst = new THREE.InstancedMesh(standRoofGeo, standRoofMat, standCount);
      const trimInst = new THREE.InstancedMesh(standTrimGeo, standTrimMat, standCount);

      let sIdx = 0;
      standZSteps.forEach((sz) => {
        [-19.5, 19.5].forEach((x) => {
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);

          dummy.position.set(x, 1.9, sz);
          dummy.updateMatrix();
          standInst.setMatrixAt(sIdx, dummy.matrix);

          dummy.position.set(x, 4.3, sz);
          dummy.updateMatrix();
          roofInst.setMatrixAt(sIdx, dummy.matrix);

          dummy.position.set(x > 0 ? x - 4.0 : x + 4.0, 4.3, sz);
          dummy.updateMatrix();
          trimInst.setMatrixAt(sIdx, dummy.matrix);
          sIdx++;
        });
      });
      scene.add(standInst);
      scene.add(roofInst);
      scene.add(trimInst);
      disposables.push(standBaseGeo, standBaseMat, standRoofGeo, standRoofMat, standTrimGeo, standTrimMat);
    }
    disposables.push(grandstandTex);

    // Multi-bay Pit-Lane Garage Complex along the Start Straight
    const pitMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x334155 : 0x1a202c,
      roughness: 0.65,
      metalness: 0.35,
    });
    const pitGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x09111f,
      roughness: 0.1,
      metalness: 0.2,
      clearcoat: 0.95,
      envMapIntensity: 1.3,
    });
    const pitBayMat = new THREE.MeshStandardMaterial({
      color: 0x2c2218,
      emissive: new THREE.Color(0x3a240e),
      roughness: 0.8,
    });
    const pitMainGeo = new THREE.BoxGeometry(7.2, 5.2, 42);
    const pitMain = new THREE.Mesh(pitMainGeo, pitMat);
    pitMain.position.set(20.5, 2.6, 16);
    pitMain.castShadow = true;
    pitMain.receiveShadow = true;
    scene.add(pitMain);

    const pitDeckGeo = new THREE.BoxGeometry(7.8, 2.2, 42.4);
    const pitDeck = new THREE.Mesh(pitDeckGeo, pitGlassMat);
    pitDeck.position.set(20.3, 6.2, 16);
    scene.add(pitDeck);

    const pitTrimGeo = new THREE.BoxGeometry(0.28, 0.36, 42.5);
    const pitTrimMat = new THREE.MeshStandardMaterial({ color: 0xf5b942, roughness: 0.4 });
    const pitTrim = new THREE.Mesh(pitTrimGeo, pitTrimMat);
    pitTrim.position.set(16.5, 5.2, 16);
    scene.add(pitTrim);

    const bayDoorGeo = new THREE.BoxGeometry(0.2, 2.8, 5.2);
    for (let bz = -1; bz <= 33; bz += 8.5) {
      const bay = new THREE.Mesh(bayDoorGeo, pitBayMat);
      bay.position.set(16.85, 1.45, bz);
      scene.add(bay);
    }
    disposables.push(pitMat, pitGlassMat, pitBayMat, pitMainGeo, pitDeckGeo, pitTrimGeo, pitTrimMat, bayDoorGeo);

    // Trackside FIA Wire Catch-Fencing along main spectator zones (Instanced)
    if (graphicsQuality !== 'low') {
      const fenceTex = createCatchFenceTexture();
      const fenceMat = new THREE.MeshBasicMaterial({
        map: fenceTex,
        transparent: true,
        alphaTest: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const fenceLen = 24;
      const fenceGeo = new THREE.PlaneGeometry(fenceLen, 2.1);
      fenceGeo.rotateY(Math.PI / 2);
      const fenceZSteps: number[] = [];
      for (let fz = 12; fz <= trackLength + 12; fz += 48) {
        fenceZSteps.push(fz);
      }
      if (fenceZSteps.length > 0) {
        const fenceInst = new THREE.InstancedMesh(fenceGeo, fenceMat, fenceZSteps.length * 2);
        let fi = 0;
        fenceZSteps.forEach((fz) => {
          [-11.35, 11.35].forEach((x) => {
            dummy.position.set(x, 1.8, fz);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            fenceInst.setMatrixAt(fi++, dummy.matrix);
          });
        });
        scene.add(fenceInst);
      }
      disposables.push(fenceTex, fenceMat, fenceGeo);
    }

    // 9c. Instanced Trackside Hoarding Banners (Charcoal + Red-Orange/Gold Racing Stripes)
    const bannerTex = createTrackBannerTexture();
    const bannerZSteps: number[] = [];
    for (let bz = 14; bz <= trackLength + 20; bz += 48) {
      bannerZSteps.push(bz);
    }
    if (bannerZSteps.length > 0) {
      const bannerCount = bannerZSteps.length * 2;
      const boardGeo = new THREE.BoxGeometry(0.18, 1.15, 7.5);
      const boardMat = new THREE.MeshStandardMaterial({
        map: bannerTex,
        roughness: 0.55,
        metalness: 0.15,
      });
      const bPostGeo = new THREE.BoxGeometry(0.12, 1.4, 0.12);
      const bPostMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });

      const boardInst = new THREE.InstancedMesh(boardGeo, boardMat, bannerCount);
      const bPostInst = new THREE.InstancedMesh(bPostGeo, bPostMat, bannerCount * 2);

      let bIdx = 0;
      let bpIdx = 0;
      bannerZSteps.forEach((bz) => {
        [-12.25, 12.25].forEach((x) => {
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.position.set(x, 0.95, bz);
          dummy.updateMatrix();
          boardInst.setMatrixAt(bIdx++, dummy.matrix);

          [-2.6, 2.6].forEach((dz) => {
            dummy.position.set(x > 0 ? x + 0.12 : x - 0.12, 0.7, bz + dz);
            dummy.updateMatrix();
            bPostInst.setMatrixAt(bpIdx++, dummy.matrix);
          });
        });
      });
      scene.add(boardInst);
      scene.add(bPostInst);
      disposables.push(bannerTex, boardGeo, boardMat, bPostGeo, bPostMat);
    } else {
      disposables.push(bannerTex);
    }

    // 9d. Instanced Distance Marker Boards & Slim Circuit Light Poles
    const signZSteps: number[] = [];
    for (let mz = 100; mz < trackLength; mz += 100) {
      signZSteps.push(mz);
    }
    if (signZSteps.length > 0) {
      const signTex = createDistanceMarkerTexture();
      const signPostGeo = new THREE.BoxGeometry(0.14, 1.9, 0.14);
      const signFaceGeo = new THREE.BoxGeometry(0.16, 0.75, 1.25);
      const signPostMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, metalness: 0.7, roughness: 0.4 });
      const signFaceMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.42, metalness: 0.18 });

      const sPostInst = new THREE.InstancedMesh(signPostGeo, signPostMat, signZSteps.length * 2);
      const sFaceInst = new THREE.InstancedMesh(signFaceGeo, signFaceMat, signZSteps.length * 2);
      let si = 0;
      signZSteps.forEach((mz) => {
        [-10.9, 10.9].forEach((x) => {
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.position.set(x, 0.95, mz);
          dummy.updateMatrix();
          sPostInst.setMatrixAt(si, dummy.matrix);

          dummy.position.set(x, 1.85, mz);
          dummy.updateMatrix();
          sFaceInst.setMatrixAt(si, dummy.matrix);
          si++;
        });
      });
      scene.add(sPostInst);
      scene.add(sFaceInst);
      disposables.push(signTex, signPostGeo, signFaceGeo, signPostMat, signFaceMat);
    }

    const towerInterval = graphicsQuality === 'low' ? 110 : 72;
    const towerZSteps: number[] = [];
    for (let z = 30; z <= trackLength + 30; z += towerInterval) {
      towerZSteps.push(z);
    }
    if (towerZSteps.length > 0) {
      const poleGeo = new THREE.CylinderGeometry(0.12, 0.18, 9.8, 8);
      const poleMat = new THREE.MeshStandardMaterial({
        color: isDay ? 0x475569 : 0x262e3d,
        metalness: 0.75,
        roughness: 0.38,
      });
      const armGeo = new THREE.BoxGeometry(2.4, 0.14, 0.2);
      const lampGeo = new THREE.BoxGeometry(1.2, 0.09, 0.28);
      const lampMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.3,
        metalness: 0.2,
      });
      const towerCount = towerZSteps.length * 2;
      const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, towerCount);
      const armInst = new THREE.InstancedMesh(armGeo, poleMat, towerCount);
      const lampInst = new THREE.InstancedMesh(lampGeo, lampMat, towerCount);

      let tIdx = 0;
      towerZSteps.forEach((z) => {
        [-12.6, 12.6].forEach((x) => {
          const sign = x < 0 ? 1 : -1;
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);

          dummy.position.set(x, 4.9, z);
          dummy.updateMatrix();
          poleInst.setMatrixAt(tIdx, dummy.matrix);

          dummy.position.set(x + sign * 1.15, 9.75, z);
          dummy.updateMatrix();
          armInst.setMatrixAt(tIdx, dummy.matrix);

          dummy.position.set(x + sign * 1.65, 9.65, z);
          dummy.updateMatrix();
          lampInst.setMatrixAt(tIdx, dummy.matrix);
          tIdx++;
        });
      });
      scene.add(poleInst);
      scene.add(armInst);
      scene.add(lampInst);
      disposables.push(poleGeo, poleMat, armGeo, lampGeo, lampMat);
    }

    // 9e. Instanced Tire-Barrier Clusters along outer runoff shoulders
    const tireClusterZ: number[] = [];
    for (let tz = 22; tz <= trackLength + 20; tz += 65) {
      tireClusterZ.push(tz);
    }
    if (tireClusterZ.length > 0) {
      const tireBlockGeo = new THREE.CylinderGeometry(0.45, 0.48, 0.72, 12);
      const tireBlockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.06 });
      const tireInst = new THREE.InstancedMesh(tireBlockGeo, tireBlockMat, tireClusterZ.length * 6);
      const redTireCol = new THREE.Color(0xc93b2e);
      const darkTireCol = new THREE.Color(0x1f2430);
      let ti = 0;
      tireClusterZ.forEach((tz) => {
        [-10.82, 10.82].forEach((x) => {
          [-0.95, 0, 0.95].forEach((dz, idx) => {
            dummy.position.set(x, 0.36, tz + dz);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            tireInst.setMatrixAt(ti, dummy.matrix);
            tireInst.setColorAt(ti, idx % 2 === 0 ? redTireCol : darkTireCol);
            ti++;
          });
        });
      });
      if (tireInst.instanceColor) tireInst.instanceColor.needsUpdate = true;
      scene.add(tireInst);
      disposables.push(tireBlockGeo, tireBlockMat);
    }

    // 9f. Start-Straight Race Control Tower + Distant Layered Mountain Ridges (Horizon Depth)
    const towerMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x334155 : 0x1b212d,
      roughness: 0.55,
      metalness: 0.45,
    });
    const towerGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1526,
      roughness: 0.12,
      metalness: 0.25,
      clearcoat: 0.9,
      envMapIntensity: 1.2,
    });
    const ctrlBaseGeo = new THREE.BoxGeometry(5.5, 11.5, 5.5);
    const ctrlBase = new THREE.Mesh(ctrlBaseGeo, towerMat);
    ctrlBase.position.set(-22, 5.75, 10);
    ctrlBase.castShadow = true;
    scene.add(ctrlBase);

    const ctrlPodGeo = new THREE.BoxGeometry(8.2, 3.2, 7.6);
    const ctrlPod = new THREE.Mesh(ctrlPodGeo, towerGlassMat);
    ctrlPod.position.set(-21.5, 12.8, 10);
    scene.add(ctrlPod);

    const ctrlRoofGeo = new THREE.BoxGeometry(9.0, 0.5, 8.4);
    const ctrlRoofMat = new THREE.MeshStandardMaterial({ color: 0xf5b942, roughness: 0.4, metalness: 0.35 });
    const ctrlRoof = new THREE.Mesh(ctrlRoofGeo, ctrlRoofMat);
    ctrlRoof.position.set(-21.5, 14.65, 10);
    scene.add(ctrlRoof);
    disposables.push(towerMat, towerGlassMat, ctrlBaseGeo, ctrlPodGeo, ctrlRoofGeo, ctrlRoofMat);

    // Distant Mountain Ridges flanking the circuit & closing the far horizon
    const ridgeCount = graphicsQuality === 'low' ? 28 : 54;
    const ridgeGeo = new THREE.ConeGeometry(42, 34, 5);
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.02,
      envMapIntensity: 0.2,
    });
    const ridgeInst = new THREE.InstancedMesh(ridgeGeo, ridgeMat, ridgeCount);
    const ridgeCols = isDay
      ? [new THREE.Color(0x6c88a8), new THREE.Color(0x5b7696), new THREE.Color(0x7c96b4)]
      : [new THREE.Color(0x283649), new THREE.Color(0x314156), new THREE.Color(0x222e3e)];
    for (let i = 0; i < ridgeCount; i++) {
      const isHorizonCap = i >= ridgeCount - 8;
      if (isHorizonCap) {
        const idxCap = i - (ridgeCount - 8);
        const hx = -220 + idxCap * 62;
        const hz = trackLength + 175 + ((idxCap * 23) % 45);
        const hScale = 1.2 + ((idxCap * 7) % 4) * 0.25;
        dummy.position.set(hx, 14 * hScale - 2, hz);
        dummy.scale.set(hScale * 1.4, hScale, hScale * 0.9);
        dummy.rotation.set(0, idxCap * 0.6, 0);
      } else {
        const isRight = i % 2 === 0;
        const rx = (isRight ? 1 : -1) * (105 + ((i * 29) % 65));
        const rz = -40 + (i / (ridgeCount - 8)) * (trackLength + 200);
        const rScale = 0.9 + ((i * 13) % 7) * 0.22;
        dummy.position.set(rx, 14 * rScale - 2, rz);
        dummy.scale.set(rScale * 1.2, rScale, rScale * 1.6);
        dummy.rotation.set(0, i * 0.5, 0);
      }
      dummy.updateMatrix();
      ridgeInst.setMatrixAt(i, dummy.matrix);
      ridgeInst.setColorAt(i, ridgeCols[i % ridgeCols.length]);
    }
    if (ridgeInst.instanceColor) ridgeInst.instanceColor.needsUpdate = true;
    scene.add(ridgeInst);
    disposables.push(ridgeGeo, ridgeMat);

    // 10. Roadside Motion-Blur Speed Streaks (LineSegments along track shoulders)
    const streakCount = graphicsQuality === 'low' ? 36 : 72;
    const streakGeo = new THREE.BufferGeometry();
    const streakPos = new Float32Array(streakCount * 6);
    const streakSeeds = new Float32Array(streakCount * 3);
    for (let i = 0; i < streakCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      streakSeeds[i * 3] = side * (8.4 + Math.random() * 6.8);
      streakSeeds[i * 3 + 1] = 0.22 + Math.random() * 2.4;
      streakSeeds[i * 3 + 2] = Math.random() * 44;
    }
    streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
    const streakMat = new THREE.LineBasicMaterial({
      color: isDay ? 0xf8fafc : 0xcbd5e1,
      transparent: true,
      opacity: 0.0,
    });
    const speedStreaks = new THREE.LineSegments(streakGeo, streakMat);
    scene.add(speedStreaks);
    disposables.push(streakGeo, streakMat);

    // 11. Pooled Exhaust & Tire-Wake Dust Particle System (single GPU draw call)
    const spriteTex = createGlowSpriteTexture();
    const particlePositions = new Float32Array(MAX_TRAIL_PARTICLES * 3);
    const particleColors = new Float32Array(MAX_TRAIL_PARTICLES * 3);
    const particleSizes = new Float32Array(MAX_TRAIL_PARTICLES);
    const particleAlphas = new Float32Array(MAX_TRAIL_PARTICLES);
    const particleVel = new Float32Array(MAX_TRAIL_PARTICLES * 3);
    const particleLife = new Float32Array(MAX_TRAIL_PARTICLES);
    const particleMaxLife = new Float32Array(MAX_TRAIL_PARTICLES);

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));
    particleGeo.setAttribute('aSize', new THREE.BufferAttribute(particleSizes, 1));
    particleGeo.setAttribute('aAlpha', new THREE.BufferAttribute(particleAlphas, 1));

    const particleMat = new THREE.ShaderMaterial({
      uniforms: {
        uSprite: { value: spriteTex },
        uPixelRatio: { value: dpr },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        varying vec3 vColor;
        uniform float uPixelRatio;
        void main() {
          vAlpha = aAlpha;
          vColor = color;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (220.0 / max(-mvPos.z, 1.0));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uSprite;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          if (vAlpha <= 0.01) discard;
          vec4 tex = texture2D(uSprite, gl_PointCoord);
          gl_FragColor = vec4(vColor, tex.a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
    });

    const particlePoints = new THREE.Points(particleGeo, particleMat);
    particlePoints.frustumCulled = false;
    scene.add(particlePoints);
    disposables.push(spriteTex, particleGeo, particleMat);

    let particleCursor = 0;
    const emitParticle = (
      x: number,
      y: number,
      z: number,
      vx: number,
      vy: number,
      vz: number,
      r: number,
      g: number,
      b: number,
      size: number,
      maxLife: number,
    ) => {
      const idx = particleCursor;
      particleCursor = (particleCursor + 1) % MAX_TRAIL_PARTICLES;

      particlePositions[idx * 3] = x;
      particlePositions[idx * 3 + 1] = y;
      particlePositions[idx * 3 + 2] = z;

      particleVel[idx * 3] = vx;
      particleVel[idx * 3 + 1] = vy;
      particleVel[idx * 3 + 2] = vz;

      particleColors[idx * 3] = r;
      particleColors[idx * 3 + 1] = g;
      particleColors[idx * 3 + 2] = b;

      particleSizes[idx] = size;
      particleAlphas[idx] = 0.45;
      particleLife[idx] = maxLife;
      particleMaxLife[idx] = maxLife;
    };

    // 12. Build All 5 Sculpted Le Mans Prototype Cars + Subtle Underbody Contact Shadow
    const contactTex = createContactShadowTexture();
    const contactGeo = new THREE.PlaneGeometry(2.55, 5.15);
    contactGeo.rotateX(-Math.PI / 2);
    const contactMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    disposables.push(contactTex, contactGeo, contactMat);

    let isDisposed = false;
    const carGroupMap = new Map<string, THREE.Group>();
    const emitCooldownMap = new Map<string, number>();

    racersRef.current.forEach((racer) => {
      let vehicleSpec = playerVehicle;
      if (!racer.isPlayer) {
        const found = VEHICLES.find((v) => v.id === racer.vehicleId);
        if (found) vehicleSpec = found;
      }
      const carRoot = new THREE.Group();
      const carMesh = buildCarMesh(vehicleSpec, {
        primaryColor: racer.color,
        secondaryColor: racer.isPlayer ? '#F5B942' : '#475569',
        withNitroFlames: true,
        withNightGroundFX: false,
        racePrototype: !vehicleSpec.modelUrl,
      });
      carRoot.add(carMesh);
      carRoot.userData.nitroFlames = carMesh.userData.nitroFlames;

      if (vehicleSpec.modelUrl) {
        loadExternalCarModel(vehicleSpec.modelUrl, {
          primaryColor: racer.color,
          secondaryColor: racer.isPlayer ? '#F5B942' : '#475569',
          targetLength: 4.65,
        })
          .then((externalModel) => {
            if (isDisposed) return;
            carRoot.remove(carMesh);
            carRoot.userData.nitroFlames = undefined;
            carMesh.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) {
                const m = obj as THREE.Mesh;
                m.geometry?.dispose();
                if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
                else m.material?.dispose();
              }
            });
            carRoot.add(externalModel);
          })
          .catch(() => {
            // Keep instant fallback mesh if load fails
          });
      }

      const contactShadow = new THREE.Mesh(contactGeo, contactMat);
      contactShadow.position.set(0, 0.014, 0);
      carRoot.add(contactShadow);

      const initialX = LANE_X[racer.lane] ?? 0;
      carRoot.position.set(initialX, 0, 0);
      scene.add(carRoot);
      carGroupMap.set(racer.id, carRoot);
      emitCooldownMap.set(racer.id, 0);
    });

    // 13. Race Physics, Chase Camera, Shadows, Motion Streaks & Exhaust/Dust Loop
    let animationFrameId = 0;
    let lastTime = performance.now();
    let lastHudSync = 0;
    let lastProgressEmit = 0;
    const projVec = new THREE.Vector3();
    const playerAccelRate = 2.4 + Math.max(0, playerVehicle.acceleration - 90) * 0.035;

    const animate = (currentTime: number) => {
      animationFrameId = requestAnimationFrame(animate);
      const delta = Math.min((currentTime - lastTime) / 1000, 0.08);
      lastTime = currentTime;
      const tSec = currentTime * 0.001;

      const currentRacers = racersRef.current;
      const playerSnapshot = currentRacers.find((r) => r.isPlayer);
      let playerCurrentKmh = 0;
      let playerTargetKmh = 0;

      activeSurgeRef.current = THREE.MathUtils.lerp(activeSurgeRef.current, 0, delta * 2.2);

      let botIdx = 0;
      currentRacers.forEach((racer) => {
        const mesh = carGroupMap.get(racer.id);

        if (isRaceActiveRef.current && !racer.finished) {
          if (racer.isPlayer) {
            const idleMs = currentTime - lastKeyTimeRef.current;
            const isIdle = lastKeyTimeRef.current > 0 && idleMs > 2800;
            const idleDecay = isIdle ? Math.exp(-(idleMs - 2800) / 3800) : 1;
            const effectiveTarget = isIdle
              ? Math.max(MIN_PLAYER_KMH, racer.targetSpeed * idleDecay)
              : racer.targetSpeed;
            if (isIdle && racer.wpm > 0) {
              racer.wpm = Math.max(0, racer.wpm * Math.exp(-delta * 0.32));
            }

            const desiredKmh = effectiveTarget + activeSurgeRef.current;
            racer.speed = THREE.MathUtils.lerp(racer.speed, desiredKmh, delta * playerAccelRate);
            playerCurrentKmh = racer.speed;
            playerTargetKmh = desiredKmh;
            racer.distance += racer.speed * KMH_TO_WORLD_UNITS * delta;

            if (racer.distance >= trackLength) {
              racer.distance = trackLength;
              racer.finished = true;
              racer.finishTime = currentTime;
              if (multiplayerSynced) {
                onLocalProgressRef.current?.({
                  distance: racer.distance,
                  speed: racer.speed,
                  wpm: racer.wpm,
                });
              }
            }
          } else if (multiplayerSynced) {
            const ext = externalTargetsRef.current.get(racer.id);
            if (ext) {
              const projectedDist =
                ext.distance + (ext.finished ? 0 : ext.speed * KMH_TO_WORLD_UNITS * 0.045);
              racer.distance = THREE.MathUtils.lerp(
                racer.distance,
                Math.min(trackLength, projectedDist),
                Math.min(1, delta * 12),
              );
              racer.speed = THREE.MathUtils.lerp(racer.speed, ext.speed, Math.min(1, delta * 10));
              racer.wpm = ext.wpm;
              racer.targetSpeed = ext.speed;
              if (ext.finished) {
                racer.distance = ext.distance;
                racer.finished = true;
                racer.finishTime = ext.finishTime ?? null;
              }
            }
          } else {
            const targetAIKmh = calculateAITargetKmh({
              difficulty,
              playerWpm: playerSnapshot?.wpm || 0,
              playerDistance: playerSnapshot?.distance || 0,
              aiDistance: racer.distance,
              trackLength,
              botIndex: botIdx,
              timeSec: tSec,
            });
            racer.targetSpeed = targetAIKmh;
            racer.wpm = targetAIKmh;
            racer.speed = THREE.MathUtils.lerp(racer.speed, targetAIKmh, delta * 1.9);
            botIdx += 1;
            racer.distance += racer.speed * KMH_TO_WORLD_UNITS * delta;

            if (racer.distance >= trackLength) {
              racer.distance = trackLength;
              racer.finished = true;
              racer.finishTime = currentTime;
            }
          }
        } else if (racer.finished && racer.speed > 0) {
          racer.speed = THREE.MathUtils.lerp(racer.speed, 0, delta * 2.5);
        }

        if (mesh) {
          const laneTargetX = LANE_X[racer.lane] ?? 0;
          mesh.position.x = THREE.MathUtils.lerp(mesh.position.x, laneTargetX, delta * 5);
          mesh.position.z = racer.distance;
          mesh.rotation.z = (mesh.position.x - laneTargetX) * 0.05;

          const worldSpeed = racer.speed * KMH_TO_WORLD_UNITS;
          const wheelAngle = worldSpeed * delta * 2.3;
          const surgeGlow = racer.isPlayer ? THREE.MathUtils.clamp(activeSurgeRef.current / 14, 0, 0.4) : 0;
          const nitroRatio = racer.isPlayer
            ? THREE.MathUtils.clamp((racer.speed - 16) / 52, 0, 1) + surgeGlow
            : THREE.MathUtils.clamp((racer.speed - 28) / 48, 0, 0.55);
          const accelDiff = racer.isPlayer
            ? THREE.MathUtils.clamp((playerTargetKmh - racer.speed) / 26, -0.75, 1)
            : 0;
          const accelPitch = THREE.MathUtils.clamp(-accelDiff * 0.04, -0.04, 0.028);
          const isBraking = racer.isPlayer && accelDiff < -0.1;
          const wheelBlurRatio = THREE.MathUtils.clamp((racer.speed - 28) / 52, 0, 1);
          updateCarDynamics(
            mesh,
            wheelAngle,
            isRaceActiveRef.current ? nitroRatio : 0,
            tSec,
            isRaceActiveRef.current ? accelPitch : 0,
            isRaceActiveRef.current && isBraking,
            wheelBlurRatio,
          );

          // Emit visible exhaust & tire-wake dust particles behind moving cars
          if (isRaceActiveRef.current && racer.speed > 5) {
            const nextCd = (emitCooldownMap.get(racer.id) || 0) - delta;
            if (nextCd <= 0) {
              const interval = THREE.MathUtils.clamp(0.085 - racer.speed * 0.0006, 0.028, 0.085);
              emitCooldownMap.set(racer.id, interval);

              const boostTint = racer.isPlayer && (activeSurgeRef.current > 2 || racer.speed > 55);
              const tireSide = Math.random() > 0.5 ? 0.72 : -0.72;
              // Tire wake dust puff
              emitParticle(
                mesh.position.x + tireSide + (Math.random() - 0.5) * 0.16,
                0.15 + Math.random() * 0.08,
                mesh.position.z - 1.95,
                (Math.random() - 0.5) * 0.45,
                0.32 + Math.random() * 0.25,
                -worldSpeed * 0.18 - 1.2,
                0.56,
                0.58,
                0.62,
                0.36 + Math.min(racer.speed / 120, 0.4),
                0.52,
              );
              // Central exhaust wisp (subtle warm amber tint when boosting)
              emitParticle(
                mesh.position.x + (Math.random() > 0.5 ? 0.22 : -0.22),
                0.28,
                mesh.position.z - 2.24,
                (Math.random() - 0.5) * 0.25,
                0.2 + Math.random() * 0.2,
                -worldSpeed * 0.22 - 2.2,
                boostTint ? 0.85 : 0.42,
                boostTint ? 0.46 : 0.44,
                boostTint ? 0.26 : 0.48,
                0.26,
                0.38,
              );
            } else {
              emitCooldownMap.set(racer.id, nextCd);
            }
          }
        }
      });

      // Update pooled dust/exhaust particles
      for (let i = 0; i < MAX_TRAIL_PARTICLES; i++) {
        if (particleLife[i] > 0) {
          particleLife[i] -= delta;
          if (particleLife[i] <= 0) {
            particleAlphas[i] = 0;
          } else {
            const ageNorm = 1 - particleLife[i] / particleMaxLife[i];
            particlePositions[i * 3] += particleVel[i * 3] * delta;
            particlePositions[i * 3 + 1] += particleVel[i * 3 + 1] * delta;
            particlePositions[i * 3 + 2] += particleVel[i * 3 + 2] * delta;
            particleSizes[i] += delta * 1.15;
            particleAlphas[i] = (1 - ageNorm) * 0.42;
          }
        }
      }
      (particleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (particleGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      (particleGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
      (particleGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;

      const sorted = [...currentRacers].sort((a, b) => {
        if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.distance - a.distance;
      });
      sorted.forEach((racer, index) => {
        const found = currentRacers.find((r) => r.id === racer.id);
        if (found) found.position = index + 1;
      });

      const playerRacer = currentRacers.find((r) => r.isPlayer);
      if (playerRacer && !multiplayerSynced && playerRacer.finished && !finishedRef.current) {
        finishedRef.current = true;
        onUpdateRacersRef.current(currentRacers.map((r) => ({ ...r })));
        onRaceFinishRef.current([...currentRacers]);
      }

      if (multiplayerSynced && isRaceActiveRef.current && playerRacer && !playerRacer.finished) {
        if (currentTime - lastProgressEmit >= 80) {
          lastProgressEmit = currentTime;
          onLocalProgressRef.current?.({
            distance: playerRacer.distance,
            speed: playerRacer.speed,
            wpm: playerRacer.wpm,
          });
        }
      }

      if (isRaceActiveRef.current) {
        audio.setEngineSpeedRatio(THREE.MathUtils.clamp(playerCurrentKmh / 95, 0, 1.4));
      }

      // Low, Close Third-Person Chase Camera + Continuous Sway/Bob + Speed FOV + Moving Sun Shadow Frustum
      if (playerRacer) {
        const playerMesh = carGroupMap.get(playerRacer.id);
        if (playerMesh) {
          sunDir.position.set(26, 32, playerMesh.position.z + 26);
          sunDir.target.position.set(0, 0, playerMesh.position.z + 18);
          sunSprite.position.set(175, 118, playerMesh.position.z + 320);

          const speedNorm = THREE.MathUtils.clamp(playerCurrentKmh / 85, 0, 1.35);
          const boostRatio = THREE.MathUtils.clamp((playerTargetKmh - 26) / 55, 0, 1);
          const speedPullback = THREE.MathUtils.clamp((playerCurrentKmh - 10) / 80, 0, 1);

          const targetCamX = playerMesh.position.x * 0.84;
          const targetCamZ = playerMesh.position.z - (4.65 + speedPullback * 0.72 + boostRatio * 0.28);
          const targetCamY = 1.84 - speedPullback * 0.1;

          // Subtle FOV widen as speed climbs for sense of acceleration
          const speedFOV = 54 + THREE.MathUtils.clamp((playerCurrentKmh - 6) * 0.17, 0, 16);
          camera.fov = THREE.MathUtils.lerp(camera.fov, speedFOV, delta * 4.5);
          camera.updateProjectionMatrix();

          // Continuous subtle road-texture bob & suspension sway
          const bobY =
            (Math.sin(tSec * 14.5) * 0.015 + Math.sin(tSec * 29.0) * 0.006) *
            (0.18 + speedNorm);
          const swayX = Math.sin(tSec * 2.4) * 0.028 * (0.2 + speedNorm);

          camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX + swayX, delta * 7.5);
          camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY + bobY, delta * 8.0);
          camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, delta * 11);

          camera.lookAt(
            playerMesh.position.x * 0.62,
            playerMesh.position.y + 0.42,
            playerMesh.position.z + 11.5,
          );
          camera.rotateZ(Math.sin(tSec * 2.4) * 0.0055 * (0.15 + speedNorm));

          // Roadside motion-blur speed streaks
          const streakIntensity = THREE.MathUtils.clamp((playerCurrentKmh - 14) / 52, 0, 1);
          streakMat.opacity = isRaceActiveRef.current ? streakIntensity * (0.36 + boostRatio * 0.42) : 0;
          const sAttr = streakGeo.attributes.position as THREE.BufferAttribute;
          const sArr = sAttr.array as Float32Array;
          const streakLen = 1.1 + streakIntensity * 6.4;
          const worldPlayerSpeed = playerCurrentKmh * KMH_TO_WORLD_UNITS;
          for (let i = 0; i < streakCount; i++) {
            streakSeeds[i * 3 + 2] -= (14 + worldPlayerSpeed * 1.45) * delta;
            if (streakSeeds[i * 3 + 2] < -10) {
              const side = i % 2 === 0 ? -1 : 1;
              streakSeeds[i * 3 + 2] = 36 + Math.random() * 14;
              streakSeeds[i * 3] = side * (8.4 + Math.random() * 6.8);
              streakSeeds[i * 3 + 1] = 0.22 + Math.random() * 2.4;
            }
            const sx = streakSeeds[i * 3];
            const sy = streakSeeds[i * 3 + 1];
            const sz = playerMesh.position.z + streakSeeds[i * 3 + 2];
            sArr[i * 6] = sx;
            sArr[i * 6 + 1] = sy;
            sArr[i * 6 + 2] = sz;
            sArr[i * 6 + 3] = sx;
            sArr[i * 6 + 4] = sy;
            sArr[i * 6 + 5] = sz - streakLen;
          }
          sAttr.needsUpdate = true;
        }
      }

      // Project 3D racer positions onto crisp floating HTML nameplates
      const viewW = container.clientWidth;
      const viewH = container.clientHeight;
      currentRacers.forEach((racer) => {
        const el = labelRefs.current.get(racer.id);
        const mesh = carGroupMap.get(racer.id);
        if (!el || !mesh) return;
        projVec.set(mesh.position.x, mesh.position.y + 1.56, mesh.position.z);
        projVec.project(camera);

        const inFront = projVec.z < 1 && projVec.z > -1;
        const distToPlayer = playerRacer ? Math.abs(racer.distance - playerRacer.distance) : 0;
        if (!inFront || distToPlayer > 110) {
          el.style.opacity = '0';
          return;
        }
        const px = (projVec.x * 0.5 + 0.5) * viewW;
        const py = (-projVec.y * 0.5 + 0.5) * viewH;
        el.style.opacity = '1';
        el.style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -100%)`;
      });

      if (currentTime - lastHudSync >= 50) {
        lastHudSync = currentTime;
        onUpdateRacersRef.current(currentRacers.map((r) => ({ ...r })));
      }

      if (postTarget && postScene && postCam && postMat) {
        const speedNormBlur = THREE.MathUtils.clamp((playerCurrentKmh - 26) / 68, 0, 1);
        postMat.uniforms.uSpeedBlur.value = isRaceActiveRef.current ? speedNormBlur * 0.022 : 0;

        // 1. Render scene color + hardware depth into postTarget
        renderer.setRenderTarget(postTarget);
        renderer.render(scene, camera);

        // 2. Compute half-resolution depth-aware SSAO contact occlusion
        if (ssaoData && postTarget.depthTexture) {
          ssaoData.ssaoMaterial.uniforms.uDepth.value = postTarget.depthTexture;
          ssaoData.ssaoMaterial.uniforms.uNear.value = camera.near;
          ssaoData.ssaoMaterial.uniforms.uFar.value = camera.far;
          renderer.setRenderTarget(ssaoData.ssaoRenderTarget);
          renderer.render(ssaoData.ssaoScene, ssaoData.ssaoCamera);
          postMat.uniforms.uSSAOTex.value = ssaoData.ssaoRenderTarget.texture;
          postMat.uniforms.uHasSSAO.value = 1.0;
        } else {
          postMat.uniforms.uHasSSAO.value = 0.0;
        }

        // 3. Composite FXAA + SSAO + Peripheral Speed Blur + ACES Filmic directly to screen
        renderer.setRenderTarget(null);
        renderer.render(postScene, postCam);
      } else {
        renderer.render(scene, camera);
      }
    };

    animationFrameId = requestAnimationFrame(animate);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (postTarget) {
        const rtW = Math.max(1, Math.floor(w * dpr));
        const rtH = Math.max(1, Math.floor(h * dpr));
        postTarget.setSize(rtW, rtH);
        if (postMat) {
          postMat.uniforms.uTexelSize.value.set(1 / rtW, 1 / rtH);
        }
      }
      if (ssaoData) {
        ssaoData.resize(w, h, dpr);
      }
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', handleResize);

    return () => {
      isDisposed = true;
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      disposables.forEach((d) => d.dispose());
      if (ssaoData) ssaoData.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (!m.userData.sharedCachedGeometry) {
            m.geometry?.dispose();
          }
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material?.dispose();
          }
        }
      });
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, [raceId, playerVehicle, difficulty, graphicsQuality, themeMode, trackLength, multiplayerSynced]);

  return (
    <div className="absolute inset-0 w-full h-full overflow-hidden">
      <div ref={mountRef} className="w-full h-full" />

      {/* Floating 3D-tracked Racer Callsigns */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
        {racersProp.map((racer) => (
          <div
            key={racer.id}
            ref={(el) => {
              if (el) labelRefs.current.set(racer.id, el);
              else labelRefs.current.delete(racer.id);
            }}
            style={{ opacity: 0 }}
            className={`absolute top-0 left-0 px-2 py-0.5 rounded-full text-[9px] font-mono font-black tracking-wider border backdrop-blur-sm transition-opacity duration-150 flex items-center gap-1 ${
              racer.isPlayer
                ? 'bg-[#FF4D3D]/85 text-white border-white/40 shadow-[0_0_12px_rgba(255,77,61,0.6)]'
                : 'bg-[#050812]/80 text-[#E2E8F0] border-white/15'
            }`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: racer.color }}
            />
            <span>{racer.isPlayer ? 'YOU' : racer.name.toUpperCase()}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

interface SSAOData {
  ssaoRenderTarget: THREE.WebGLRenderTarget;
  ssaoScene: THREE.Scene;
  ssaoCamera: THREE.OrthographicCamera;
  ssaoMaterial: THREE.ShaderMaterial;
  resize: (width: number, height: number, dpr: number) => void;
  dispose: () => void;
}

/**
 * Half-resolution symmetric horizon-pair SSAO pass (8 rotated taps) for
 * grounded contact occlusion under tires, wheel wells, barriers, and grandstands.
 */
function createSSAO(width: number, height: number, dpr: number): SSAOData {
  const ssaoW = Math.max(1, Math.floor(width * dpr * 0.5));
  const ssaoH = Math.max(1, Math.floor(height * dpr * 0.5));

  const ssaoRenderTarget = new THREE.WebGLRenderTarget(ssaoW, ssaoH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
  });

  const ssaoMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uDepth: { value: null as THREE.Texture | null },
      uResolution: { value: new THREE.Vector2(ssaoW, ssaoH) },
      uNear: { value: 0.1 },
      uFar: { value: 1000.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uDepth;
      uniform vec2 uResolution;
      uniform float uNear;
      uniform float uFar;
      varying vec2 vUv;

      float getLinearDepth(vec2 uv) {
        float raw = texture2D(uDepth, clamp(uv, 0.001, 0.999)).r;
        return (uNear * uFar) / max(0.0001, uFar - raw * (uFar - uNear));
      }

      void main() {
        float rawCenter = texture2D(uDepth, vUv).r;
        if (rawCenter >= 0.9998) {
          gl_FragColor = vec4(1.0);
          return;
        }

        float centerZ = getLinearDepth(vUv);
        // Limit SSAO computation to visible foreground circuit (< 140m)
        if (centerZ > 140.0) {
          gl_FragColor = vec4(1.0);
          return;
        }

        float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        float angle = noise * 6.2831853;
        vec2 texel = 1.0 / uResolution;
        float screenScale = clamp(12.0 / max(centerZ, 1.2), 1.5, 9.0);

        float occlusion = 0.0;
        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          float a = angle + fi * 0.785398; // 45 deg increments (symmetric pairs cover 360 deg)
          float r = (0.45 + fi * 0.25) * screenScale;
          vec2 dir = vec2(cos(a), sin(a)) * texel * r;

          float dPlus = getLinearDepth(vUv + dir);
          float dMinus = getLinearDepth(vUv - dir);

          // Average pair depth avoids false occlusion on flat sloped tarmac/hoods
          float pairAvg = (dPlus + dMinus) * 0.5;
          float diff = centerZ - pairAvg;
          float rangeCheck = smoothstep(1.35, 0.04, abs(centerZ - dPlus)) *
                             smoothstep(1.35, 0.04, abs(centerZ - dMinus));
          occlusion += smoothstep(0.025, 0.35, diff) * rangeCheck;
        }

        float distFade = 1.0 - smoothstep(85.0, 140.0, centerZ);
        float ssao = 1.0 - clamp((occlusion * 0.25) * 0.72 * distFade, 0.0, 0.62);
        gl_FragColor = vec4(vec3(ssao), 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });

  const ssaoScene = new THREE.Scene();
  const ssaoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const ssaoGeo = new THREE.PlaneGeometry(2, 2);
  ssaoScene.add(new THREE.Mesh(ssaoGeo, ssaoMaterial));

  return {
    ssaoRenderTarget,
    ssaoScene,
    ssaoCamera,
    ssaoMaterial,
    resize: (nextW: number, nextH: number, nextDpr: number) => {
      const rw = Math.max(1, Math.floor(nextW * nextDpr * 0.5));
      const rh = Math.max(1, Math.floor(nextH * nextDpr * 0.5));
      ssaoRenderTarget.setSize(rw, rh);
      ssaoMaterial.uniforms.uResolution.value.set(rw, rh);
    },
    dispose: () => {
      ssaoRenderTarget.dispose();
      ssaoGeo.dispose();
      ssaoMaterial.dispose();
    },
  };
}
