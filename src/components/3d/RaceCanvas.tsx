import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Racer, Vehicle, AIDifficulty, GraphicsQuality, ThemeMode } from '../../types/game';
import { VEHICLES } from '../../data/vehicles';
import { buildCarMesh, updateCarDynamics } from './CarMesh';
import { loadExternalCarModel } from './externalCarModels';
import {
  createAsphaltNormalTexture,
  createAsphaltRoughnessTexture,
  createCheckeredTexture,
  createContactShadowTexture,
  createDayCloudsGroup,
  createDayEnvTexture,
  createDaySkyDome,
  createDistanceMarkerTexture,
  createGlowSpriteTexture,
  createGrassTexture,
  createGravelTexture,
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

function addTracksideTimingPylons(
  scene: THREE.Scene,
  disposables: Array<{ dispose: () => void }>,
  zPos: number,
  accentHex: number,
  isDay: boolean,
  isStartLine = false,
) {
  const steelMat = new THREE.MeshStandardMaterial({
    color: isDay ? 0x334155 : 0x161c26,
    metalness: 0.78,
    roughness: 0.32,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    metalness: 0.35,
    roughness: 0.36,
  });
  const pillarGeo = new THREE.BoxGeometry(0.62, 6.2, 0.78);
  const wingGeo = new THREE.BoxGeometry(2.1, 0.42, 0.62);
  const stripeGeo = new THREE.BoxGeometry(1.9, 0.14, 0.68);
  const podGeo = new THREE.BoxGeometry(0.28, 2.2, 0.44);
  const podMat = new THREE.MeshStandardMaterial({ color: 0x0b0e14, metalness: 0.5, roughness: 0.4 });
  const bulbGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 16);
  bulbGeo.rotateX(Math.PI / 2);
  const bulbColor = isStartLine ? new THREE.Color(1.5, 0.22, 0.14) : new THREE.Color(1.4, 1.05, 0.25);
  const bulbMat = new THREE.MeshBasicMaterial({ color: bulbColor });

  [-10.45, 10.45].forEach((x) => {
    const inward = x > 0 ? -1 : 1;
    const pylon = new THREE.Mesh(pillarGeo, steelMat);
    pylon.position.set(x, 3.1, zPos);
    pylon.castShadow = true;
    scene.add(pylon);

    // Side-cantilevered timing wing (open sky above lanes — no overhead bridge)
    const wing = new THREE.Mesh(wingGeo, steelMat);
    wing.position.set(x + inward * 0.95, 5.85, zPos);
    wing.castShadow = true;
    scene.add(wing);

    const stripe = new THREE.Mesh(stripeGeo, accentMat);
    stripe.position.set(x + inward * 0.95, 6.08, zPos);
    scene.add(stripe);

    const pod = new THREE.Mesh(podGeo, podMat);
    pod.position.set(x + inward * 0.42, 4.35, zPos);
    scene.add(pod);

    for (let i = 0; i < 4; i++) {
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(x + inward * 0.42, 3.62 + i * 0.46, zPos - 0.23);
      scene.add(bulb);
    }
  });

  disposables.push(steelMat, accentMat, pillarGeo, wingGeo, stripeGeo, podGeo, podMat, bulbGeo, bulbMat);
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

    // 1. Scene & Horizon-Matched Atmospheric Depth Fog
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isDay ? 0x8ec5fc : 0x5b6c82);
    scene.fog = new THREE.FogExp2(
      isDay ? 0xc2dcf8 : 0x5b6c82,
      graphicsQuality === 'low' ? 0.0022 : 0.0015,
    );

    // 2. Low, Close Third-Person Chase Camera
    const camera = new THREE.PerspectiveCamera(56, width / height, 0.1, 1000);
    camera.position.set(0, 2.04, -5.45);

    // 3. Crisp Native Hardware MSAA Renderer + ACES Filmic Tone Mapping + Soft Shadows
    const renderer = new THREE.WebGLRenderer({
      antialias: graphicsQuality !== 'low',
      powerPreference: 'high-performance',
    });
    const dpr = Math.min(
      window.devicePixelRatio || 1,
      graphicsQuality === 'high' ? 2 : graphicsQuality === 'medium' ? 1.3 : 1,
    );

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isDay ? 1.06 : 1.16;
    renderer.shadowMap.enabled = graphicsQuality !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    // 4. Baked Static Environment Map for Realistic Sky/Sun Reflections on Car Paint
    const envTex = isDay ? createDayEnvTexture(renderer) : createMoodyDaylightEnvTexture(renderer);
    scene.environment = envTex;

    const disposables: Array<{ dispose: () => void }> = [envTex];

    // 5. Sky Dome + Warm Solar Corona Halo
    const skyDome = isDay ? createDaySkyDome() : createMoodyDaylightSkyDome();
    scene.add(skyDome);

    const sunGlowTex = createSunGlowSpriteTexture();
    const sunSpriteMat = new THREE.SpriteMaterial({
      map: sunGlowTex,
      color: isDay ? 0xfff5dc : 0xffcfa0,
      transparent: true,
      opacity: isDay ? 0.65 : 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const sunSprite = new THREE.Sprite(sunSpriteMat);
    sunSprite.scale.set(95, 95, 1);
    sunSprite.position.set(175, 118, 280);
    scene.add(sunSprite);
    disposables.push(sunGlowTex, sunSpriteMat);

    if (isDay) {
      const cloudCount =
        graphicsQuality === 'low'
          ? 10
          : graphicsQuality === 'medium'
          ? Math.min(20, Math.max(10, Math.round(trackLength / 200)))
          : Math.min(36, Math.max(18, Math.round(trackLength / 110)));
      const clouds = createDayCloudsGroup(cloudCount, 140, -30, trackLength + 200, 48, 92);
      scene.add(clouds.group);
      disposables.push(clouds);
    }

    // 6. Lighting: Sky/Ground Hemisphere + Tight Razor-Sharp Directional Sun Shadows + Cool Rim Fill
    const hemi = new THREE.HemisphereLight(
      isDay ? 0xa5ccfa : 0x8ca4c4,
      isDay ? 0x3b4d2b : 0x222933,
      isDay ? 0.95 : 0.88,
    );
    scene.add(hemi);

    const sunDir = new THREE.DirectionalLight(isDay ? 0xfff3d6 : 0xffe4c4, isDay ? 2.5 : 2.35);
    sunDir.position.set(26, 32, 26);
    if (graphicsQuality !== 'low') {
      sunDir.castShadow = true;
      const shadowRes = graphicsQuality === 'high' ? 2048 : 1024;
      sunDir.shadow.mapSize.set(shadowRes, shadowRes);
      sunDir.shadow.camera.near = 2;
      sunDir.shadow.camera.far = 115;
      sunDir.shadow.camera.left = -13;
      sunDir.shadow.camera.right = 13;
      sunDir.shadow.camera.top = 56;
      sunDir.shadow.camera.bottom = -14;
      sunDir.shadow.bias = -0.00035;
      sunDir.shadow.normalBias = 0.018;
    }
    scene.add(sunDir);
    scene.add(sunDir.target);

    if (graphicsQuality !== 'low') {
      const rimFill = new THREE.DirectionalLight(isDay ? 0xbae6fd : 0x8ab0d8, 0.58);
      rimFill.position.set(-22, 16, -18);
      scene.add(rimFill);
    }

    // 7. Track Surface, Textured Grass Terrain, Gravel Runoff, Curbs & Armco Barriers
    const trackTotalLen = trackLength + 180;
    const trackCenterZ = trackLength / 2 + 25;

    // Roadside grass terrain
    const grassTex = createGrassTexture(isDay);
    grassTex.repeat.set(34, Math.max(20, Math.round(trackTotalLen / 16)));
    const terrainGeo = new THREE.PlaneGeometry(560, trackTotalLen + 260);
    terrainGeo.rotateX(-Math.PI / 2);
    const isLowGfx = graphicsQuality === 'low';
    const terrainMat = isLowGfx
      ? new THREE.MeshLambertMaterial({ map: grassTex })
      : new THREE.MeshStandardMaterial({
          map: grassTex,
          roughness: 0.94,
          metalness: 0.02,
          envMapIntensity: 0.25,
        });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.position.set(0, -0.04, trackCenterZ);
    terrain.receiveShadow = !isLowGfx;
    scene.add(terrain);
    disposables.push(grassTex, terrainGeo, terrainMat);

    // Paved outer trackside tarmac aprons & gravel runoff shoulders flanking both curbs
    const apronGeo = new THREE.PlaneGeometry(0.85, trackTotalLen);
    apronGeo.rotateX(-Math.PI / 2);
    const apronMat = isLowGfx
      ? new THREE.MeshLambertMaterial({ color: isDay ? 0x333c4a : 0x212733 })
      : new THREE.MeshStandardMaterial({
          color: isDay ? 0x333c4a : 0x212733,
          roughness: 0.78,
          metalness: 0.06,
        });
    [-10.05, 10.05].forEach((x) => {
      const apron = new THREE.Mesh(apronGeo, apronMat);
      apron.position.set(x, -0.006, trackCenterZ);
      apron.receiveShadow = !isLowGfx;
      scene.add(apron);
    });
    disposables.push(apronGeo, apronMat);

    const gravelTex = createGravelTexture(isDay);
    gravelTex.repeat.set(1, Math.max(28, Math.round(trackTotalLen / 8)));
    const gravelGeo = new THREE.PlaneGeometry(1.45, trackTotalLen);
    gravelGeo.rotateX(-Math.PI / 2);
    const gravelMat = isLowGfx
      ? new THREE.MeshLambertMaterial({ map: gravelTex })
      : new THREE.MeshStandardMaterial({
          map: gravelTex,
          roughness: 0.92,
          metalness: 0.04,
          envMapIntensity: 0.25,
        });
    [-11.05, 11.05].forEach((x) => {
      const gravel = new THREE.Mesh(gravelGeo, gravelMat);
      gravel.position.set(x, -0.015, trackCenterZ);
      gravel.receiveShadow = !isLowGfx;
      scene.add(gravel);
    });
    disposables.push(gravelTex, gravelGeo, gravelMat);

    // High-Res 1024x1024 Asphalt (full normal+roughness PBR on medium/high; fast Lambert on low)
    const asphaltTex = createRaceAsphaltTexture(isDay);
    const asphaltRepeatZ = Math.max(18, Math.round(trackTotalLen / 18));
    asphaltTex.repeat.set(1, asphaltRepeatZ);

    const trackGeo = new THREE.PlaneGeometry(17.8, trackTotalLen);
    trackGeo.rotateX(-Math.PI / 2);
    let trackMat: THREE.Material;
    if (isLowGfx) {
      trackMat = new THREE.MeshLambertMaterial({ map: asphaltTex });
    } else {
      const asphaltNormalTex = createAsphaltNormalTexture();
      const asphaltRoughTex = createAsphaltRoughnessTexture();
      asphaltRoughTex.repeat.set(1, asphaltRepeatZ);
      asphaltNormalTex.repeat.set(3, Math.max(36, Math.round(trackTotalLen / 6)));
      trackMat = new THREE.MeshStandardMaterial({
        map: asphaltTex,
        normalMap: asphaltNormalTex,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughnessMap: asphaltRoughTex,
        roughness: 0.72,
        metalness: 0.04,
        envMapIntensity: 0.62,
      });
      disposables.push(asphaltNormalTex, asphaltRoughTex);
    }
    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    trackMesh.position.set(0, 0, trackCenterZ);
    trackMesh.receiveShadow = !isLowGfx;
    scene.add(trackMesh);
    disposables.push(asphaltTex, trackGeo, trackMat);

    // Painted Rumble Curbs along both track edges
    const curbTex = createRaceCurbTexture(isDay);
    curbTex.repeat.set(1, Math.max(28, Math.round(trackTotalLen / 10)));
    const curbGeo = new THREE.BoxGeometry(0.95, 0.06, trackTotalLen);
    const curbMat = isLowGfx
      ? new THREE.MeshLambertMaterial({ map: curbTex })
      : new THREE.MeshStandardMaterial({
          map: curbTex,
          roughness: 0.72,
          metalness: 0.05,
        });
    [-9.25, 9.25].forEach((x) => {
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(x, 0.022, trackCenterZ);
      curb.receiveShadow = !isLowGfx;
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
    const baseWallGeo = new THREE.BoxGeometry(0.46, 0.44, trackTotalLen);
    const armcoGeo = new THREE.BoxGeometry(0.22, 0.34, trackTotalLen);
    [-11.65, 11.65].forEach((x) => {
      const wall = new THREE.Mesh(baseWallGeo, concreteMat);
      wall.position.set(x, 0.22, trackCenterZ);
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
      [-11.48, 11.48].forEach((x) => {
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

    // 8. Checkered Start & Finish Lines, Standing-Start Grid Boxes & Timing Pylons
    const checkerTex = createCheckeredTexture(20, 2);
    const checkerGeo = new THREE.PlaneGeometry(17.8, 1.85);
    checkerGeo.rotateX(-Math.PI / 2);
    const checkerMat = new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.62 });

    const startChecker = new THREE.Mesh(checkerGeo, checkerMat);
    startChecker.position.set(0, 0.015, 3.8);
    startChecker.receiveShadow = true;
    scene.add(startChecker);

    const finishChecker = new THREE.Mesh(checkerGeo, checkerMat);
    finishChecker.position.set(0, 0.015, trackLength);
    finishChecker.receiveShadow = true;
    scene.add(finishChecker);
    disposables.push(checkerTex, checkerGeo, checkerMat);

    // Painted FIA standing-start grid U-brackets cleanly behind the start line
    const gridBarFrontGeo = new THREE.PlaneGeometry(2.15, 0.16);
    gridBarFrontGeo.rotateX(-Math.PI / 2);
    const gridBarSideGeo = new THREE.PlaneGeometry(0.14, 1.85);
    gridBarSideGeo.rotateX(-Math.PI / 2);
    const gridMarkMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0xf8fafc : 0xe2e8f0,
      roughness: 0.64,
    });
    LANE_X.forEach((lx) => {
      const front = new THREE.Mesh(gridBarFrontGeo, gridMarkMat);
      front.position.set(lx, 0.013, 1.72);
      front.receiveShadow = true;
      scene.add(front);

      [-1.0, 1.0].forEach((sx) => {
        const side = new THREE.Mesh(gridBarSideGeo, gridMarkMat);
        side.position.set(lx + sx, 0.013, 0.85);
        side.receiveShadow = true;
        scene.add(side);
      });
    });
    disposables.push(gridBarFrontGeo, gridBarSideGeo, gridMarkMat);

    addTracksideTimingPylons(scene, disposables, 3.8, 0xff4d3d, isDay, true);
    addTracksideTimingPylons(scene, disposables, trackLength, 0xf5b942, isDay, false);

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

    // Mixed Broadleaf Deciduous Trees & Trackside Foliage Clumps (Instanced)
    const leafCount = Math.floor(treeCount * 0.45);
    if (leafCount > 0) {
      const leafTrunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 2.0, 6);
      const leafCrownGeo = new THREE.IcosahedronGeometry(1.72, 1);
      const leafMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.02,
      });
      const leafTrunkInst = new THREE.InstancedMesh(leafTrunkGeo, trunkMat, leafCount);
      const leafCrownInst = new THREE.InstancedMesh(leafCrownGeo, leafMat, leafCount);
      const leafPalette = isDay
        ? [new THREE.Color(0x2b6e35), new THREE.Color(0x3a7d3c), new THREE.Color(0x4b7f38)]
        : [new THREE.Color(0x263f26), new THREE.Color(0x2e4a2b), new THREE.Color(0x384f2b)];

      for (let i = 0; i < leafCount; i++) {
        const zPos = -10 + (i / leafCount) * (trackLength + 100);
        const isRight = i % 2 === 1;
        const xPos = (isRight ? 1 : -1) * (15.2 + ((i * 13) % 18));
        const sc = 0.85 + ((i * 7) % 5) * 0.14;
        dummy.position.set(xPos, 1.0 * sc, zPos);
        dummy.scale.set(sc, sc, sc);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.updateMatrix();
        leafTrunkInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(xPos, 2.65 * sc, zPos);
        dummy.scale.set(sc * 1.15, sc * 0.92, sc * 1.15);
        dummy.updateMatrix();
        leafCrownInst.setMatrixAt(i, dummy.matrix);
        leafCrownInst.setColorAt(i, leafPalette[i % leafPalette.length]);
      }
      if (leafCrownInst.instanceColor) leafCrownInst.instanceColor.needsUpdate = true;
      scene.add(leafTrunkInst);
      scene.add(leafCrownInst);
      disposables.push(leafTrunkGeo, leafCrownGeo, leafMat);
    }

    // Trackside Marshal Flag Stations & LED Warning Panels (Instanced)
    const marshalZSteps: number[] = [];
    for (let mz = 46; mz < trackLength; mz += 96) {
      marshalZSteps.push(mz);
    }
    if (marshalZSteps.length > 0) {
      const hutGeo = new THREE.BoxGeometry(1.1, 1.85, 1.1);
      const hutMat = new THREE.MeshStandardMaterial({ color: 0x222936, roughness: 0.7, metalness: 0.25 });
      const panelGeo = new THREE.BoxGeometry(0.14, 0.55, 0.72);
      const panelMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.74, 0.18) });

      const hutInst = new THREE.InstancedMesh(hutGeo, hutMat, marshalZSteps.length);
      const panelInst = new THREE.InstancedMesh(panelGeo, panelMat, marshalZSteps.length);
      marshalZSteps.forEach((mz, idx) => {
        const side = idx % 2 === 0 ? -1 : 1;
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.position.set(side * 12.6, 0.925, mz);
        dummy.updateMatrix();
        hutInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(side * 12.05, 1.75, mz);
        dummy.updateMatrix();
        panelInst.setMatrixAt(idx, dummy.matrix);
      });
      scene.add(hutInst);
      scene.add(panelInst);
      disposables.push(hutGeo, hutMat, panelGeo, panelMat);
    }

    // 9b. Stepped 3D Architectural Concrete Grandstands + Pit-Lane Garage Complex
    const standZSteps: number[] = [];
    for (let sz = 52; sz <= trackLength - 12; sz += 128) {
      standZSteps.push(sz);
    }
    if (standZSteps.length > 0) {
      const standCount = standZSteps.length * 2;
      const lowerTierGeo = new THREE.BoxGeometry(3.6, 1.8, 28);
      const upperTierGeo = new THREE.BoxGeometry(3.4, 3.6, 28);
      const tierMat = new THREE.MeshStandardMaterial({
        color: isDay ? 0x475569 : 0x222936,
        roughness: 0.86,
        metalness: 0.12,
      });
      const standRoofGeo = new THREE.BoxGeometry(8.2, 0.32, 29);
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

      const lowerInst = new THREE.InstancedMesh(lowerTierGeo, tierMat, standCount);
      const upperInst = new THREE.InstancedMesh(upperTierGeo, tierMat, standCount);
      const roofInst = new THREE.InstancedMesh(standRoofGeo, standRoofMat, standCount);
      const trimInst = new THREE.InstancedMesh(standTrimGeo, standTrimMat, standCount);

      let sIdx = 0;
      standZSteps.forEach((sz) => {
        [-19.5, 19.5].forEach((x) => {
          const inward = x > 0 ? -1 : 1;
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);

          dummy.position.set(x + inward * 1.6, 0.9, sz);
          dummy.updateMatrix();
          lowerInst.setMatrixAt(sIdx, dummy.matrix);

          dummy.position.set(x - inward * 1.6, 1.8, sz);
          dummy.updateMatrix();
          upperInst.setMatrixAt(sIdx, dummy.matrix);

          dummy.position.set(x, 4.4, sz);
          dummy.updateMatrix();
          roofInst.setMatrixAt(sIdx, dummy.matrix);

          dummy.position.set(x + inward * 4.1, 4.4, sz);
          dummy.updateMatrix();
          trimInst.setMatrixAt(sIdx, dummy.matrix);
          sIdx++;
        });
      });
      scene.add(lowerInst);
      scene.add(upperInst);
      scene.add(roofInst);
      scene.add(trimInst);
      disposables.push(lowerTierGeo, upperTierGeo, tierMat, standRoofGeo, standRoofMat, standTrimGeo, standTrimMat);
    }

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
        [-12.55, 12.55].forEach((x) => {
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
        [-11.2, 11.2].forEach((x) => {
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
      const lampMat = new THREE.MeshBasicMaterial({
        color: isDay ? new THREE.Color(1.0, 1.0, 1.0) : new THREE.Color(1.35, 1.28, 1.12),
      });
      const poolGlowTex = createGlowSpriteTexture();
      const poolGlowGeo = new THREE.PlaneGeometry(7.2, 11.5);
      poolGlowGeo.rotateX(-Math.PI / 2);
      const poolGlowMat = new THREE.MeshBasicMaterial({
        map: poolGlowTex,
        color: new THREE.Color(1.0, 0.88, 0.72),
        transparent: true,
        opacity: isDay ? 0.05 : 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const towerCount = towerZSteps.length * 2;
      const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, towerCount);
      const armInst = new THREE.InstancedMesh(armGeo, poleMat, towerCount);
      const lampInst = new THREE.InstancedMesh(lampGeo, lampMat, towerCount);
      const poolInst = new THREE.InstancedMesh(poolGlowGeo, poolGlowMat, towerCount);

      let tIdx = 0;
      towerZSteps.forEach((z) => {
        [-12.9, 12.9].forEach((x) => {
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

          dummy.position.set(x + sign * 3.6, 0.018, z);
          dummy.updateMatrix();
          poolInst.setMatrixAt(tIdx, dummy.matrix);
          tIdx++;
        });
      });
      scene.add(poleInst);
      scene.add(armInst);
      scene.add(lampInst);
      scene.add(poolInst);
      disposables.push(poleGeo, poleMat, armGeo, lampGeo, lampMat, poolGlowTex, poolGlowGeo, poolGlowMat);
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
        [-11.02, 11.02].forEach((x) => {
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

    // Distant Smooth Rolling Hills flanking the circuit & closing the far horizon cleanly well outside barriers
    const ridgeCount = graphicsQuality === 'low' ? 24 : 44;
    const ridgeGeo = new THREE.SphereGeometry(26, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.15,
    });
    const ridgeInst = new THREE.InstancedMesh(ridgeGeo, ridgeMat, ridgeCount);
    const ridgeCols = isDay
      ? [new THREE.Color(0x6c88a8), new THREE.Color(0x5b7696), new THREE.Color(0x7c96b4)]
      : [new THREE.Color(0x283648), new THREE.Color(0x314054), new THREE.Color(0x233040)];
    for (let i = 0; i < ridgeCount; i++) {
      const isHorizonCap = i >= ridgeCount - 6;
      if (isHorizonCap) {
        const idxCap = i - (ridgeCount - 6);
        const hx = -200 + idxCap * 80;
        const hz = trackLength + 170 + ((idxCap * 23) % 35);
        const hScale = 1.0 + ((idxCap * 7) % 3) * 0.22;
        dummy.position.set(hx, -2, hz);
        dummy.scale.set(hScale * 1.6, hScale * 0.58, hScale * 0.95);
        dummy.rotation.set(0, idxCap * 0.5, 0);
      } else {
        const isRight = i % 2 === 0;
        const rx = (isRight ? 1 : -1) * (108 + ((i * 29) % 48));
        const rz = -40 + (i / (ridgeCount - 6)) * (trackLength + 180);
        const rScale = 0.85 + ((i * 13) % 5) * 0.18;
        dummy.position.set(rx, -2, rz);
        dummy.scale.set(rScale * 1.05, rScale * 0.48, rScale * 1.85);
        dummy.rotation.set(0, i * 0.4, 0);
      }
      dummy.updateMatrix();
      ridgeInst.setMatrixAt(i, dummy.matrix);
      ridgeInst.setColorAt(i, ridgeCols[i % ridgeCols.length]);
    }
    ridgeInst.instanceMatrix.needsUpdate = true;
    if (ridgeInst.instanceColor) ridgeInst.instanceColor.needsUpdate = true;
    scene.add(ridgeInst);
    disposables.push(ridgeGeo, ridgeMat);

    // 10. Roadside Motion-Blur Speed Streaks (LineSegments along track shoulders)
    const streakCount = graphicsQuality === 'low' ? 24 : graphicsQuality === 'medium' ? 48 : 72;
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
      opacity: graphicsQuality === 'low' ? 0.78 : 0.62,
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

      if (vehicleSpec.modelUrl) {
        loadExternalCarModel(vehicleSpec.modelUrl, {
          primaryColor: racer.color,
          secondaryColor: racer.isPlayer ? '#F5B942' : '#475569',
          withNitroFlames: true,
          isRaceCar: true,
          graphicsQuality,
        })
          .then((externalModel) => {
            if (isDisposed) return;
            carRoot.userData.nitroFlames = externalModel.userData.nitroFlames;
            carRoot.userData.taillightMats = externalModel.userData.taillightMats;
            carRoot.add(externalModel);
          })
          .catch(() => {
            if (isDisposed) return;
            const fallbackMesh = buildCarMesh(vehicleSpec, {
              primaryColor: racer.color,
              secondaryColor: racer.isPlayer ? '#F5B942' : '#475569',
              withNitroFlames: true,
              withNightGroundFX: false,
              racePrototype: true,
              graphicsQuality,
            });
            carRoot.userData.nitroFlames = fallbackMesh.userData.nitroFlames;
            carRoot.userData.taillightMat = fallbackMesh.userData.taillightMat;
            carRoot.add(fallbackMesh);
          });
      } else {
        const fallbackMesh = buildCarMesh(vehicleSpec, {
          primaryColor: racer.color,
          secondaryColor: racer.isPlayer ? '#F5B942' : '#475569',
          withNitroFlames: true,
          withNightGroundFX: false,
          racePrototype: true,
          graphicsQuality,
        });
        carRoot.userData.nitroFlames = fallbackMesh.userData.nitroFlames;
        carRoot.userData.taillightMat = fallbackMesh.userData.taillightMat;
        carRoot.add(fallbackMesh);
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
          const targetCamZ = playerMesh.position.z - (5.45 + speedPullback * 0.72 + boostRatio * 0.28);
          const targetCamY = 2.04 - speedPullback * 0.1;

          // Subtle FOV widen as speed climbs for sense of acceleration
          const speedFOV = 56 + THREE.MathUtils.clamp((playerCurrentKmh - 6) * 0.17, 0, 16);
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
            playerMesh.position.y + 0.34,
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

      renderer.render(scene, camera);
    };

    animationFrameId = requestAnimationFrame(animate);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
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
