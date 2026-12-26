import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { GraphicsQuality, ThemeMode, Vehicle } from '../../types/game';
import { buildCarMesh, updateCarDynamics } from './CarMesh';
import { loadExternalCarModel } from './externalCarModels';
import {
  createAutomotiveEnvTexture,
  createContactShadowTexture,
  createDayCloudsGroup,
  createDayEnvTexture,
  createDayHorizonMistTexture,
  createDayShowroomFloorTexture,
  createDaySkyDome,
  createDaySkyscraperTexture,
  createGlowSpriteTexture,
  createHorizonMistTexture,
  createMidnightSkyDome,
  createShowroomFloorTexture,
  createSkyscraperTexture,
} from './studioAssets';

export interface ShowroomStageProps {
  vehicle: Vehicle;
  variant?: 'hero' | 'garage';
  autoRotate?: boolean;
  interactive?: boolean;
  enableZoom?: boolean;
  locked?: boolean;
  graphicsQuality?: GraphicsQuality;
  themeMode?: ThemeMode;
  className?: string;
}

/**
 * Automotive Showroom Stage:
 * - Hero variant: architectural motorsport paddock turntable with real-time Reflector mirror,
 *   continuous outer tarmac apron, layered horizon ridges, and atmospheric skyline.
 * - Garage variant: sleek pit-bay turntable with 360° orbit + zoom inspection.
 */
export const ShowroomStage: React.FC<ShowroomStageProps> = ({
  vehicle,
  variant = 'hero',
  autoRotate = true,
  interactive = true,
  enableZoom = false,
  locked = false,
  graphicsQuality = 'high',
  themeMode = 'night',
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const autoRotateRef = useRef(autoRotate);
  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    const isDay = themeMode === 'day';

    // 1. Scene & Depth Fog (Night Mode vs Sunlit Day Mode)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isDay ? 0x9ec5f8 : 0x03050d);
    scene.fog = new THREE.FogExp2(
      isDay ? 0xc7dffb : 0x050816,
      isDay ? (variant === 'hero' ? 0.0046 : 0.013) : variant === 'hero' ? 0.0085 : 0.026,
    );

    // 2. Camera Framing
    const camera = new THREE.PerspectiveCamera(
      variant === 'hero' ? 35 : 37,
      width / height,
      0.1,
      900,
    );
    if (variant === 'hero') {
      camera.position.set(-4.85, 1.65, 5.8);
    } else {
      camera.position.set(4.6, 1.68, 5.15);
    }

    // 3. Renderer with ACES Filmic Tone Mapping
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
    renderer.toneMappingExposure = isDay ? 0.96 : 1.04;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = graphicsQuality !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // 4. Environment Reflection Map
    const accentHex = locked ? '#64748b' : vehicle.primaryColor;
    const envTexture = isDay
      ? createDayEnvTexture(renderer)
      : createAutomotiveEnvTexture(renderer, accentHex);
    scene.environment = envTexture;

    // 5. Post-Processing Pipeline (High Night runs HDR Bloom; Low/Medium render direct for 60 FPS)
    const useBloom = !isDay && graphicsQuality === 'high';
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
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        variant === 'hero' ? 0.22 : 0.2,
        0.26,
        1.38,
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    const disposables: Array<{ dispose: () => void }> = [envTexture];
    if (composerTarget) disposables.push(composerTarget);

    // 6. Lighting (Night Studio vs Natural Sunlit Afternoon)
    if (isDay) {
      const hemi = new THREE.HemisphereLight(0x93c5fd, 0x334155, variant === 'garage' ? 0.78 : 0.7);
      scene.add(hemi);

      const sunLight = new THREE.DirectionalLight(0xfff4e0, variant === 'garage' ? 1.75 : 1.65);
      sunLight.position.set(8, 13, 9);
      sunLight.target.position.set(0, 0.5, 0);
      if (graphicsQuality !== 'low') {
        sunLight.castShadow = true;
        sunLight.shadow.mapSize.set(1024, 1024);
        sunLight.shadow.camera.near = 1;
        sunLight.shadow.camera.far = 35;
        sunLight.shadow.camera.left = -8;
        sunLight.shadow.camera.right = 8;
        sunLight.shadow.camera.top = 8;
        sunLight.shadow.camera.bottom = -8;
        sunLight.shadow.bias = -0.0004;
        sunLight.shadow.normalBias = 0.015;
      }
      scene.add(sunLight);
      scene.add(sunLight.target);

      const skyBounce = new THREE.DirectionalLight(0xbae6fd, 0.45);
      skyBounce.position.set(-7, 5, -6);
      scene.add(skyBounce);
    } else {
      const hemi = new THREE.HemisphereLight(0x6488cc, 0x090d1a, variant === 'garage' ? 0.68 : 0.42);
      scene.add(hemi);

      const keySpot = new THREE.SpotLight(0xe2e8f0, variant === 'garage' ? 24 : 18, 28, Math.PI / 4, 0.85, 1.4);
      keySpot.position.set(3.4, 8.4, 4.8);
      keySpot.target.position.set(0, 0.5, 0);
      if (graphicsQuality !== 'low') {
        keySpot.castShadow = true;
        keySpot.shadow.mapSize.set(1024, 1024);
        keySpot.shadow.bias = -0.00035;
        keySpot.shadow.normalBias = 0.015;
      }
      scene.add(keySpot);
      scene.add(keySpot.target);

      if (variant === 'garage') {
        const garageFill = new THREE.DirectionalLight(0xdbeafe, 1.15);
        garageFill.position.set(5.5, 4.2, 6.2);
        scene.add(garageFill);
      }

      const warmRimColor = locked ? 0x64748b : new THREE.Color(vehicle.primaryColor).getHex();
      const rimLight = new THREE.DirectionalLight(warmRimColor, variant === 'garage' ? 1.25 : 1.05);
      rimLight.position.set(-6, 3.2, -5.5);
      scene.add(rimLight);

      const coolFill = new THREE.DirectionalLight(0x38bdf8, variant === 'garage' ? 1.05 : 0.85);
      coolFill.position.set(6.5, 2.4, -3.5);
      scene.add(coolFill);
    }

    // 7. Sky Dome + Stars (Night) OR Clouds (Day)
    const skyDome = isDay ? createDaySkyDome() : createMidnightSkyDome();
    scene.add(skyDome);

    let dayCloudsGroup: THREE.Group | null = null;
    if (isDay) {
      if (variant === 'hero') {
        const clouds = createDayCloudsGroup(graphicsQuality === 'low' ? 6 : 12, 95, -135, -35, 16, 34);
        dayCloudsGroup = clouds.group;
        scene.add(dayCloudsGroup);
        disposables.push(clouds);
      }
    } else {
      const starCount = graphicsQuality === 'low' ? 120 : 320;
      const starGeo = new THREE.BufferGeometry();
      const starPos = new Float32Array(starCount * 3);
      for (let i = 0; i < starCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.44;
        const r = 480;
        starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
        starPos[i * 3 + 1] = Math.cos(phi) * r + 15;
        starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
      }
      starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
      const starMat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 1.25, transparent: true, opacity: 0.78 });
      const stars = new THREE.Points(starGeo, starMat);
      scene.add(stars);
      disposables.push(starGeo, starMat);
    }

    // 8. Architectural Paddock Floor (Machined Plinth + Mirror + Calibration Grid)
    const podiumRadius = variant === 'hero' ? 9.5 : 11.2;

    const plinthGeo = new THREE.CylinderGeometry(podiumRadius + 0.15, podiumRadius + 0.45, 0.28, 64);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x64748b : 0x0a0e1a,
      roughness: isDay ? 0.55 : 0.48,
      metalness: isDay ? 0.35 : 0.72,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.145;
    plinth.receiveShadow = true;
    scene.add(plinth);
    disposables.push(plinthGeo, plinthMat);

    const innerPadGeo = new THREE.CylinderGeometry(2.65, 2.72, 0.014, 64);
    const innerPadMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x94a3b8 : 0x0d1322,
      roughness: 0.55,
      metalness: isDay ? 0.25 : 0.65,
    });
    const innerPad = new THREE.Mesh(innerPadGeo, innerPadMat);
    innerPad.position.y = 0.003;
    innerPad.receiveShadow = true;
    scene.add(innerPad);
    disposables.push(innerPadGeo, innerPadMat);

    if (graphicsQuality === 'high') {
      const reflectorGeo = new THREE.CircleGeometry(podiumRadius, 64);
      const reflector = new Reflector(reflectorGeo, {
        clipBias: 0.003,
        textureWidth: Math.floor(width * dpr * 0.6),
        textureHeight: Math.floor(height * dpr * 0.6),
        color: isDay ? 0x94a3b8 : 0x1b2436,
      });
      reflector.rotation.x = -Math.PI / 2;
      reflector.position.y = 0.001;
      scene.add(reflector);
      disposables.push(reflectorGeo, reflector);
    } else {
      const simpleFloorGeo = new THREE.CircleGeometry(podiumRadius, 48);
      const simpleFloorMat = new THREE.MeshStandardMaterial({
        color: isDay ? 0x94a3b8 : 0x0a0f1d,
        roughness: graphicsQuality === 'medium' ? 0.24 : 0.4,
        metalness: isDay ? 0.28 : 0.78,
        envMapIntensity: graphicsQuality === 'medium' ? 0.9 : 0.5,
      });
      const simpleFloor = new THREE.Mesh(simpleFloorGeo, simpleFloorMat);
      simpleFloor.rotation.x = -Math.PI / 2;
      simpleFloor.receiveShadow = graphicsQuality === 'medium';
      scene.add(simpleFloor);
      disposables.push(simpleFloorGeo, simpleFloorMat);
    }

    const floorTex = isDay
      ? createDayShowroomFloorTexture(accentHex)
      : createShowroomFloorTexture(accentHex);
    const overlaySize = podiumRadius * 2.15;
    const overlayGeo = new THREE.PlaneGeometry(overlaySize, overlaySize);
    const overlayMat = new THREE.MeshBasicMaterial({
      map: floorTex,
      transparent: true,
      opacity: graphicsQuality === 'high' ? (isDay ? 0.8 : 0.76) : 0.92,
      depthWrite: false,
    });
    const overlayFloor = new THREE.Mesh(overlayGeo, overlayMat);
    overlayFloor.rotation.x = -Math.PI / 2;
    overlayFloor.position.y = 0.005;
    scene.add(overlayFloor);
    disposables.push(floorTex, overlayGeo, overlayMat);

    // 9. Refined Turntable Calibration Rings
    const turntableGroup = new THREE.Group();
    scene.add(turntableGroup);

    const ringColor = new THREE.Color(accentHex).multiplyScalar(locked ? 0.45 : isDay ? 0.85 : 0.95);
    const innerRingGeo = new THREE.RingGeometry(2.72, 2.76, 72);
    innerRingGeo.rotateX(-Math.PI / 2);
    const innerRingMat = new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.position.y = 0.011;
    turntableGroup.add(innerRing);

    const outerRingColor = new THREE.Color(locked ? '#475569' : isDay ? '#0284c7' : '#38bdf8').multiplyScalar(0.8);
    const outerRingGeo = new THREE.RingGeometry(3.26, 3.285, 72);
    outerRingGeo.rotateX(-Math.PI / 2);
    const outerRingMat = new THREE.MeshBasicMaterial({ color: outerRingColor, side: THREE.DoubleSide });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.position.y = 0.01;
    turntableGroup.add(outerRing);

    const arcMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(vehicle.secondaryColor || '#f5b942').multiplyScalar(0.85),
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 4; i++) {
      const arcGeo = new THREE.RingGeometry(2.96, 2.995, 24, 1, (i * Math.PI) / 2 + 0.18, Math.PI / 3);
      arcGeo.rotateX(-Math.PI / 2);
      const arc = new THREE.Mesh(arcGeo, arcMat);
      arc.position.y = 0.012;
      turntableGroup.add(arc);
      disposables.push(arcGeo);
    }
    disposables.push(innerRingGeo, innerRingMat, outerRingGeo, outerRingMat, arcMat);

    // 10. Expansive Paddock Overlook & Atmospheric Skyline (Hero) OR Architectural Pit-Bay (Garage)
    const beacons: THREE.Mesh[] = [];

    // Grounded outer architectural paddock apron so the turntable sits on real terrain instead of void
    const apronGeo = new THREE.CircleGeometry(variant === 'hero' ? 180 : 48, 64);
    apronGeo.rotateX(-Math.PI / 2);
    const apronMat = new THREE.MeshStandardMaterial({
      color: isDay ? 0x475569 : 0x050812,
      roughness: isDay ? 0.82 : 0.72,
      metalness: isDay ? 0.08 : 0.28,
      envMapIntensity: isDay ? 0.35 : 0.45,
    });
    const apronMesh = new THREE.Mesh(apronGeo, apronMat);
    apronMesh.position.y = -0.285;
    apronMesh.receiveShadow = true;
    scene.add(apronMesh);
    disposables.push(apronGeo, apronMat);

    if (variant === 'hero') {
      const terraceRimGeo = new THREE.RingGeometry(podiumRadius - 0.08, podiumRadius + 0.08, 64);
      terraceRimGeo.rotateX(-Math.PI / 2);
      const terraceRimMat = new THREE.MeshBasicMaterial({
        color: isDay ? new THREE.Color(0.2, 0.5, 0.85) : new THREE.Color(0.18, 0.52, 0.8),
        side: THREE.DoubleSide,
      });
      const terraceRim = new THREE.Mesh(terraceRimGeo, terraceRimMat);
      terraceRim.position.y = 0.012;
      scene.add(terraceRim);
      disposables.push(terraceRimGeo, terraceRimMat);

      const bollardGeo = new THREE.CylinderGeometry(0.055, 0.07, 0.22, 10);
      const bollardMat = new THREE.MeshStandardMaterial({
        color: isDay ? 0x334155 : 0x111827,
        metalness: 0.75,
        roughness: 0.4,
      });
      const diodeGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.03, 10);
      const diodeCyanMat = new THREE.MeshBasicMaterial({
        color: isDay ? new THREE.Color(0.05, 0.6, 0.95) : new THREE.Color(0.28, 0.85, 1.15),
      });
      const diodeAmberMat = new THREE.MeshBasicMaterial({
        color: isDay ? new THREE.Color(0.95, 0.55, 0.1) : new THREE.Color(1.05, 0.65, 0.2),
      });
      const poolTex = createGlowSpriteTexture();
      const poolGeo = new THREE.PlaneGeometry(1.8, 1.8);
      poolGeo.rotateX(-Math.PI / 2);
      const poolCyanMat = new THREE.MeshBasicMaterial({
        map: poolTex,
        color: new THREE.Color(0.22, 0.72, 1.0),
        transparent: true,
        opacity: isDay ? 0.12 : 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const poolAmberMat = new THREE.MeshBasicMaterial({
        map: poolTex,
        color: new THREE.Color(1.0, 0.55, 0.2),
        transparent: true,
        opacity: isDay ? 0.12 : 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      disposables.push(bollardGeo, bollardMat, diodeGeo, diodeCyanMat, diodeAmberMat, poolTex, poolGeo, poolCyanMat, poolAmberMat);

      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const bx = Math.cos(a) * (podiumRadius + 0.02);
        const bz = Math.sin(a) * (podiumRadius + 0.02);
        const post = new THREE.Mesh(bollardGeo, bollardMat);
        post.position.set(bx, 0.11, bz);
        scene.add(post);

        const isAmber = i % 3 === 0;
        const diode = new THREE.Mesh(diodeGeo, isAmber ? diodeAmberMat : diodeCyanMat);
        diode.position.set(bx, 0.23, bz);
        scene.add(diode);

        const lightPool = new THREE.Mesh(poolGeo, isAmber ? poolAmberMat : poolCyanMat);
        lightPool.position.set(bx, -0.275, bz);
        scene.add(lightPool);
      }

      const mistTex = isDay ? createDayHorizonMistTexture() : createHorizonMistTexture();
      const mistGeo = new THREE.CylinderGeometry(58, 58, 22, 36, 1, true);
      const mistMat = new THREE.MeshBasicMaterial({
        map: mistTex,
        transparent: true,
        opacity: isDay ? 0.78 : 0.68,
        side: THREE.BackSide,
        depthWrite: false,
      });
      const mistCyl = new THREE.Mesh(mistGeo, mistMat);
      mistCyl.position.y = 6.5;
      scene.add(mistCyl);
      disposables.push(mistTex, mistGeo, mistMat);

      // Sun (Day) or Moon (Night)
      const celestialGeo = new THREE.SphereGeometry(isDay ? 3.4 : 2.6, 24, 24);
      const celestialMat = new THREE.MeshBasicMaterial({
        color: isDay ? new THREE.Color(1.0, 0.96, 0.84) : new THREE.Color(1.05, 1.15, 1.38),
      });
      const celestial = new THREE.Mesh(celestialGeo, celestialMat);
      celestial.position.set(54, isDay ? 18 : 14.5, -88);
      scene.add(celestial);
      disposables.push(celestialGeo, celestialMat);

      // Distant Atmospheric Horizon Mountain Silhouette Ring
      const mtnCount = 16;
      const mtnGeo = new THREE.SphereGeometry(28, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
      const mtnMat = new THREE.MeshStandardMaterial({
        color: isDay ? 0x6482a3 : 0x0b1224,
        roughness: 0.96,
        metalness: 0.0,
      });
      const mtnInst = new THREE.InstancedMesh(mtnGeo, mtnMat, mtnCount);
      const mtnDummy = new THREE.Object3D();
      for (let i = 0; i < mtnCount; i++) {
        const a = (i / mtnCount) * Math.PI * 2;
        const dist = 148 + (i % 3) * 14;
        const sc = 0.9 + ((i * 5) % 4) * 0.25;
        mtnDummy.position.set(Math.cos(a) * dist, -4, Math.sin(a) * dist);
        mtnDummy.scale.set(sc * 1.4, sc * 0.62, sc * 1.2);
        mtnDummy.rotation.set(0, -a, 0);
        mtnDummy.updateMatrix();
        mtnInst.setMatrixAt(i, mtnDummy.matrix);
      }
      scene.add(mtnInst);
      disposables.push(mtnGeo, mtnMat);

      // Panoramic Distant City Skyline (Sunlit Curtain-Wall Glass Towers vs Illuminated Night Skyline)
      const skyTex = isDay ? createDaySkyscraperTexture() : createSkyscraperTexture();
      const bldgCount = graphicsQuality === 'low' ? 14 : graphicsQuality === 'medium' ? 24 : 34;
      const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
      const bldgMat = isDay
        ? new THREE.MeshStandardMaterial({ map: skyTex, roughness: 0.36, metalness: 0.32, envMapIntensity: 0.5 })
        : new THREE.MeshBasicMaterial({ map: skyTex, color: 0x8ea0ba });
      const bldgInst = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgCount);

      const beaconGeo = new THREE.SphereGeometry(0.24, 8, 8);
      const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.22, 0.22) });
      const dummy = new THREE.Object3D();

      const centerAngle = -0.82;
      const arcSpan = Math.PI * 1.45;

      for (let i = 0; i < bldgCount; i++) {
        const a = centerAngle - arcSpan / 2 + (i / (bldgCount - 1)) * arcSpan;
        const dist = 76 + ((i * 23) % 58);
        const bx = Math.cos(a) * dist;
        const bz = Math.sin(a) * dist;
        const bw = 6.2 + ((i * 7) % 8);
        const bd = 6.2 + ((i * 11) % 7);
        const bh = 22 + ((i * 17) % 44);
        const baseBottom = -8;

        dummy.position.set(bx, baseBottom + bh / 2, bz);
        dummy.scale.set(bw, bh, bd);
        dummy.rotation.set(0, -a, 0);
        dummy.updateMatrix();
        bldgInst.setMatrixAt(i, dummy.matrix);

        if (!isDay && i % 4 === 0) {
          const beacon = new THREE.Mesh(beaconGeo, beaconMat);
          beacon.position.set(bx, baseBottom + bh + 0.45, bz);
          scene.add(beacon);
          beacons.push(beacon);
        }
      }
      scene.add(bldgInst);
      disposables.push(skyTex, bldgGeo, bldgMat, beaconGeo, beaconMat);
    } else {
      const bayMat = new THREE.MeshStandardMaterial({
        color: isDay ? 0x475569 : 0x0c111e,
        roughness: 0.45,
        metalness: isDay ? 0.45 : 0.8,
      });
      const archGeo = new THREE.TorusGeometry(8.6, 0.14, 10, 48, Math.PI);
      [-3.8, -6.2].forEach((zOff) => {
        const arch = new THREE.Mesh(archGeo, bayMat);
        arch.position.set(0, 0, zOff);
        arch.rotation.y = -0.45;
        scene.add(arch);
      });

      const barGeo = new THREE.BoxGeometry(4.4, 0.08, 0.24);
      const barMat = new THREE.MeshBasicMaterial({
        color: isDay ? new THREE.Color(0.9, 0.95, 1.0) : new THREE.Color(0.65, 0.88, 1.15),
      });
      [-1.4, 1.4].forEach((xOff) => {
        const bar = new THREE.Mesh(barGeo, barMat);
        bar.position.set(xOff, 5.2, 0);
        bar.rotation.y = Math.PI / 2;
        scene.add(bar);
      });

      const bayMistTex = isDay ? createDayHorizonMistTexture() : createHorizonMistTexture();
      const bayMistGeo = new THREE.CylinderGeometry(16, 16, 10, 28, 1, true);
      const bayMistMat = new THREE.MeshBasicMaterial({
        map: bayMistTex,
        transparent: true,
        opacity: 0.55,
        side: THREE.BackSide,
        depthWrite: false,
      });
      const bayMist = new THREE.Mesh(bayMistGeo, bayMistMat);
      bayMist.position.y = 2.8;
      scene.add(bayMist);

      disposables.push(bayMat, archGeo, barGeo, barMat, bayMistTex, bayMistGeo, bayMistMat);
    }

    // 11. Hero Car Assembly (real GLB/FBX model; procedural mesh only as error fallback)
    let isDisposed = false;
    const carGroup = new THREE.Group();
    const fallbackYaw = variant === 'hero' ? -0.35 : 0.45;
    let carMesh: THREE.Group | null = null;

    const mountCarMesh = (mesh: THREE.Group) => {
      mesh.rotation.y = fallbackYaw;
      carMesh = mesh;
      carGroup.add(mesh);
    };

    if (vehicle.modelUrl) {
      loadExternalCarModel(vehicle.modelUrl, {
        primaryColor: locked ? '#272c3a' : vehicle.primaryColor,
        secondaryColor: locked ? '#475569' : vehicle.secondaryColor,
        graphicsQuality,
      })
        .then((externalModel) => {
          if (isDisposed) return;
          mountCarMesh(externalModel);
        })
        .catch(() => {
          if (isDisposed || carMesh) return;
          mountCarMesh(
            buildCarMesh(vehicle, {
              primaryColor: locked ? '#272c3a' : vehicle.primaryColor,
              secondaryColor: locked ? '#475569' : vehicle.secondaryColor,
              withNitroFlames: false,
              withNightGroundFX: false,
              graphicsQuality,
            }),
          );
        });
    } else {
      mountCarMesh(
        buildCarMesh(vehicle, {
          primaryColor: locked ? '#272c3a' : vehicle.primaryColor,
          secondaryColor: locked ? '#475569' : vehicle.secondaryColor,
          withNitroFlames: false,
          withNightGroundFX: false,
          graphicsQuality,
        }),
      );
    }

    const contactTex = createContactShadowTexture();
    const contactGeo = new THREE.PlaneGeometry(3.2, 5.4);
    contactGeo.rotateX(-Math.PI / 2);
    const contactMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      opacity: isDay ? 0.65 : 0.85,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(contactGeo, contactMat);
    contactShadow.position.y = 0.013;
    contactShadow.rotation.y = fallbackYaw;
    carGroup.add(contactShadow);
    disposables.push(contactTex, contactGeo, contactMat);

    scene.add(carGroup);

    // 12. Subtle Floating Atmospheric Embers (Night only)
    let pGeo: THREE.BufferGeometry | null = null;
    const particleCount = isDay || graphicsQuality === 'low' ? 0 : graphicsQuality === 'medium' ? 24 : 64;
    const speeds = new Float32Array(particleCount);
    if (particleCount > 0) {
      const particleTex = createGlowSpriteTexture();
      pGeo = new THREE.BufferGeometry();
      const positions = new Float32Array(particleCount * 3);
      for (let i = 0; i < particleCount; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 18;
        positions[i * 3 + 1] = 0.25 + Math.random() * 5.2;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 18;
        speeds[i] = 0.004 + Math.random() * 0.01;
      }
      pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const pMat = new THREE.PointsMaterial({
        map: particleTex,
        color: locked ? 0x94a3b8 : new THREE.Color(vehicle.secondaryColor || '#38bdf8'),
        size: 0.13,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const particles = new THREE.Points(pGeo, pMat);
      scene.add(particles);
      disposables.push(particleTex, pGeo, pMat);
    }

    // 13. OrbitControls (interactive drag inspection)
    let controls: OrbitControls | null = null;
    const baseTargetY = variant === 'hero' ? 0.85 : 0.62;
    if (interactive) {
      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.055;
      controls.enablePan = false;
      controls.enableZoom = enableZoom;
      controls.minDistance = 4.2;
      controls.maxDistance = 9.5;
      controls.minPolarAngle = Math.PI * 0.2;
      controls.maxPolarAngle = Math.PI * 0.485;
      controls.target.set(0, baseTargetY, 0);
      controls.update();
    } else {
      camera.lookAt(0, baseTargetY, 0);
    }

    let pointerX = 0;
    let pointerY = 0;
    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    if (variant === 'hero') {
      window.addEventListener('pointermove', handlePointerMove);
    }

    // 14. Animation Loop
    let animId = 0;
    let lastTime = performance.now();

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const t = now * 0.001;

      if (autoRotateRef.current) {
        carGroup.rotation.y += dt * 0.3;
        turntableGroup.rotation.y -= dt * 0.14;
      }

      if (carMesh) {
        updateCarDynamics(carMesh, dt * (autoRotateRef.current ? 0.45 : 0), 0, t);
      }

      // Pulse rooftop skyscraper aviation beacons subtly
      for (let i = 0; i < beacons.length; i++) {
        beacons[i].visible = Math.sin(t * 3.2 + i) > -0.2;
      }

      if (dayCloudsGroup) {
        dayCloudsGroup.position.x = Math.sin(t * 0.04) * 6;
      }

      if (pGeo) {
        const posArr = pGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < particleCount; i++) {
          posArr[i * 3 + 1] += speeds[i];
          posArr[i * 3] += Math.sin(t + i) * 0.002;
          if (posArr[i * 3 + 1] > 5.8) {
            posArr[i * 3 + 1] = 0.2;
            posArr[i * 3] = (Math.random() - 0.5) * 18;
            posArr[i * 3 + 2] = (Math.random() - 0.5) * 18;
          }
        }
        pGeo.attributes.position.needsUpdate = true;
      }

      if (controls) {
        if (variant === 'hero') {
          controls.target.x = THREE.MathUtils.lerp(controls.target.x, pointerX * 0.2, dt * 3);
          controls.target.y = THREE.MathUtils.lerp(controls.target.y, baseTargetY - pointerY * 0.08, dt * 3);
        }
        controls.update();
      }

      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    };

    animId = requestAnimationFrame(animate);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) {
        composer.setSize(w, h);
      }
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', handleResize);

    return () => {
      isDisposed = true;
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      if (variant === 'hero') {
        window.removeEventListener('pointermove', handlePointerMove);
      }
      if (controls) controls.dispose();
      if (composer) composer.dispose();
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
  }, [vehicle, variant, interactive, enableZoom, locked, graphicsQuality, themeMode]);

  return <div ref={mountRef} className={`w-full h-full relative ${className}`} />;
};
