import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Racer, Vehicle, AIDifficulty, GraphicsQuality, ThemeMode } from '../../types/game';
import { VEHICLES } from '../../data/vehicles';
import { buildCarMesh, updateCarDynamics } from './CarMesh';
import {
  createAsphaltTexture,
  createCheckeredTexture,
  createCurbTexture,
  createDayAsphaltTexture,
  createDayCloudsGroup,
  createDayCurbTexture,
  createDayEnvTexture,
  createDayHorizonMistTexture,
  createDaySkyDome,
  createDaySkyscraperTexture,
  createGlowSpriteTexture,
  createHorizonMistTexture,
  createMidnightSkyDome,
  createSkyscraperTexture,
  createTrackEnvTexture,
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

    // 1. Scene & Atmospheric Fog (Night vs Sunlit Day Mode)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isDay ? 0x8ec5fc : 0x03050d);
    scene.fog = new THREE.FogExp2(
      isDay ? 0xcfe4fb : 0x060a18,
      isDay
        ? graphicsQuality === 'low' ? 0.0034 : 0.0016
        : graphicsQuality === 'low' ? 0.0044 : 0.0026,
    );

    // 2. Chase Camera
    const camera = new THREE.PerspectiveCamera(64, width / height, 0.1, 1000);
    camera.position.set(0, 3.85, -7.8);

    // 3. Renderer with ACES Filmic Tone Mapping
    const renderer = new THREE.WebGLRenderer({
      antialias: graphicsQuality !== 'low',
      powerPreference: 'high-performance',
    });
    const dpr = Math.min(window.devicePixelRatio || 1, graphicsQuality === 'high' ? 2 : 1.25);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isDay ? 1.0 : 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    if (graphicsQuality !== 'low') {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    container.appendChild(renderer.domElement);

    // 4. Environment Reflection Map + Bloom (Night only)
    const envTex = isDay ? createDayEnvTexture(renderer) : createTrackEnvTexture(renderer);
    scene.environment = envTex;

    const useBloom = !isDay && graphicsQuality !== 'low';
    const composerTarget = useBloom
      ? new THREE.WebGLRenderTarget(Math.floor(width * dpr), Math.floor(height * dpr), {
          type: THREE.HalfFloatType,
          samples: graphicsQuality === 'high' ? 4 : 0,
        })
      : null;
    const composer = useBloom && composerTarget ? new EffectComposer(renderer, composerTarget) : null;
    if (composer) {
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(width, height), 0.44, 0.36, 1.08));
      composer.addPass(new OutputPass());
    }

    const disposables: Array<{ dispose: () => void }> = [envTex];
    if (composerTarget) disposables.push(composerTarget);

    // 5. Sky Dome + Stars & Moon (Night) OR Sun & Volumetric Clouds (Day)
    const skyDome = isDay ? createDaySkyDome() : createMidnightSkyDome();
    scene.add(skyDome);

    if (isDay) {
      const cloudCount =
        graphicsQuality === 'low'
          ? Math.min(24, Math.max(10, Math.round(trackLength / 180)))
          : Math.min(48, Math.max(20, Math.round(trackLength / 90)));
      const clouds = createDayCloudsGroup(cloudCount, 140, -30, trackLength + 200, 48, 92);
      scene.add(clouds.group);
      disposables.push(clouds);

      const sunDiscGeo = new THREE.SphereGeometry(22, 24, 24);
      const sunDiscMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.96, 0.82) });
      const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
      sunDisc.position.set(160, 165, 520);
      scene.add(sunDisc);
      disposables.push(sunDiscGeo, sunDiscMat);
    } else {
      const starCount = graphicsQuality === 'low' ? 180 : 480;
      const starGeo = new THREE.BufferGeometry();
      const starPositions = new Float32Array(starCount * 3);
      for (let i = 0; i < starCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.44;
        const r = 640;
        starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
        starPositions[i * 3 + 1] = Math.cos(phi) * r + 25;
        starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
      }
      starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
      const starMat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 1.5, transparent: true, opacity: 0.8 });
      const stars = new THREE.Points(starGeo, starMat);
      scene.add(stars);

      const moonGeo = new THREE.SphereGeometry(18, 24, 24);
      const moonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.35, 1.65) });
      const moon = new THREE.Mesh(moonGeo, moonMat);
      moon.position.set(-140, 175, 520);
      scene.add(moon);
      disposables.push(starGeo, starMat, moonGeo, moonMat);
    }

    // 6. Lighting (Night Moonlight + Headlamps vs Sunlit Day Directional)
    const hemi = new THREE.HemisphereLight(
      isDay ? 0x93c5fd : 0x283a6b,
      isDay ? 0x365314 : 0x05070e,
      isDay ? 0.92 : 0.38,
    );
    scene.add(hemi);

    const moonDir = new THREE.DirectionalLight(isDay ? 0xfff4d6 : 0x93c5fd, isDay ? 2.3 : 0.92);
    moonDir.position.set(isDay ? 34 : -28, isDay ? 52 : 42, 40);
    if (graphicsQuality !== 'low') {
      moonDir.castShadow = true;
      moonDir.shadow.mapSize.set(1024, 1024);
      moonDir.shadow.camera.near = 2;
      moonDir.shadow.camera.far = 160;
      moonDir.shadow.camera.left = -28;
      moonDir.shadow.camera.right = 28;
      moonDir.shadow.camera.top = 45;
      moonDir.shadow.camera.bottom = -45;
    }
    scene.add(moonDir);
    scene.add(moonDir.target);

    const playerHeadSpot = new THREE.SpotLight(0xdbeafe, isDay ? 0 : 65, 75, Math.PI / 4.2, 0.65, 1.4);
    if (!isDay) {
      scene.add(playerHeadSpot);
      scene.add(playerHeadSpot.target);
    }

    const playerChaseFill = new THREE.PointLight(isDay ? 0xffffff : 0x60a5fa, isDay ? 0 : 10, 16, 1.4);
    if (!isDay) {
      scene.add(playerChaseFill);
    }

    // 7. Terrain, Asphalt Track, Curbs & Barriers
    const trackTotalLen = trackLength + 160;
    const trackCenterZ = trackLength / 2 + 20;

    const valleyGeo = new THREE.PlaneGeometry(540, trackTotalLen + 220);
    valleyGeo.rotateX(-Math.PI / 2);
    const valleyMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x264d2b : 0x03050c,
      roughness: 0.96,
      metalness: 0.04,
    });
    const valley = new THREE.Mesh(valleyGeo, valleyMat);
    valley.position.set(0, -0.05, trackCenterZ);
    valley.receiveShadow = true;
    scene.add(valley);
    disposables.push(valleyGeo, valleyMat);

    const asphaltTex = isDay ? createDayAsphaltTexture() : createAsphaltTexture();
    asphaltTex.repeat.set(1, Math.max(16, Math.round(trackTotalLen / 20)));
    const trackGeo = new THREE.PlaneGeometry(17.6, trackTotalLen);
    trackGeo.rotateX(-Math.PI / 2);
    const trackMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: isDay ? 0.58 : 0.24,
      metalness: isDay ? 0.12 : 0.34,
      envMapIntensity: isDay ? 0.55 : 1.05,
    });
    const trackMesh = new THREE.Mesh(trackGeo, trackMat);
    trackMesh.position.set(0, 0, trackCenterZ);
    trackMesh.receiveShadow = true;
    scene.add(trackMesh);
    disposables.push(asphaltTex, trackGeo, trackMat);

    const curbTex = isDay ? createDayCurbTexture() : createCurbTexture();
    curbTex.repeat.set(1, Math.max(24, Math.round(trackTotalLen / 11)));
    const curbGeo = new THREE.BoxGeometry(0.95, 0.05, trackTotalLen);
    const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.72 });
    [-9.25, 9.25].forEach((x) => {
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(x, 0.02, trackCenterZ);
      curb.receiveShadow = true;
      scene.add(curb);
    });
    disposables.push(curbTex, curbGeo, curbMat);

    const dashCountPerLane = Math.floor((trackLength + 80) / 10);
    const dashGeo = new THREE.BoxGeometry(0.13, 0.015, 4.0);
    const dashMat = new THREE.MeshStandardMaterial({ color: isDay ? 0xe2e8f0 : 0x94a3b8, roughness: 0.55 });
    const dashInstanced = new THREE.InstancedMesh(dashGeo, dashMat, dashCountPerLane * 4);
    const dummy = new THREE.Object3D();
    let dIdx = 0;
    for (let l = 1; l < 5; l++) {
      const lineX = -8 + l * 3.2;
      for (let i = 0; i < dashCountPerLane; i++) {
        dummy.position.set(lineX, 0.012, -20 + i * 10);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        dashInstanced.setMatrixAt(dIdx++, dummy.matrix);
      }
    }
    scene.add(dashInstanced);
    disposables.push(dashGeo, dashMat);

    if (!isDay) {
      const studGeo = new THREE.BoxGeometry(0.14, 0.035, 0.18);
      const studMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.3, 1.85) });
      const studInstanced = new THREE.InstancedMesh(studGeo, studMat, dashCountPerLane * 4);
      let sIdx = 0;
      for (let l = 1; l < 5; l++) {
        const lineX = -8 + l * 3.2;
        for (let i = 0; i < dashCountPerLane; i++) {
          dummy.position.set(lineX, 0.018, -17.5 + i * 10);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          studInstanced.setMatrixAt(sIdx++, dummy.matrix);
        }
      }
      scene.add(studInstanced);
      disposables.push(studGeo, studMat);
    }

    const chevronGeo = new THREE.BoxGeometry(0.85, 0.018, 0.16);
    const chevronMat = new THREE.MeshBasicMaterial({
      color: isDay ? new THREE.Color(0.08, 0.58, 0.92) : new THREE.Color(0.25, 1.35, 2.0),
    });
    const chevronZSteps: number[] = [];
    for (let z = 35; z < trackLength - 15; z += 45) {
      chevronZSteps.push(z);
    }
    if (chevronZSteps.length > 0) {
      const chevronInst = new THREE.InstancedMesh(chevronGeo, chevronMat, chevronZSteps.length * 2);
      let cIdx = 0;
      chevronZSteps.forEach((z) => {
        [-1, 1].forEach((side) => {
          dummy.position.set(side * 0.34, 0.015, z);
          dummy.rotation.set(0, side * -0.55, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          chevronInst.setMatrixAt(cIdx++, dummy.matrix);
        });
      });
      scene.add(chevronInst);
    }
    disposables.push(chevronGeo, chevronMat);

    const barrierMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x94a3b8 : 0x0f1420,
      metalness: isDay ? 0.55 : 0.82,
      roughness: 0.35,
    });
    const railGeo = new THREE.BoxGeometry(0.42, 0.78, trackTotalLen);
    [-10.0, 10.0].forEach((x) => {
      const rail = new THREE.Mesh(railGeo, barrierMat);
      rail.position.set(x, 0.39, trackCenterZ);
      rail.receiveShadow = true;
      scene.add(rail);
    });

    const neonLeftMat = new THREE.MeshBasicMaterial({
      color: isDay ? new THREE.Color(0.88, 0.22, 0.22) : new THREE.Color(1.75, 0.28, 0.25),
    });
    const neonRightMat = new THREE.MeshBasicMaterial({
      color: isDay ? new THREE.Color(0.06, 0.55, 0.88) : new THREE.Color(0.22, 1.4, 2.05),
    });
    const neonGeo = new THREE.BoxGeometry(0.06, 0.06, trackTotalLen);
    const neonL = new THREE.Mesh(neonGeo, neonLeftMat);
    neonL.position.set(-9.76, 0.8, trackCenterZ);
    scene.add(neonL);
    const neonR = new THREE.Mesh(neonGeo, neonRightMat);
    neonR.position.set(9.76, 0.8, trackCenterZ);
    scene.add(neonR);
    disposables.push(barrierMat, railGeo, neonLeftMat, neonRightMat, neonGeo);

    // 8. Checkered Start & Finish Lines + Gantry Arches
    const checkerTex = createCheckeredTexture(20, 3);
    const checkerGeo = new THREE.PlaneGeometry(17.6, 3.2);
    checkerGeo.rotateX(-Math.PI / 2);
    const checkerMat = new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.5 });

    const startChecker = new THREE.Mesh(checkerGeo, checkerMat);
    startChecker.position.set(0, 0.02, 2.5);
    scene.add(startChecker);

    const finishChecker = new THREE.Mesh(checkerGeo, checkerMat);
    finishChecker.position.set(0, 0.02, trackLength);
    scene.add(finishChecker);
    disposables.push(checkerTex, checkerGeo, checkerMat);

    const buildGantry = (zPos: number, bannerColor: THREE.Color) => {
      const pillarGeo = new THREE.BoxGeometry(0.9, 7.2, 0.9);
      const pillarMat = new THREE.MeshStandardMaterial({
        color: isDay ? 0x334155 : 0x0d111c,
        metalness: 0.7,
        roughness: 0.35,
      });
      const stripGeo = new THREE.BoxGeometry(0.14, 5.6, 0.14);
      const stripMat = new THREE.MeshBasicMaterial({ color: bannerColor });
      [-10.2, 10.2].forEach((x) => {
        const p = new THREE.Mesh(pillarGeo, pillarMat);
        p.position.set(x, 3.6, zPos);
        scene.add(p);

        const strip = new THREE.Mesh(stripGeo, stripMat);
        strip.position.set(x > 0 ? x - 0.48 : x + 0.48, 3.4, zPos - 0.42);
        scene.add(strip);
      });

      const beamGeo = new THREE.BoxGeometry(21.4, 1.35, 0.9);
      const beamMat = new THREE.MeshStandardMaterial({
        color: isDay ? 0x1e293b : 0x080b14,
        metalness: 0.65,
        roughness: 0.35,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(0, 6.6, zPos);
      scene.add(beam);

      const ledGeo = new THREE.BoxGeometry(19.2, 0.36, 0.98);
      const ledMat = new THREE.MeshBasicMaterial({ color: bannerColor });
      const led = new THREE.Mesh(ledGeo, ledMat);
      led.position.set(0, 6.6, zPos);
      scene.add(led);

      disposables.push(pillarGeo, pillarMat, stripGeo, stripMat, beamGeo, beamMat, ledGeo, ledMat);
    };

    buildGantry(2.5, isDay ? new THREE.Color(0.95, 0.3, 0.24) : new THREE.Color(1.7, 0.35, 0.25));
    buildGantry(trackLength, isDay ? new THREE.Color(0.96, 0.72, 0.15) : new THREE.Color(1.9, 1.35, 0.3));

    const mileGeo = new THREE.BoxGeometry(0.28, 2.2, 0.55);
    const mileMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x334155 : 0x0e1424,
      metalness: 0.65,
      roughness: 0.4,
    });
    const mileLedGeo = new THREE.BoxGeometry(0.32, 0.28, 0.58);
    const mileLedMat = new THREE.MeshBasicMaterial({
      color: isDay ? new THREE.Color(0.96, 0.68, 0.12) : new THREE.Color(1.5, 1.15, 0.25),
    });
    disposables.push(mileGeo, mileMat, mileLedGeo, mileLedMat);

    const mileZSteps: number[] = [];
    for (let mz = 100; mz < trackLength; mz += 100) {
      mileZSteps.push(mz);
    }
    if (mileZSteps.length > 0) {
      const postInst = new THREE.InstancedMesh(mileGeo, mileMat, mileZSteps.length * 2);
      const capInst = new THREE.InstancedMesh(mileLedGeo, mileLedMat, mileZSteps.length * 2);
      let mIdx = 0;
      mileZSteps.forEach((mz) => {
        [-10.6, 10.6].forEach((x) => {
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.position.set(x, 1.1, mz);
          dummy.updateMatrix();
          postInst.setMatrixAt(mIdx, dummy.matrix);

          dummy.position.set(x, 2.0, mz);
          dummy.updateMatrix();
          capInst.setMatrixAt(mIdx, dummy.matrix);
          mIdx += 1;
        });
      });
      scene.add(postInst);
      scene.add(capInst);
    }

    // 9. Highway Light Poles + Road Pools (Night) - instanced for smooth 4-min tracks
    const towerInterval = graphicsQuality === 'low' ? 110 : 62;
    const poleGeo = new THREE.CylinderGeometry(0.14, 0.2, 10.5, 8);
    const poleMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x475569 : 0x111827,
      metalness: 0.75,
      roughness: 0.35,
    });
    const armGeo = new THREE.BoxGeometry(2.6, 0.14, 0.22);
    const bulbGeo = new THREE.BoxGeometry(1.4, 0.08, 0.28);
    const lampMat = new THREE.MeshBasicMaterial({
      color: isDay ? new THREE.Color(0.88, 0.92, 0.98) : new THREE.Color(1.45, 1.75, 2.15),
    });

    const glowTex = createGlowSpriteTexture();
    const poolGeo = new THREE.PlaneGeometry(11, 11);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: 0x7dd3fc,
      transparent: true,
      opacity: isDay ? 0 : 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(poleGeo, poleMat, armGeo, bulbGeo, lampMat, glowTex, poolGeo, poolMat);

    const towerZSteps: number[] = [];
    for (let z = 30; z <= trackLength + 30; z += towerInterval) {
      towerZSteps.push(z);
    }
    if (towerZSteps.length > 0) {
      const towerCount = towerZSteps.length * 2;
      const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, towerCount);
      const armInst = new THREE.InstancedMesh(armGeo, poleMat, towerCount);
      const bulbInst = new THREE.InstancedMesh(bulbGeo, lampMat, towerCount);
      const poolInst = !isDay ? new THREE.InstancedMesh(poolGeo, poolMat, towerCount) : null;

      let tIdx = 0;
      towerZSteps.forEach((z) => {
        [-11.8, 11.8].forEach((x) => {
          const sign = x < 0 ? 1 : -1;
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);

          dummy.position.set(x, 5.25, z);
          dummy.updateMatrix();
          poleInst.setMatrixAt(tIdx, dummy.matrix);

          dummy.position.set(x + sign * 1.25, 10.45, z);
          dummy.updateMatrix();
          armInst.setMatrixAt(tIdx, dummy.matrix);

          dummy.position.set(x + sign * 1.8, 10.35, z);
          dummy.updateMatrix();
          bulbInst.setMatrixAt(tIdx, dummy.matrix);

          if (poolInst) {
            dummy.position.set(x + sign * 4.4, 0.016, z);
            dummy.updateMatrix();
            poolInst.setMatrixAt(tIdx, dummy.matrix);
          }
          tIdx += 1;
        });
      });
      scene.add(poleInst);
      scene.add(armInst);
      scene.add(bulbInst);
      if (poolInst) scene.add(poolInst);
    }

    // Grandstands flanking Start & Finish
    const standGeo = new THREE.BoxGeometry(7, 4.5, 36);
    const standMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x334155 : 0x0b101d,
      roughness: 0.75,
      metalness: 0.3,
    });
    const roofGeo = new THREE.BoxGeometry(8.2, 0.3, 37);
    const roofTrimMat = new THREE.MeshBasicMaterial({
      color: isDay ? new THREE.Color(0.08, 0.52, 0.88) : new THREE.Color(0.25, 1.15, 1.85),
    });
    [22, trackLength - 18].forEach((z) => {
      [-17, 17].forEach((x) => {
        const stand = new THREE.Mesh(standGeo, standMat);
        stand.position.set(x, 2.25, z);
        scene.add(stand);

        const roof = new THREE.Mesh(roofGeo, roofTrimMat);
        roof.position.set(x, 4.7, z);
        scene.add(roof);
      });
    });
    disposables.push(standGeo, standMat, roofGeo, roofTrimMat);

    // City Skyline (Glass Towers in Day vs Illuminated Windows at Night)
    if (graphicsQuality !== 'low') {
      const skyTex = isDay ? createDaySkyscraperTexture() : createSkyscraperTexture();
      const bldgCount = Math.min(160, Math.max(38, Math.round(trackLength / 32)));
      const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
      const bldgMat = isDay
        ? new THREE.MeshStandardMaterial({ map: skyTex, roughness: 0.35, metalness: 0.35 })
        : new THREE.MeshBasicMaterial({ map: skyTex, color: 0x8ea0ba });
      const bldgInst = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgCount);
      for (let i = 0; i < bldgCount; i++) {
        const isRight = i % 2 === 0;
        const bx = (isRight ? 1 : -1) * (40 + (i % 5) * 14);
        const bz = (i / bldgCount) * (trackLength + 200);
        const bh = 22 + ((i * 13) % 44);
        const bw = 11 + ((i * 7) % 12);
        dummy.position.set(bx, bh / 2 - 0.2, bz);
        dummy.scale.set(bw, bh, bw);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        bldgInst.setMatrixAt(i, dummy.matrix);
      }
      scene.add(bldgInst);

      const trackMistTex = isDay ? createDayHorizonMistTexture() : createHorizonMistTexture();
      const trackMistGeo = new THREE.PlaneGeometry(trackTotalLen + 220, 18);
      const trackMistMat = new THREE.MeshBasicMaterial({
        map: trackMistTex,
        transparent: true,
        opacity: isDay ? 0.65 : 0.52,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      [-34, 34].forEach((x) => {
        const mist = new THREE.Mesh(trackMistGeo, trackMistMat);
        mist.rotation.y = Math.PI / 2;
        mist.position.set(x, 7.5, trackCenterZ);
        scene.add(mist);
      });
      disposables.push(skyTex, bldgGeo, bldgMat, trackMistTex, trackMistGeo, trackMistMat);
    }

    // Trackside Pines (Lush Green in Day vs Dark Midnight Silhouettes at Night)
    const treeCount =
      graphicsQuality === 'low'
        ? Math.min(90, Math.max(30, Math.round(trackLength / 50)))
        : Math.min(260, Math.max(64, Math.round(trackLength / 22)));
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.8, 6);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x5c4033 : 0x0b0e17,
      roughness: 0.9,
    });
    const crownGeo = new THREE.ConeGeometry(1.75, 4.4, 6);
    const crownMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x15803d : 0x08131a,
      roughness: 0.85,
    });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);

    for (let i = 0; i < treeCount; i++) {
      const zPos = (i / treeCount) * (trackLength + 100);
      const isRight = i % 2 === 0;
      const xPos = (isRight ? 1 : -1) * (16 + ((i * 17) % 14));
      const scale = 0.85 + ((i * 11) % 5) * 0.12;

      dummy.position.set(xPos, 1.4 * scale, zPos);
      dummy.scale.set(scale, scale, scale);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(xPos, 4.0 * scale, zPos);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);
    }
    scene.add(trunkInst);
    scene.add(crownInst);
    disposables.push(trunkGeo, trunkMat, crownGeo, crownMat);

    // 10. Speed Wind-Streak Particles
    const streakCount = graphicsQuality === 'low' ? 25 : 65;
    const streakGeo = new THREE.BufferGeometry();
    const streakPos = new Float32Array(streakCount * 6);
    const streakSeeds = new Float32Array(streakCount * 3);
    for (let i = 0; i < streakCount; i++) {
      streakSeeds[i * 3] = (Math.random() - 0.5) * 24;
      streakSeeds[i * 3 + 1] = 0.6 + Math.random() * 5.2;
      streakSeeds[i * 3 + 2] = Math.random() * 45;
    }
    streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
    const streakMat = new THREE.LineBasicMaterial({
      color: isDay ? 0xf8fafc : 0x7dd3fc,
      transparent: true,
      opacity: 0.0,
    });
    const speedStreaks = new THREE.LineSegments(streakGeo, streakMat);
    scene.add(speedStreaks);
    disposables.push(streakGeo, streakMat);

    // 11. Build All 5 Cars (Night ground beams in Night mode; real sun shadows in Day mode)
    const carGroupMap = new Map<string, THREE.Group>();
    racersRef.current.forEach((racer) => {
      let vehicleSpec = playerVehicle;
      if (!racer.isPlayer) {
        const found = VEHICLES.find((v) => v.id === racer.vehicleId);
        if (found) vehicleSpec = found;
      }
      const carMesh = buildCarMesh(vehicleSpec, {
        primaryColor: racer.color,
        withNitroFlames: true,
        withNightGroundFX: !isDay,
      });
      const initialX = LANE_X[racer.lane] ?? 0;
      carMesh.position.set(initialX, 0, 0);
      scene.add(carMesh);
      carGroupMap.set(racer.id, carMesh);
    });

    // 12. Equalized AI Pacing & 1:1 WPM-to-KM/H Animation Loop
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

      // Decay temporary vehicle surge boost smoothly back to 1:1 WPM = KM/H
      activeSurgeRef.current = THREE.MathUtils.lerp(activeSurgeRef.current, 0, delta * 2.2);

      let botIdx = 0;
      currentRacers.forEach((racer) => {
        const mesh = carGroupMap.get(racer.id);

        if (isRaceActiveRef.current && !racer.finished) {
          if (racer.isPlayer) {
            // Smoothly coast speed & real displayed WPM down if player stops typing (>2.8s)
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
          const accelPitch = THREE.MathUtils.clamp(-accelDiff * 0.045, -0.045, 0.032);
          updateCarDynamics(
            mesh,
            wheelAngle,
            isRaceActiveRef.current ? nitroRatio : 0,
            tSec,
            isRaceActiveRef.current ? accelPitch : 0,
          );
        }
      });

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

      // Elevated Chase Camera + Moving Headlights + Shadow Frustum
      if (playerRacer) {
        const playerMesh = carGroupMap.get(playerRacer.id);
        if (playerMesh) {
          moonDir.position.set(isDay ? 34 : -28, isDay ? 52 : 42, playerMesh.position.z + 30);
          moonDir.target.position.set(0, 0, playerMesh.position.z + 10);

          playerHeadSpot.position.set(playerMesh.position.x, 1.1, playerMesh.position.z + 2.0);
          playerHeadSpot.target.position.set(playerMesh.position.x, 0.0, playerMesh.position.z + 28);

          playerChaseFill.position.set(playerMesh.position.x, 2.5, playerMesh.position.z - 4.2);

          const boostRatio = THREE.MathUtils.clamp((playerTargetKmh - 26) / 55, 0, 1);
          const speedPullback = THREE.MathUtils.clamp((playerCurrentKmh - 14) / 78, 0, 1);
          const targetCamX = playerMesh.position.x * 0.5;
          const targetCamZ = playerMesh.position.z - (7.35 + speedPullback * 1.35 + boostRatio * 0.45);
          const targetCamY = 3.85 - speedPullback * 0.22;

          const speedFOV = 60 + Math.min(Math.max(playerCurrentKmh - 10, 0) * 0.26, 26);
          camera.fov = THREE.MathUtils.lerp(camera.fov, speedFOV, delta * 4.5);
          camera.updateProjectionMatrix();

          const shakeMag = playerCurrentKmh > 38 ? 0.032 * Math.min(playerCurrentKmh / 80, 1.4) : 0;
          const shakeX = (Math.random() - 0.5) * shakeMag;
          const shakeY = (Math.random() - 0.5) * shakeMag;

          camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX + shakeX, delta * 6);
          camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY + shakeY, delta * 6);
          camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, delta * 10);

          // Lower look target slightly so player car sits comfortably above the bottom HUD console!
          camera.lookAt(
            playerMesh.position.x * 0.35,
            playerMesh.position.y + 0.15,
            playerMesh.position.z + 11.5,
          );

          const streakIntensity = THREE.MathUtils.clamp((playerCurrentKmh - 16) / 50, 0, 1);
          streakMat.opacity = isRaceActiveRef.current ? streakIntensity * (0.34 + boostRatio * 0.45) : 0;
          const sAttr = streakGeo.attributes.position as THREE.BufferAttribute;
          const sArr = sAttr.array as Float32Array;
          const streakLen = 1.3 + streakIntensity * 5.6;
          const worldPlayerSpeed = playerCurrentKmh * KMH_TO_WORLD_UNITS;
          for (let i = 0; i < streakCount; i++) {
            streakSeeds[i * 3 + 2] -= (14 + worldPlayerSpeed * 1.4) * delta;
            if (streakSeeds[i * 3 + 2] < -12) {
              streakSeeds[i * 3 + 2] = 38 + Math.random() * 14;
              streakSeeds[i * 3] = (Math.random() - 0.5) * 24;
              streakSeeds[i * 3 + 1] = 0.6 + Math.random() * 5.0;
            }
            const sx = streakSeeds[i * 3] + playerMesh.position.x * 0.4;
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
        projVec.set(mesh.position.x, mesh.position.y + 1.95, mesh.position.z);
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

      if (composer) {
        composer.render();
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
      if (composer) composer.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      if (composer) composer.dispose();
      disposables.forEach((d) => d.dispose());
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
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
