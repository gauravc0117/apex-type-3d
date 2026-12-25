import * as THREE from 'three';
import type { Vehicle } from '../../types/game';
import { createCarbonTexture, createGlowSpriteTexture, createHeadlightBeamTexture } from './studioAssets';

export interface CarMeshOptions {
  primaryColor?: string;
  secondaryColor?: string;
  isAI?: boolean;
  scale?: number;
  withNitroFlames?: boolean;
  withNightGroundFX?: boolean;
  racePrototype?: boolean;
}

let cachedCarbonTex: THREE.CanvasTexture | null = null;
function getCarbonTexture(): THREE.CanvasTexture {
  if (!cachedCarbonTex) {
    cachedCarbonTex = createCarbonTexture();
  }
  return cachedCarbonTex;
}

let cachedBeamTex: THREE.CanvasTexture | null = null;
function getBeamTexture(): THREE.CanvasTexture {
  if (!cachedBeamTex) {
    cachedBeamTex = createHeadlightBeamTexture();
  }
  return cachedBeamTex;
}

let cachedGlowTex: THREE.CanvasTexture | null = null;
function getGlowTexture(): THREE.CanvasTexture {
  if (!cachedGlowTex) {
    cachedGlowTex = createGlowSpriteTexture();
  }
  return cachedGlowTex;
}

function extrudeProfile(
  points: Array<[number, number]>,
  width: number,
  material: THREE.Material,
  bevel = 0.06,
  bevelSegments = 3,
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
    steps: 1,
  });

  geo.rotateY(-Math.PI / 2);
  geo.translate(width / 2, 0, 0);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

interface LoftSection {
  z: number;
  bottomY: number;
  waistY: number;
  topY: number;
  crownY: number;
  halfWidth: number;
  topHalfWidth: number;
}

/**
 * Builds a smooth multi-section lofted aerodynamic hull along Z with curved
 * shoulders and crown, avoiding boxy extruded flat slabs.
 */
function createLoftedHull(sections: LoftSection[], material: THREE.Material): THREE.Mesh {
  const ringPts = 9;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    const bw = s.halfWidth * 0.86;
    const midShoulderW = s.topHalfWidth * 0.52;
    const midCrownY = s.topY + (s.crownY - s.topY) * 0.72;

    // Counter-clockwise in XY plane when viewed from +Z
    const ring: Array<[number, number]> = [
      [bw, s.bottomY],
      [s.halfWidth, s.waistY],
      [s.topHalfWidth, s.topY],
      [midShoulderW, midCrownY],
      [0, s.crownY],
      [-midShoulderW, midCrownY],
      [-s.topHalfWidth, s.topY],
      [-s.halfWidth, s.waistY],
      [-bw, s.bottomY],
    ];

    for (let j = 0; j < ringPts; j++) {
      positions.push(ring[j][0], ring[j][1], s.z);
    }
  }

  for (let i = 0; i < sections.length - 1; i++) {
    const rowA = i * ringPts;
    const rowB = (i + 1) * ringPts;
    for (let j = 0; j < ringPts; j++) {
      const jNext = (j + 1) % ringPts;
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + jNext;
      const d = rowA + jNext;
      indices.push(a, d, c, a, c, b);
    }
  }

  // Rear cap (i = 0, normal -Z)
  const rearCenterIdx = positions.length / 3;
  const s0 = sections[0];
  positions.push(0, (s0.bottomY + s0.crownY) * 0.5, s0.z);
  for (let j = 0; j < ringPts; j++) {
    const jNext = (j + 1) % ringPts;
    indices.push(rearCenterIdx, j, jNext);
  }

  // Front cap (i = last, normal +Z)
  const frontCenterIdx = positions.length / 3;
  const sLast = sections[sections.length - 1];
  const lastRow = (sections.length - 1) * ringPts;
  positions.push(0, (sLast.bottomY + sLast.crownY) * 0.5, sLast.z);
  for (let j = 0; j < ringPts; j++) {
    const jNext = (j + 1) % ringPts;
    indices.push(frontCenterIdx, lastRow + jNext, lastRow + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Creates a sculpted side fender shell with real semicircular wheel-arch
 * cutouts at front and rear axles so wheels sit cleanly recessed inside arches.
 */
function createSculptedFenderPod(
  wheelbaseHalf: number,
  wheelRadius: number,
  archRadius: number,
  width: number,
  material: THREE.Material,
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-2.18, 0.16);
  shape.lineTo(-wheelbaseHalf - archRadius, 0.16);
  shape.lineTo(-wheelbaseHalf - archRadius, wheelRadius);
  shape.absarc(-wheelbaseHalf, wheelRadius, archRadius, Math.PI, 0, true);
  shape.lineTo(-wheelbaseHalf + archRadius, 0.16);
  shape.lineTo(wheelbaseHalf - archRadius, 0.16);
  shape.lineTo(wheelbaseHalf - archRadius, wheelRadius);
  shape.absarc(wheelbaseHalf, wheelRadius, archRadius, Math.PI, 0, true);
  shape.lineTo(wheelbaseHalf + archRadius, 0.16);
  shape.lineTo(2.22, 0.16);
  shape.lineTo(2.22, 0.28);

  shape.splineThru([
    new THREE.Vector2(1.92, 0.56),
    new THREE.Vector2(wheelbaseHalf, 0.72),
    new THREE.Vector2(0.72, 0.63),
    new THREE.Vector2(0.0, 0.59),
    new THREE.Vector2(-0.78, 0.65),
    new THREE.Vector2(-wheelbaseHalf, 0.78),
    new THREE.Vector2(-1.98, 0.70),
    new THREE.Vector2(-2.20, 0.60),
  ]);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.042,
    bevelSize: 0.038,
    bevelSegments: 4,
    curveSegments: 20,
    steps: 1,
  });

  geo.rotateY(-Math.PI / 2);
  geo.translate(width / 2, 0, 0);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createWheel(
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  caliperMat: THREE.Material,
  rotorMat: THREE.Material,
  isRightSide: boolean,
  aeroCover = false,
): THREE.Group {
  const wheel = new THREE.Group();
  wheel.position.set(x, y, z);
  wheel.name = 'wheel';

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 28);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheel.add(tire);

  const shoulderGeo = new THREE.TorusGeometry(radius * 0.78, radius * 0.19, 10, 28);
  shoulderGeo.rotateY(Math.PI / 2);
  const outerShoulder = new THREE.Mesh(shoulderGeo, tireMat);
  outerShoulder.position.x = isRightSide ? -width * 0.25 : width * 0.25;
  wheel.add(outerShoulder);

  const barrelGeo = new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width + 0.015, 24);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(
    barrelGeo,
    new THREE.MeshStandardMaterial({ color: 0x0b0e14, metalness: 0.7, roughness: 0.35 }),
  );
  wheel.add(barrel);

  const lipGeo = new THREE.TorusGeometry(radius * 0.64, 0.026, 10, 28);
  lipGeo.rotateY(Math.PI / 2);
  const lip = new THREE.Mesh(lipGeo, rimMat);
  lip.position.x = isRightSide ? -width * 0.49 : width * 0.49;
  wheel.add(lip);

  if (aeroCover) {
    // Sleek futuristic EV aerodynamic disc cover with glowing turbine accent ring
    const discGeo = new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, 0.04, 24);
    discGeo.rotateZ(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, rimMat);
    disc.position.x = isRightSide ? -width * 0.44 : width * 0.44;
    wheel.add(disc);

    const glowRingGeo = new THREE.TorusGeometry(radius * 0.38, 0.02, 8, 24);
    glowRingGeo.rotateY(Math.PI / 2);
    const glowRing = new THREE.Mesh(glowRingGeo, caliperMat);
    glowRing.position.x = isRightSide ? -width * 0.47 : width * 0.47;
    wheel.add(glowRing);
  } else {
    const rotorGeo = new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, 0.04, 20);
    rotorGeo.rotateZ(Math.PI / 2);
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.x = isRightSide ? -width * 0.14 : width * 0.14;
    wheel.add(rotor);

    const caliperGeo = new THREE.BoxGeometry(0.11, radius * 0.32, radius * 0.22);
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(isRightSide ? -width * 0.18 : width * 0.18, radius * 0.18, -radius * 0.28);
    wheel.add(caliper);

    const spokeOffset = isRightSide ? -width * 0.43 : width * 0.43;
    const spokeGeo = new THREE.BoxGeometry(0.035, radius * 0.075, radius * 0.58);
    for (let i = 0; i < 5; i++) {
      const baseAngle = (i / 5) * Math.PI * 2;
      [-0.14, 0.14].forEach((spread) => {
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        const a = baseAngle + spread;
        spoke.position.set(spokeOffset, Math.sin(a) * radius * 0.34, Math.cos(a) * radius * 0.34);
        spoke.rotation.x = -a;
        wheel.add(spoke);
      });
    }
  }

  const capGeo = new THREE.CylinderGeometry(radius * 0.15, radius * 0.17, 0.05, 16);
  capGeo.rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, caliperMat);
  cap.position.x = isRightSide ? -width * 0.47 : width * 0.47;
  wheel.add(cap);

  // Subtle spinning spoke motion-blur disc that fades in at high speeds
  const blurGeo = new THREE.RingGeometry(radius * 0.18, radius * 0.61, 24);
  blurGeo.rotateY(isRightSide ? -Math.PI / 2 : Math.PI / 2);
  const blurMat = new THREE.MeshBasicMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const blurDisc = new THREE.Mesh(blurGeo, blurMat);
  blurDisc.name = 'wheelBlur';
  blurDisc.position.x = isRightSide ? -width * 0.455 : width * 0.455;
  wheel.add(blurDisc);

  return wheel;
}

export function buildCarMesh(vehicle: Vehicle, options: CarMeshOptions = {}): THREE.Group {
  const group = new THREE.Group();
  const nitroFlames: THREE.Mesh[] = [];

  const mainColor = new THREE.Color(options.primaryColor || vehicle.primaryColor);
  const accentColor = new THREE.Color(options.secondaryColor || vehicle.secondaryColor);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: mainColor,
    roughness: 0.2,
    metalness: 0.62,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.38,
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: accentColor,
    roughness: 0.24,
    metalness: 0.58,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.15,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x050912,
    roughness: 0.1,
    metalness: 0.14,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
    ior: 1.48,
    reflectivity: 0.82,
    envMapIntensity: 1.25,
  });

  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: 0x161a23,
    map: getCarbonTexture(),
    roughness: 0.44,
    metalness: 0.32,
    clearcoat: 0.32,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.75,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0d1017,
    roughness: 0.72,
    metalness: 0.24,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.93,
    metalness: 0.04,
    envMapIntensity: 0.22,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xaab6cc,
    roughness: 0.32,
    metalness: 0.85,
    envMapIntensity: 0.95,
  });

  const goldRimMat = new THREE.MeshStandardMaterial({
    color: 0xd49622,
    roughness: 0.28,
    metalness: 0.85,
    envMapIntensity: 1.0,
  });

  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x7b889c,
    roughness: 0.38,
    metalness: 0.8,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.3,
    metalness: 0.45,
  });

  const headlightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.18, 1.35, 1.6),
  });

  const enduranceHeadMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.5, 1.4, 0.3),
  });

  const drlCyanMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.28, 1.05, 1.55),
  });

  const taillightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.65, 0.24, 0.14),
  });

  const glowAccentMat = new THREE.MeshBasicMaterial({
    color: accentColor.clone().multiplyScalar(1.25),
  });

  const addWheels = (
    wheelbaseHalf: number,
    trackHalf: number,
    radius: number,
    width: number,
    customRim: THREE.Material = rimMat,
    aeroCover = false,
  ) => {
    const y = radius;
    group.add(createWheel(-trackHalf, y, wheelbaseHalf, radius, width, tireMat, customRim, caliperMat, rotorMat, true, aeroCover));
    group.add(createWheel(trackHalf, y, wheelbaseHalf, radius, width, tireMat, customRim, caliperMat, rotorMat, false, aeroCover));
    group.add(createWheel(-trackHalf, y, -wheelbaseHalf, radius, width, tireMat, customRim, caliperMat, rotorMat, true, aeroCover));
    group.add(createWheel(trackHalf, y, -wheelbaseHalf, radius, width, tireMat, customRim, caliperMat, rotorMat, false, aeroCover));
  };

  const addFenderFlares = (
    wheelbaseHalf: number,
    radius: number,
    bodyHalfWidth: number,
    flareMat: THREE.Material = darkTrimMat,
  ) => {
    // Low-profile recessed wheel-well shadow liner tucked inside fender edge (never pokes above hood!)
    const linerGeo = new THREE.CylinderGeometry(radius + 0.015, radius + 0.015, 0.24, 18);
    linerGeo.rotateZ(Math.PI / 2);
    [-wheelbaseHalf, wheelbaseHalf].forEach((z) => {
      [-1, 1].forEach((side) => {
        const liner = new THREE.Mesh(linerGeo, flareMat);
        liner.position.set(side * (bodyHalfWidth - 0.14), radius, z);
        liner.scale.set(1, 0.85, 1);
        group.add(liner);
      });
    });
  };

  const addSideMirrors = (xOffset: number, y: number, z: number) => {
    [-1, 1].forEach((side) => {
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.06), carbonMat);
      stalk.position.set(side * (xOffset + 0.05), y, z);
      group.add(stalk);

      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.13), bodyMat);
      mirror.position.set(side * (xOffset + 0.14), y + 0.03, z - 0.02);
      mirror.rotation.y = side * -0.18;
      mirror.castShadow = true;
      group.add(mirror);
    });
  };

  const addAeroKit = (halfWidth: number, frontZ: number, rearZ: number, groundY = 0.14) => {
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2 + 0.12, 0.05, 0.55), carbonMat);
    splitter.position.set(0, groundY, frontZ - 0.08);
    splitter.castShadow = true;
    group.add(splitter);

    [-1, 1].forEach((side) => {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, frontZ - rearZ - 0.35), carbonMat);
      skirt.position.set(side * (halfWidth + 0.03), groundY + 0.01, (frontZ + rearZ) / 2);
      group.add(skirt);
    });

    const diffuserBase = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 1.75, 0.08, 0.36), carbonMat);
    diffuserBase.position.set(0, groundY + 0.03, rearZ + 0.08);
    diffuserBase.rotation.x = -0.16;
    group.add(diffuserBase);

    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.14, 0.34), carbonMat);
      fin.position.set(i * (halfWidth * 0.3), groundY + 0.06, rearZ + 0.04);
      group.add(fin);
    }
  };

  const addLights = (
    frontZ: number,
    rearZ: number,
    halfWidth: number,
    frontY = 0.52,
    rearY = 0.62,
    fullRearBar = false,
    frontMat: THREE.Material = headlightMat,
  ) => {
    [-1, 1].forEach((side) => {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.08), darkTrimMat);
      housing.position.set(side * halfWidth * 0.64, frontY, frontZ - 0.02);
      housing.rotation.y = side * -0.16;
      group.add(housing);

      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.055, 0.06), frontMat);
      blade.position.set(side * halfWidth * 0.65, frontY + 0.01, frontZ + 0.01);
      blade.rotation.y = side * -0.16;
      group.add(blade);

      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.05), drlCyanMat);
      drl.position.set(side * halfWidth * 0.72, frontY - 0.05, frontZ);
      drl.rotation.z = side * 0.25;
      drl.rotation.y = side * -0.14;
      group.add(drl);
    });

    // Recessed dark rear mesh fascia behind taillights
    const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 1.65, 0.18, 0.06), darkTrimMat);
    rearFascia.position.set(0, rearY - 0.04, rearZ + 0.01);
    group.add(rearFascia);

    if (fullRearBar) {
      const rearBar = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 1.68, 0.065, 0.06), taillightMat);
      rearBar.position.set(0, rearY, rearZ - 0.01);
      group.add(rearBar);
    } else {
      [-1, 1].forEach((side) => {
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.06), taillightMat);
        tail.position.set(side * halfWidth * 0.62, rearY, rearZ - 0.01);
        tail.rotation.y = side * 0.1;
        group.add(tail);
      });
    }
  };

  const addGTWing = (
    rearZ: number,
    height: number,
    width: number,
    wingMat: THREE.Material = carbonMat,
    pylonBaseY = 0.68,
  ) => {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(width, 0.065, 0.36), wingMat);
    blade.position.set(0, height, rearZ);
    blade.rotation.x = 0.14;
    blade.castShadow = true;
    group.add(blade);

    [-width / 2, width / 2].forEach((x) => {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.44), accentMat);
      plate.position.set(x, height - 0.02, rearZ);
      plate.castShadow = true;
      group.add(plate);
    });

    [-width * 0.3, width * 0.3].forEach((x) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, height - pylonBaseY, 0.12), carbonMat);
      post.position.set(x, pylonBaseY + (height - pylonBaseY) / 2, rearZ + 0.04);
      group.add(post);
    });
  };

  const addExhausts = (rearZ: number, xOffsets: number[], y = 0.27, radius = 0.06, angleY = 0) => {
    const tipGeo = new THREE.CylinderGeometry(radius, radius * 1.12, 0.24, 14);
    tipGeo.rotateX(Math.PI / 2);

    const flameMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.0, 1.9, 3.0),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.8, 1.25, 0.35),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    xOffsets.forEach((x) => {
      const tip = new THREE.Mesh(tipGeo, rimMat);
      tip.position.set(x, y, rearZ);
      tip.rotation.y = angleY;
      group.add(tip);

      const bore = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.75, 12), darkTrimMat);
      bore.rotation.y = Math.PI + angleY;
      bore.position.set(x, y, rearZ - 0.12);
      group.add(bore);

      if (options.withNitroFlames !== false) {
        const flameGeo = new THREE.ConeGeometry(radius * 1.4, 0.72, 12);
        flameGeo.rotateX(-Math.PI / 2);
        flameGeo.translate(0, 0, -0.36);

        const flame = new THREE.Mesh(flameGeo, flameMat);
        flame.position.set(x, y, rearZ - 0.1);
        flame.scale.set(0.6, 0.6, 0.01);
        flame.visible = false;
        group.add(flame);
        nitroFlames.push(flame);

        const innerGeo = new THREE.ConeGeometry(radius * 0.75, 0.45, 10);
        innerGeo.rotateX(-Math.PI / 2);
        innerGeo.translate(0, 0, -0.22);
        const innerFlame = new THREE.Mesh(innerGeo, coreMat);
        flame.add(innerFlame);
      }
    });
  };

  if (options.racePrototype) {
    // Le Mans Hypercar / Endurance Prototype Silhouette
    const wheelbaseHalf = 1.42;
    const wheelRadius = 0.36;
    const archRadius = 0.445;

    // 1. Sculpted central monocoque fuselage + gently sloped hood
    const centerHull = createLoftedHull(
      [
        { z: -2.2, bottomY: 0.18, waistY: 0.44, topY: 0.62, crownY: 0.66, halfWidth: 0.61, topHalfWidth: 0.54 },
        { z: -1.42, bottomY: 0.16, waistY: 0.46, topY: 0.67, crownY: 0.72, halfWidth: 0.62, topHalfWidth: 0.56 },
        { z: -0.45, bottomY: 0.15, waistY: 0.44, topY: 0.65, crownY: 0.69, halfWidth: 0.64, topHalfWidth: 0.58 },
        { z: 0.65, bottomY: 0.15, waistY: 0.44, topY: 0.63, crownY: 0.67, halfWidth: 0.63, topHalfWidth: 0.56 },
        { z: 1.28, bottomY: 0.16, waistY: 0.42, topY: 0.56, crownY: 0.6, halfWidth: 0.61, topHalfWidth: 0.53 },
        { z: 1.82, bottomY: 0.16, waistY: 0.34, topY: 0.44, crownY: 0.47, halfWidth: 0.56, topHalfWidth: 0.46 },
        { z: 2.28, bottomY: 0.16, waistY: 0.24, topY: 0.27, crownY: 0.29, halfWidth: 0.45, topHalfWidth: 0.35 },
      ],
      bodyMat,
    );
    group.add(centerHull);

    // 2. Sculpted left & right fender pods with real wheel-arch cutouts
    const wellLinerMat = new THREE.MeshStandardMaterial({
      color: 0x07090e,
      roughness: 0.92,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const wellTopGeo = new THREE.CylinderGeometry(
      archRadius - 0.032,
      archRadius - 0.032,
      0.3,
      20,
      1,
      true,
      0,
      Math.PI,
    );
    wellTopGeo.rotateZ(Math.PI / 2);
    const wellBackGeo = new THREE.CircleGeometry(archRadius - 0.03, 20);
    wellBackGeo.rotateY(Math.PI / 2);

    [-0.805, 0.805].forEach((xPos) => {
      const fenderPod = createSculptedFenderPod(wheelbaseHalf, wheelRadius, archRadius, 0.32, bodyMat);
      fenderPod.position.x = xPos;
      group.add(fenderPod);

      // Dark matte inner wheel-well liners inside arches so wheels never float in empty space
      [-wheelbaseHalf, wheelbaseHalf].forEach((zAxle) => {
        const linerTop = new THREE.Mesh(wellTopGeo, wellLinerMat);
        linerTop.position.set(xPos > 0 ? 0.78 : -0.78, wheelRadius, zAxle);
        group.add(linerTop);

        const linerBack = new THREE.Mesh(wellBackGeo, wellLinerMat);
        linerBack.position.set(xPos > 0 ? 0.635 : -0.635, wheelRadius, zAxle);
        group.add(linerBack);
      });

      // Sidepod aerodynamic intake scoops behind doors
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.76), darkTrimMat);
      scoop.position.set(xPos > 0 ? 0.89 : -0.89, 0.42, -0.45);
      group.add(scoop);

      // Front fender louver vents on top of arches
      const louverGeo = new THREE.BoxGeometry(0.22, 0.022, 0.24);
      const frontLouver = new THREE.Mesh(louverGeo, darkTrimMat);
      frontLouver.position.set(xPos, 0.715, wheelbaseHalf + 0.02);
      frontLouver.rotation.x = 0.08;
      group.add(frontLouver);
    });

    // 3. Gently sloped windshield & teardrop prototype cockpit canopy
    const canopy = createLoftedHull(
      [
        { z: -1.32, bottomY: 0.65, waistY: 0.69, topY: 0.72, crownY: 0.73, halfWidth: 0.34, topHalfWidth: 0.24 },
        { z: -0.75, bottomY: 0.65, waistY: 0.78, topY: 0.88, crownY: 0.91, halfWidth: 0.46, topHalfWidth: 0.34 },
        { z: -0.22, bottomY: 0.64, waistY: 0.88, topY: 1.04, crownY: 1.08, halfWidth: 0.54, topHalfWidth: 0.4 },
        { z: 0.32, bottomY: 0.63, waistY: 0.86, topY: 1.01, crownY: 1.05, halfWidth: 0.55, topHalfWidth: 0.41 },
        { z: 0.78, bottomY: 0.6, waistY: 0.72, topY: 0.82, crownY: 0.85, halfWidth: 0.56, topHalfWidth: 0.44 },
        { z: 1.16, bottomY: 0.56, waistY: 0.61, topY: 0.64, crownY: 0.65, halfWidth: 0.54, topHalfWidth: 0.46 },
      ],
      glassMat,
    );
    group.add(canopy);

    // Painted roof spine & roof air scoop over cockpit
    const roofSpine = createLoftedHull(
      [
        { z: -1.55, bottomY: 0.66, waistY: 0.72, topY: 0.78, crownY: 0.8, halfWidth: 0.16, topHalfWidth: 0.12 },
        { z: -0.35, bottomY: 0.98, waistY: 1.04, topY: 1.09, crownY: 1.11, halfWidth: 0.22, topHalfWidth: 0.16 },
        { z: 0.26, bottomY: 0.97, waistY: 1.03, topY: 1.07, crownY: 1.09, halfWidth: 0.2, topHalfWidth: 0.15 },
      ],
      bodyMat,
    );
    group.add(roofSpine);

    // Center windshield wiper/strip + nose accent stripe
    const hoodAccent = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.92), accentMat);
    hoodAccent.position.set(0, 0.49, 1.74);
    hoodAccent.rotation.x = 0.27;
    group.add(hoodAccent);

    // 4. Dorsal Le Mans shark fin connecting roof scoop to rear deck
    const sharkFin = extrudeProfile(
      [
        [-1.92, 0.66],
        [-1.88, 0.92],
        [-0.45, 1.06],
        [-0.45, 0.72],
      ],
      0.045,
      carbonMat,
      0.01,
    );
    group.add(sharkFin);

    // 5. Carbon front splitter, side skirts, and multi-fin rear diffuser
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.045, 0.56), carbonMat);
    splitter.position.set(0, 0.135, 2.08);
    splitter.castShadow = true;
    splitter.receiveShadow = true;
    group.add(splitter);

    [-0.95, 0.95].forEach((x) => {
      const endFence = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.38), accentMat);
      endFence.position.set(x, 0.19, 2.1);
      group.add(endFence);

      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.045, 1.95), carbonMat);
      skirt.position.set(x, 0.145, 0);
      skirt.receiveShadow = true;
      group.add(skirt);
    });

    const diffuserDeck = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.06, 0.36), carbonMat);
    diffuserDeck.position.set(0, 0.18, -2.14);
    diffuserDeck.rotation.x = -0.18;
    group.add(diffuserDeck);

    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.16, 0.34), carbonMat);
      fin.position.set(i * 0.28, 0.2, -2.18);
      group.add(fin);
    }

    // 6. Prominent Swan-Neck Rear GT Wing / Spoiler
    const wingY = vehicle.bodyStyle === 'gt' || vehicle.bodyStyle === 'drift' ? 1.12 : 1.05;
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.052, 0.34), carbonMat);
    wingBlade.position.set(0, wingY, -2.08);
    wingBlade.rotation.x = 0.15;
    wingBlade.castShadow = true;
    wingBlade.receiveShadow = true;
    group.add(wingBlade);

    // Subtle trailing-edge Gurney flap accent
    const gurney = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.024, 0.04), accentMat);
    gurney.position.set(0, wingY + 0.04, -2.23);
    group.add(gurney);

    [-0.97, 0.97].forEach((x) => {
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.44), bodyMat);
      endplate.position.set(x, wingY - 0.03, -2.08);
      endplate.castShadow = true;
      group.add(endplate);

      const trimStrip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.04, 0.4), accentMat);
      trimStrip.position.set(x, wingY - 0.11, -2.08);
      group.add(trimStrip);
    });

    [-0.36, 0.36].forEach((x) => {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.045, wingY - 0.65, 0.16), carbonMat);
      pylon.position.set(x, 0.66 + (wingY - 0.65) * 0.5, -1.98);
      pylon.rotation.x = -0.18;
      pylon.castShadow = true;
      group.add(pylon);
    });

    // 7. Side Mirrors, Recessed LED Headlights, Full-Width Rear Lightbar, & Exhausts
    addSideMirrors(0.76, 0.72, 0.68);
    addLights(2.16, -2.21, 0.92, 0.35, 0.56, true);

    const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), taillightMat);
    rainLight.position.set(0, 0.34, -2.23);
    group.add(rainLight);

    // 8. Recessed Wheels inside all 4 wheel arches (tucked cleanly inside fender lips)
    const wheelY = wheelRadius;
    const trackHalf = 0.795;
    group.add(createWheel(-trackHalf, wheelY, wheelbaseHalf, wheelRadius, 0.28, tireMat, rimMat, caliperMat, rotorMat, true, false));
    group.add(createWheel(trackHalf, wheelY, wheelbaseHalf, wheelRadius, 0.28, tireMat, rimMat, caliperMat, rotorMat, false, false));
    group.add(createWheel(-trackHalf, wheelY, -wheelbaseHalf, wheelRadius, 0.31, tireMat, rimMat, caliperMat, rotorMat, true, false));
    group.add(createWheel(trackHalf, wheelY, -wheelbaseHalf, wheelRadius, 0.31, tireMat, rimMat, caliperMat, rotorMat, false, false));

    addExhausts(-2.22, [-0.22, 0.22], 0.3, 0.055);
  } else {
    switch (vehicle.bodyStyle) {
    case 'supercar': {
      // Mid-Engine Exotic Supercar (cab-forward wedge, deep side intakes, visible V10 glass bay)
      const body = extrudeProfile(
        [
          [-2.14, 0.18],
          [-2.18, 0.68],
          [-1.0, 0.74],
          [0.75, 0.68],
          [2.12, 0.42],
          [2.24, 0.24],
          [2.12, 0.18],
        ],
        1.86,
        bodyMat,
        0.07,
      );
      group.add(body);

      // Cab-forward sculpted teardrop canopy
      const canopy = extrudeProfile(
        [
          [-0.72, 0.68],
          [-0.1, 1.18],
          [0.65, 1.16],
          [1.35, 0.66],
        ],
        1.28,
        glassMat,
        0.05,
      );
      group.add(canopy);

      // Painted roof center spine + mid-engine glass cover
      const roofCap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.045, 0.7), bodyMat);
      roofCap.position.set(0, 1.2, 0.26);
      group.add(roofCap);

      const engineGlass = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.06, 1.1), glassMat);
      engineGlass.position.set(0, 0.78, -1.25);
      engineGlass.rotation.x = 0.08;
      group.add(engineGlass);

      // Glowing V10 manifold lines beneath rear engine glass
      [-0.2, 0.2].forEach((x) => {
        const manifold = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.85), glowAccentMat);
        manifold.position.set(x, 0.75, -1.25);
        group.add(manifold);
      });

      // Sculpted carbon side air intakes behind doors
      [-0.95, 0.95].forEach((x) => {
        const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.88), carbonMat);
        scoop.position.set(x, 0.48, -0.58);
        group.add(scoop);
      });

      addAeroKit(0.96, 2.2, -2.12, 0.14);
      addGTWing(-2.02, 1.06, 1.98, carbonMat, 0.68);
      addSideMirrors(0.92, 0.78, 0.85);
      addLights(2.22, -2.16, 0.92, 0.38, 0.58, true);
      addFenderFlares(1.42, 0.42, 0.94);
      addWheels(1.42, 0.97, 0.42, 0.36);
      addExhausts(-2.16, [-0.16, 0.16], 0.36, 0.068);
      break;
    }

    case 'drift': {
      // Widebody JDM Street Drift Coupe (gold deep-dish rims, overfenders, tall drift wing, single cannon)
      const body = extrudeProfile(
        [
          [-2.06, 0.2],
          [-2.1, 0.7],
          [-1.3, 0.82],
          [0.65, 0.8],
          [1.96, 0.68],
          [2.16, 0.44],
          [2.05, 0.2],
        ],
        1.78,
        bodyMat,
        0.06,
      );
      group.add(body);

      const canopy = extrudeProfile(
        [
          [-1.12, 0.78],
          [-0.45, 1.28],
          [0.42, 1.28],
          [0.98, 0.8],
        ],
        1.26,
        glassMat,
        0.05,
      );
      group.add(canopy);

      // Carbon drift hood + vents
      const carbonHood = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.04, 1.15), carbonMat);
      carbonHood.position.set(0, 0.77, 1.32);
      carbonHood.rotation.x = 0.1;
      group.add(carbonHood);

      // Neon drift skirt strip
      [-0.96, 0.96].forEach((x) => {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 2.85), glowAccentMat);
        strip.position.set(x, 0.19, 0);
        group.add(strip);
      });

      addAeroKit(0.94, 2.12, -2.06, 0.14);
      addGTWing(-2.02, 1.28, 2.02, carbonMat, 0.72);
      addSideMirrors(0.88, 0.86, 0.65);
      addLights(2.14, -2.08, 0.88, 0.5, 0.62, false);
      addFenderFlares(1.38, 0.42, 0.94, carbonMat);
      addWheels(1.38, 0.98, 0.42, 0.36, goldRimMat);
      addExhausts(-2.08, [0.56], 0.24, 0.095, -0.22);
      break;
    }

    case 'ev': {
      // Sleek Electric Interceptor GT (panoramic dome canopy, aero disc wheels, full-width cyan lightbars)
      const body = extrudeProfile(
        [
          [-2.08, 0.2],
          [-2.14, 0.68],
          [-1.0, 0.78],
          [0.85, 0.74],
          [2.12, 0.46],
          [2.18, 0.24],
          [2.05, 0.2],
        ],
        1.8,
        bodyMat,
        0.09,
      );
      group.add(body);

      // Smooth panoramic glass teardrop canopy
      const canopy = extrudeProfile(
        [
          [-1.45, 0.72],
          [-0.4, 1.28],
          [0.52, 1.28],
          [1.22, 0.72],
        ],
        1.38,
        glassMat,
        0.07,
      );
      group.add(canopy);

      // Full-width futuristic front & rear cyan lightbars
      const frontBar = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.055, 0.07), drlCyanMat);
      frontBar.position.set(0, 0.48, 2.15);
      group.add(frontBar);

      const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.06, 0.07), taillightMat);
      rearBar.position.set(0, 0.62, -2.14);
      group.add(rearBar);

      // Glowing side EV charge gill strips
      [-0.92, 0.92].forEach((x) => {
        const gill = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.4), drlCyanMat);
        gill.position.set(x, 0.48, 0.15);
        group.add(gill);
      });

      // Sleek integrated ducktail lip
      const lip = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.08, 0.22), carbonMat);
      lip.position.set(0, 0.76, -2.06);
      lip.rotation.x = 0.22;
      group.add(lip);

      addAeroKit(0.92, 2.12, -2.1, 0.15);
      addSideMirrors(0.88, 0.84, 0.72);
      addWheels(1.44, 0.94, 0.43, 0.34, rimMat, true);
      // Silent EV glowing rear diffuser thruster strip (plus optional nitro flame cone)
      addExhausts(-2.12, [-0.28, 0.28], 0.22, 0.05);
      break;
    }

    case 'speedster': {
      // Open-Top Twin-Hump Barchetta Speedster (no roof, dual bucket seats, twin rear humps)
      const body = extrudeProfile(
        [
          [-2.06, 0.2],
          [-2.1, 0.72],
          [-1.1, 0.78],
          [0.9, 0.74],
          [2.1, 0.48],
          [2.16, 0.26],
          [2.05, 0.2],
        ],
        1.78,
        bodyMat,
        0.08,
      );
      group.add(body);

      // Open cockpit recess
      const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.16, 1.1), darkTrimMat);
      cockpit.position.set(0, 0.74, -0.05);
      group.add(cockpit);

      // Low wraparound tinted aero screen
      const screen = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.18, 0.1), glassMat);
      screen.position.set(0, 0.86, 0.56);
      screen.rotation.x = -0.55;
      group.add(screen);

      // Dual sculpted aerodynamic speedster rollover humps & bucket seats
      [-0.36, 0.36].forEach((x) => {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.26), carbonMat);
        seat.position.set(x, 0.88, -0.45);
        seat.rotation.x = -0.2;
        group.add(seat);

        const hump = extrudeProfile(
          [
            [-1.78, 0.7],
            [-1.6, 0.98],
            [-0.58, 1.06],
            [-0.54, 0.74],
          ],
          0.38,
          bodyMat,
          0.04,
        );
        hump.position.x = x;
        group.add(hump);

        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.95), accentMat);
        stripe.position.set(x, 1.04, -1.12);
        stripe.rotation.x = 0.08;
        group.add(stripe);
      });

      addAeroKit(0.9, 2.08, -2.06, 0.15);
      addSideMirrors(0.88, 0.82, 0.55);
      addLights(2.12, -2.08, 0.88, 0.48, 0.62, true);
      addFenderFlares(1.4, 0.43, 0.9);
      addWheels(1.4, 0.94, 0.43, 0.34);
      addExhausts(-2.08, [-0.42, 0.42], 0.25);
      break;
    }

    case 'gt': {
      // GT3 Endurance Le Mans Racer (dive canards, roof snorkel, dorsal shark fin, giant swan-neck wing)
      const body = extrudeProfile(
        [
          [-2.12, 0.18],
          [-2.16, 0.68],
          [-1.1, 0.82],
          [0.7, 0.8],
          [2.05, 0.64],
          [2.22, 0.38],
          [2.12, 0.18],
        ],
        1.88,
        bodyMat,
        0.07,
      );
      group.add(body);

      const canopy = extrudeProfile(
        [
          [-1.08, 0.78],
          [-0.45, 1.28],
          [0.44, 1.28],
          [1.04, 0.78],
        ],
        1.22,
        glassMat,
        0.05,
      );
      group.add(canopy);

      // Roof air snorkel + endurance dorsal shark fin
      const snorkel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.52), carbonMat);
      snorkel.position.set(0, 1.35, -0.05);
      group.add(snorkel);

      const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 1.15), accentMat);
      sharkFin.position.set(0, 1.06, -1.15);
      group.add(sharkFin);

      // Front bumper dive-plane canards
      [-0.98, 0.98].forEach((x) => {
        const canard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.35), accentMat);
        canard.position.set(x, 0.34, 1.98);
        canard.rotation.z = x > 0 ? -0.25 : 0.25;
        group.add(canard);
      });

      // Door endurance accent numbers panel
      [-0.96, 0.96].forEach((x) => {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.65), accentMat);
        plate.position.set(x, 0.52, 0.1);
        group.add(plate);
      });

      addAeroKit(0.96, 2.18, -2.12, 0.13);
      addGTWing(-2.06, 1.22, 2.04, carbonMat, 0.68);
      addSideMirrors(0.94, 0.86, 0.65);
      addLights(2.2, -2.14, 0.92, 0.44, 0.62, true, enduranceHeadMat);
      addFenderFlares(1.44, 0.43, 0.95);
      addWheels(1.44, 0.98, 0.43, 0.37);
      addExhausts(-2.14, [-0.52, -0.36, 0.36, 0.52], 0.22);
      break;
    }

    case 'muscle': {
      // Supercharged Muscle V8
      const body = extrudeProfile(
        [
          [-2.05, 0.24],
          [-2.1, 0.72],
          [-1.3, 0.86],
          [0.55, 0.86],
          [1.92, 0.74],
          [2.14, 0.48],
          [2.04, 0.24],
        ],
        1.7,
        bodyMat,
        0.07,
      );
      group.add(body);

      const canopy = extrudeProfile(
        [
          [-1.32, 0.82],
          [-0.65, 1.28],
          [0.32, 1.3],
          [0.92, 0.84],
        ],
        1.3,
        glassMat,
        0.05,
      );
      group.add(canopy);

      const blower = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.7), carbonMat);
      blower.position.set(0, 0.9, 1.18);
      blower.castShadow = true;
      group.add(blower);

      const intakeBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.1), rimMat);
      intakeBar.position.set(0, 0.93, 1.54);
      group.add(intakeBar);

      [-0.22, 0.22].forEach((x) => {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 3.8), accentMat);
        stripe.position.set(x, 0.88, -0.05);
        group.add(stripe);
      });

      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.2, 0.1), darkTrimMat);
      grille.position.set(0, 0.42, 2.13);
      group.add(grille);

      addAeroKit(0.88, 2.08, -2.08, 0.18);
      addGTWing(-1.98, 1.12, 1.84, carbonMat);
      addSideMirrors(0.86, 0.9, 0.62);
      addLights(2.12, -2.08, 0.86, 0.56, 0.66, false);
      addFenderFlares(1.38, 0.43, 0.9);
      addWheels(1.38, 0.92, 0.43, 0.34);
      addExhausts(-2.08, [-0.55, -0.38, 0.38, 0.55], 0.25);
      break;
    }

    case 'cyber': {
      // Cyber Stealth Hypercar
      const body = extrudeProfile(
        [
          [-2.08, 0.2],
          [-2.14, 0.64],
          [-1.05, 0.72],
          [0.85, 0.64],
          [2.16, 0.38],
          [2.18, 0.2],
        ],
        1.78,
        bodyMat,
        0.05,
      );
      group.add(body);

      const canopy = extrudeProfile(
        [
          [-0.95, 0.66],
          [-0.25, 1.08],
          [0.52, 1.06],
          [1.15, 0.62],
        ],
        1.24,
        glassMat,
        0.04,
      );
      group.add(canopy);

      [-0.68, 0.68].forEach((x) => {
        const fin = extrudeProfile(
          [
            [-1.95, 0.68],
            [-1.85, 0.96],
            [-0.45, 1.04],
            [-0.45, 0.68],
          ],
          0.1,
          bodyMat,
          0.02,
        );
        fin.position.x = x;
        group.add(fin);

        const neonBlade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 3.65), glowAccentMat);
        neonBlade.position.set(x > 0 ? 0.94 : -0.94, 0.26, 0.04);
        group.add(neonBlade);
      });

      for (let i = 0; i < 4; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.03, 0.14), carbonMat);
        slat.position.set(0, 0.73, -0.95 - i * 0.24);
        slat.rotation.x = 0.15;
        group.add(slat);
      }

      addAeroKit(0.92, 2.15, -2.1, 0.15);
      addGTWing(-1.98, 1.06, 1.98, carbonMat);
      addSideMirrors(0.88, 0.74, 0.65);
      addLights(2.16, -2.1, 0.88, 0.43, 0.57, true);
      addFenderFlares(1.42, 0.41, 0.92);
      addWheels(1.42, 0.94, 0.41, 0.34);
      addExhausts(-2.12, [-0.24, 0.24], 0.34);
      break;
    }

    case 'buggy': {
      // Baja Trophy Raid Off-Road Buggy
      const tub = extrudeProfile(
        [
          [-1.65, 0.44],
          [-1.65, 0.88],
          [0.2, 0.94],
          [1.62, 0.78],
          [1.72, 0.44],
        ],
        1.48,
        bodyMat,
        0.06,
      );
      group.add(tub);

      const skid = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 0.65), rimMat);
      skid.position.set(0, 0.38, 1.66);
      skid.rotation.x = -0.38;
      group.add(skid);

      const cageMat = new THREE.MeshStandardMaterial({
        color: 0x1a1f2b,
        roughness: 0.35,
        metalness: 0.85,
      });
      const hoop = (z: number, h: number) => {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 12; i++) {
          const t = i / 12;
          const a = Math.PI * t;
          pts.push(new THREE.Vector3(Math.cos(a) * 0.68, 0.86 + Math.sin(a) * h, z));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.052, 10), cageMat);
        tube.castShadow = true;
        group.add(tube);
      };
      hoop(0.6, 0.7);
      hoop(-0.6, 0.7);

      [-0.68, 0.68].forEach((x) => {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.38, 10), cageMat);
        rail.rotation.x = Math.PI / 2;
        rail.position.set(x, 1.56, 0);
        group.add(rail);
      });

      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.06, 1.3), carbonMat);
      roof.position.set(0, 1.61, 0);
      roof.castShadow = true;
      group.add(roof);

      [-1.18, 1.18].forEach((z) => {
        [-1, 1].forEach((side) => {
          const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.56, 10), accentMat);
          strut.position.set(side * 0.72, 0.68, z);
          strut.rotation.z = side * 0.42;
          group.add(strut);
        });
      });

      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.1, 0.14), carbonMat);
      bar.position.set(0, 1.68, 0.55);
      group.add(bar);
      for (let i = 0; i < 4; i++) {
        const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.08, 12), headlightMat);
        lamp.rotation.x = Math.PI / 2;
        lamp.position.set(-0.42 + i * 0.28, 1.68, 0.62);
        group.add(lamp);
      }

      const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 18), tireMat);
      spare.rotation.x = 0.85;
      spare.position.set(0, 1.02, -1.38);
      spare.castShadow = true;
      group.add(spare);

      addLights(1.74, -1.66, 0.74, 0.68, 0.72, true);
      addWheels(1.18, 0.94, 0.52, 0.42);
      addExhausts(-1.68, [-0.32, 0.32], 0.44);
      break;
    }

    case 'formula': {
      // Grand Prix F1 Aero
      const nose = extrudeProfile(
        [
          [-1.95, 0.4],
          [-1.95, 0.62],
          [-0.15, 0.64],
          [1.65, 0.38],
          [2.24, 0.26],
          [2.15, 0.18],
          [-1.95, 0.2],
        ],
        0.54,
        bodyMat,
        0.04,
      );
      group.add(nose);

      const engineCover = extrudeProfile(
        [
          [-1.95, 0.26],
          [-1.95, 0.8],
          [-0.65, 0.96],
          [0.05, 0.64],
        ],
        0.95,
        bodyMat,
        0.05,
      );
      group.add(engineCover);

      const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 1.15), accentMat);
      sharkFin.position.set(0, 1.0, -1.15);
      group.add(sharkFin);

      [-0.78, 0.78].forEach((x) => {
        const pod = extrudeProfile(
          [
            [-1.35, 0.2],
            [-1.35, 0.62],
            [0.35, 0.64],
            [0.52, 0.2],
          ],
          0.44,
          accentMat,
          0.04,
        );
        pod.position.x = x;
        group.add(pod);

        const intake = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.08), darkTrimMat);
        intake.position.set(x, 0.44, 0.52);
        group.add(intake);
      });

      const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.98), darkTrimMat);
      cockpit.position.set(0, 0.66, -0.15);
      group.add(cockpit);

      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), accentMat);
      helmet.position.set(0, 0.78, -0.22);
      group.add(helmet);

      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.16), drlCyanMat);
      visor.position.set(0, 0.8, -0.09);
      group.add(visor);

      const frontWing = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.06, 0.42), carbonMat);
      frontWing.position.set(0, 0.18, 2.08);
      frontWing.castShadow = true;
      group.add(frontWing);

      const frontFlap = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.04, 0.18), accentMat);
      frontFlap.position.set(0, 0.23, 1.96);
      frontFlap.rotation.x = 0.22;
      group.add(frontFlap);

      [-1.08, 1.08].forEach((x) => {
        const ep = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.46), accentMat);
        ep.position.set(x, 0.24, 2.08);
        group.add(ep);
      });

      addGTWing(-1.92, 1.16, 1.98, carbonMat);

      const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.06), taillightMat);
      rainLight.position.set(0, 0.46, -2.02);
      group.add(rainLight);

      addLights(2.18, -2.0, 0.35, 0.36, 0.62, false);
      addWheels(1.45, 1.02, 0.42, 0.36);
      addExhausts(-2.0, [0], 0.38);
      break;
    }

    case 'suv': {
      // Luxury Full-Size SUV Fallback & Card Thumbnail (Mercedes GLS 580)
      const body = extrudeProfile(
        [
          [-2.24, 0.28],
          [-2.26, 0.94],
          [-1.58, 1.54],
          [0.42, 1.56],
          [1.22, 1.04],
          [2.16, 0.9],
          [2.28, 0.56],
          [2.2, 0.28],
        ],
        1.86,
        bodyMat,
        0.08,
      );
      group.add(body);

      const greenhouse = extrudeProfile(
        [
          [-2.02, 0.98],
          [-1.54, 1.48],
          [0.36, 1.5],
          [1.12, 1.02],
        ],
        1.56,
        glassMat,
        0.04,
      );
      group.add(greenhouse);

      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.32, 0.12), darkTrimMat);
      grille.position.set(0, 0.64, 2.24);
      group.add(grille);

      const grilleSlats = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.08, 0.14), rimMat);
      grilleSlats.position.set(0, 0.66, 2.25);
      group.add(grilleSlats);

      [-0.95, 0.95].forEach((x) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.9), rimMat);
        rail.position.set(x * 0.68, 1.58, -0.58);
        group.add(rail);
      });

      addSideMirrors(0.92, 1.08, 0.72);
      addLights(2.26, -2.26, 0.92, 0.72, 0.88, false);
      addFenderFlares(1.48, 0.48, 0.94);
      addWheels(1.48, 0.96, 0.48, 0.36);
      addExhausts(-2.26, [-0.56, 0.56], 0.3, 0.065);
      break;
    }

    case 'sedan':
    default: {
      // Sleek 4-Door Sports Sedan (Apex Comet)
      const body = extrudeProfile(
        [
          [-2.08, 0.72],
          [-2.08, 0.22],
          [1.92, 0.22],
          [2.18, 0.44],
          [1.62, 0.72],
          [0.62, 0.88],
          [-0.78, 0.94],
        ],
        1.82,
        bodyMat,
        0.08,
      );
      group.add(body);

      const canopy = extrudeProfile(
        [
          [-1.18, 0.88],
          [-0.45, 1.33],
          [0.42, 1.35],
          [1.04, 0.86],
        ],
        1.18,
        glassMat,
        0.05,
      );
      group.add(canopy);

      const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.055, 0.86), bodyMat);
      roofCap.position.set(0, 1.37, 0.02);
      roofCap.castShadow = true;
      group.add(roofCap);

      [-0.36, 0.36].forEach((x) => {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.42), carbonMat);
        vent.position.set(x, 0.74, 1.38);
        vent.rotation.x = 0.2;
        group.add(vent);
      });

      const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 1.65), accentMat);
      roofStripe.position.set(0, 1.41, -0.2);
      group.add(roofStripe);

      const deckStripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.78), accentMat);
      deckStripe.position.set(0, 0.86, -1.62);
      deckStripe.rotation.x = 0.16;
      group.add(deckStripe);

      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.18, 0.1), darkTrimMat);
      grille.position.set(0, 0.34, 2.15);
      group.add(grille);

      addAeroKit(0.94, 2.12, -2.06, 0.15);
      addGTWing(-1.95, 1.12, 1.92, carbonMat);
      addSideMirrors(0.9, 0.92, 0.64);
      addLights(2.14, -2.1, 0.9, 0.52, 0.68, true);
      addFenderFlares(1.44, 0.44, 0.93);
      addWheels(1.44, 0.96, 0.44, 0.35);
      addExhausts(-2.08, [-0.46, -0.32, 0.32, 0.46], 0.24);
      break;
    }
  }
  }

  if (options.withNightGroundFX) {
    const beamGeo = new THREE.PlaneGeometry(3.8, 9.5);
    beamGeo.rotateX(-Math.PI / 2);
    beamGeo.rotateY(Math.PI);
    const beamMat = new THREE.MeshBasicMaterial({
      map: getBeamTexture(),
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 0.032, 6.6);
    group.add(beam);

    const underGeo = new THREE.PlaneGeometry(2.8, 5.2);
    underGeo.rotateX(-Math.PI / 2);
    const underMat = new THREE.MeshBasicMaterial({
      map: getGlowTexture(),
      color: mainColor,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const underglow = new THREE.Mesh(underGeo, underMat);
    underglow.position.set(0, 0.024, 0);
    group.add(underglow);
  }

  if (options.scale) {
    group.scale.setScalar(options.scale);
  }

  group.userData.nitroFlames = nitroFlames;
  group.userData.taillightMat = taillightMat;
  return group;
}

export function updateCarDynamics(
  carGroup: THREE.Group,
  wheelDeltaAngle: number,
  nitroIntensity: number,
  timeSec: number,
  accelPitch: number = 0,
  isBraking: boolean = false,
  speedBlurRatio: number = 0,
) {
  carGroup.traverse((child) => {
    if (child.name === 'wheel') {
      child.rotation.x += wheelDeltaAngle;
    } else if (child.name === 'wheelBlur') {
      const m = (child as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
      if (m) {
        m.opacity = THREE.MathUtils.clamp(speedBlurRatio, 0, 1) * 0.36;
      }
    }
  });

  const tailMat = carGroup.userData.taillightMat as THREE.MeshBasicMaterial | undefined;
  if (tailMat) {
    if (isBraking) {
      tailMat.color.setRGB(3.2, 0.25, 0.14);
    } else {
      tailMat.color.setRGB(1.45, 0.22, 0.12);
    }
  }

  // Squat slightly back on hard acceleration, dip nose gently on braking, plus subtle engine rumble
  carGroup.rotation.x = THREE.MathUtils.lerp(carGroup.rotation.x, accelPitch, 0.14);
  if (nitroIntensity > 0.15) {
    carGroup.position.y = Math.abs(Math.sin(timeSec * 36)) * 0.012 * Math.min(nitroIntensity, 1);
  } else {
    carGroup.position.y = THREE.MathUtils.lerp(carGroup.position.y, 0, 0.2);
  }

  const flames = carGroup.userData.nitroFlames as THREE.Mesh[] | undefined;
  if (flames && flames.length > 0) {
    const active = nitroIntensity > 0.05;
    const flicker = 0.85 + Math.sin(timeSec * 52) * 0.24;
    flames.forEach((flame) => {
      flame.visible = active;
      if (active) {
        const clamped = Math.min(nitroIntensity, 1.25);
        const s = (0.45 + clamped * 1.28) * flicker;
        flame.scale.set(0.75 + clamped * 0.48, 0.75 + clamped * 0.48, s);
      }
    });
  }
}
