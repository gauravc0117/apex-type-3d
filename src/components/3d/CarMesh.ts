import * as THREE from 'three';
import type { Vehicle } from '../../types/game';
import {
  createCarbonNormalTexture,
  createCarbonTexture,
  createGlowSpriteTexture,
  createHeadlightBeamTexture,
} from './studioAssets';

export interface CarMeshOptions {
  primaryColor?: string;
  secondaryColor?: string;
  isAI?: boolean;
  scale?: number;
  withNitroFlames?: boolean;
  withNightGroundFX?: boolean;
  racePrototype?: boolean;
  graphicsQuality?: 'low' | 'medium' | 'high';
  themeMode?: 'night' | 'day';
}

let cachedCarbonTex: THREE.CanvasTexture | null = null;
function getCarbonTexture(): THREE.CanvasTexture {
  if (!cachedCarbonTex) {
    cachedCarbonTex = createCarbonTexture();
  }
  return cachedCarbonTex;
}

let cachedCarbonNormalTex: THREE.DataTexture | null = null;
function getCarbonNormalTexture(): THREE.DataTexture {
  if (!cachedCarbonNormalTex) {
    cachedCarbonNormalTex = createCarbonNormalTexture();
  }
  return cachedCarbonNormalTex;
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
  bevel = 0.05,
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
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    const bw = s.halfWidth * 0.86;
    const midShoulderW = s.topHalfWidth * 0.52;
    const midCrownY = s.topY + (s.crownY - s.topY) * 0.72;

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

    const vCoord = s.z * 0.25 + 0.5;
    for (let j = 0; j < ringPts; j++) {
      positions.push(ring[j][0], ring[j][1], s.z);
      uvs.push(j / (ringPts - 1), vCoord);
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
  uvs.push(0.5, s0.z * 0.25 + 0.5);
  for (let j = 0; j < ringPts; j++) {
    const jNext = (j + 1) % ringPts;
    indices.push(rearCenterIdx, j, jNext);
  }

  // Front cap (i = last, normal +Z)
  const frontCenterIdx = positions.length / 3;
  const sLast = sections[sections.length - 1];
  const lastRow = (sections.length - 1) * ringPts;
  positions.push(0, (sLast.bottomY + sLast.crownY) * 0.5, sLast.z);
  uvs.push(0.5, sLast.z * 0.25 + 0.5);
  for (let j = 0; j < ringPts; j++) {
    const jNext = (j + 1) % ringPts;
    indices.push(frontCenterIdx, lastRow + jNext, lastRow + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

interface FenderPodSpec {
  wheelbaseHalf: number;
  wheelRadius: number;
  archRadius: number;
  width: number;
  sillY: number;
  noseY: number;
  frontCrestY: number;
  waistY: number;
  rearCrestY: number;
  tailY: number;
}

/**
 * Creates a sculpted side fender shell with real semicircular wheel-arch
 * cutouts at front and rear axles so wheels sit cleanly recessed inside arches.
 */
function createSculptedFenderPod(spec: FenderPodSpec, material: THREE.Material): THREE.Mesh {
  const {
    wheelbaseHalf,
    wheelRadius,
    archRadius,
    width,
    sillY,
    noseY,
    frontCrestY,
    waistY,
    rearCrestY,
    tailY,
  } = spec;

  const shape = new THREE.Shape();
  shape.moveTo(-2.18, sillY);
  shape.lineTo(-wheelbaseHalf - archRadius, sillY);
  shape.lineTo(-wheelbaseHalf - archRadius, wheelRadius);
  shape.absarc(-wheelbaseHalf, wheelRadius, archRadius, Math.PI, 0, true);
  shape.lineTo(-wheelbaseHalf + archRadius, sillY);
  shape.lineTo(wheelbaseHalf - archRadius, sillY);
  shape.lineTo(wheelbaseHalf - archRadius, wheelRadius);
  shape.absarc(wheelbaseHalf, wheelRadius, archRadius, Math.PI, 0, true);
  shape.lineTo(wheelbaseHalf + archRadius, sillY);
  shape.lineTo(2.2, sillY);
  shape.lineTo(2.22, noseY);

  shape.splineThru([
    new THREE.Vector2(1.92, (noseY + frontCrestY) * 0.56),
    new THREE.Vector2(wheelbaseHalf, frontCrestY),
    new THREE.Vector2(0.72, waistY + 0.04),
    new THREE.Vector2(0.0, waistY),
    new THREE.Vector2(-0.78, (waistY + rearCrestY) * 0.5),
    new THREE.Vector2(-wheelbaseHalf, rearCrestY),
    new THREE.Vector2(-1.98, (rearCrestY + tailY) * 0.54),
    new THREE.Vector2(-2.2, tailY),
  ]);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.042,
    bevelSize: 0.038,
    bevelSegments: 4,
    curveSegments: 22,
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

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 30);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheel.add(tire);

  const shoulderGeo = new THREE.TorusGeometry(radius * 0.78, radius * 0.19, 10, 30);
  shoulderGeo.rotateY(Math.PI / 2);
  const outerShoulder = new THREE.Mesh(shoulderGeo, tireMat);
  outerShoulder.position.x = isRightSide ? -width * 0.25 : width * 0.25;
  wheel.add(outerShoulder);

  const barrelGeo = new THREE.CylinderGeometry(radius * 0.67, radius * 0.67, width + 0.014, 24);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(
    barrelGeo,
    new THREE.MeshStandardMaterial({ color: 0x090c11, metalness: 0.75, roughness: 0.32 }),
  );
  wheel.add(barrel);

  const lipGeo = new THREE.TorusGeometry(radius * 0.65, 0.024, 10, 30);
  lipGeo.rotateY(Math.PI / 2);
  const lip = new THREE.Mesh(lipGeo, rimMat);
  lip.position.x = isRightSide ? -width * 0.49 : width * 0.49;
  wheel.add(lip);

  if (aeroCover) {
    // Sleek futuristic EV aerodynamic turbine disc cover
    const discGeo = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, 0.036, 28);
    discGeo.rotateZ(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, rimMat);
    disc.position.x = isRightSide ? -width * 0.44 : width * 0.44;
    wheel.add(disc);

    const glowRingGeo = new THREE.TorusGeometry(radius * 0.42, 0.018, 8, 28);
    glowRingGeo.rotateY(Math.PI / 2);
    const glowRing = new THREE.Mesh(glowRingGeo, caliperMat);
    glowRing.position.x = isRightSide ? -width * 0.47 : width * 0.47;
    wheel.add(glowRing);
  } else {
    // Ventilated carbon-ceramic rotor + metallic hat + painted performance caliper
    const rotorGeo = new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, 0.038, 24);
    rotorGeo.rotateZ(Math.PI / 2);
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.x = isRightSide ? -width * 0.14 : width * 0.14;
    wheel.add(rotor);

    const hatGeo = new THREE.CylinderGeometry(radius * 0.25, radius * 0.25, 0.055, 16);
    hatGeo.rotateZ(Math.PI / 2);
    const hat = new THREE.Mesh(
      hatGeo,
      new THREE.MeshStandardMaterial({ color: 0x161b24, metalness: 0.8, roughness: 0.35 }),
    );
    hat.position.x = isRightSide ? -width * 0.16 : width * 0.16;
    wheel.add(hat);

    const caliperGeo = new THREE.BoxGeometry(0.11, radius * 0.34, radius * 0.2);
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(isRightSide ? -width * 0.18 : width * 0.18, radius * 0.18, -radius * 0.29);
    wheel.add(caliper);

    // Forged twin Y-spoke alloy geometry (5 Y-pairs = 10 tapered angled spokes)
    const spokeOffset = isRightSide ? -width * 0.43 : width * 0.43;
    const spokeGeo = new THREE.BoxGeometry(0.032, radius * 0.052, radius * 0.56);
    for (let i = 0; i < 5; i++) {
      const baseAngle = (i / 5) * Math.PI * 2;
      [-0.2, 0.2].forEach((spread) => {
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        const a = baseAngle + spread;
        const rMid = radius * 0.36;
        spoke.position.set(spokeOffset, Math.sin(a) * rMid, Math.cos(a) * rMid);
        spoke.rotation.x = -(a - spread * 0.45);
        spoke.rotation.y = isRightSide ? spread * 0.12 : -spread * 0.12;
        wheel.add(spoke);
      });
    }
  }

  // Precision center-lock hub cap
  const capGeo = new THREE.CylinderGeometry(radius * 0.14, radius * 0.17, 0.055, 16);
  capGeo.rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, caliperMat);
  cap.position.x = isRightSide ? -width * 0.47 : width * 0.47;
  wheel.add(cap);

  return wheel;
}

interface ModernCarSpec {
  wheelbaseHalf: number;
  wheelRadius: number;
  archRadius: number;
  trackHalf: number;
  frontWheelWidth: number;
  rearWheelWidth: number;
  fenderX: number;
  fenderWidth: number;
  sillY: number;
  noseY: number;
  frontCrestY: number;
  waistY: number;
  rearCrestY: number;
  tailY: number;
  hoodMidY: number;
  hoodBaseY: number;
  roofPeakY: number;
  roofFrontZ: number;
  roofRearZ: number;
  canopyFrontZ: number;
  canopyRearZ: number;
  canopyHalfW: number;
  wingStyle: 'swanNeck' | 'tallGT' | 'ducktail' | 'none';
  wingY?: number;
  hasSharkFin?: boolean;
  hasRoofScoop?: boolean;
  hasEngineGlass?: boolean;
  hasBlower?: boolean;
  hasCarbonHood?: boolean;
  hasOpenCockpit?: boolean;
  hasRoofRails?: boolean;
  hasDiveCanards?: boolean;
  hasButtressFins?: boolean;
  hasFullLightbar?: boolean;
  hasEnduranceHeads?: boolean;
  hasNeonSkirt?: boolean;
  aeroWheelCovers?: boolean;
  useGoldRims?: boolean;
  exhaustOffsets: number[];
  exhaustY: number;
  exhaustRadius?: number;
  exhaustAngleY?: number;
}

export function buildCarMesh(vehicle: Vehicle, options: CarMeshOptions = {}): THREE.Group {
  const group = new THREE.Group();
  const nitroFlames: THREE.Mesh[] = [];

  const mainColor = new THREE.Color(options.primaryColor || vehicle.primaryColor);
  const accentColor = new THREE.Color(options.secondaryColor || vehicle.secondaryColor);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: mainColor,
    roughness: 0.14,
    metalness: 0.58,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.55,
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: accentColor,
    roughness: 0.2,
    metalness: 0.6,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.25,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x04070e,
    roughness: 0.06,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    ior: 1.52,
    reflectivity: 0.92,
    envMapIntensity: 1.45,
  });

  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: 0x151922,
    map: getCarbonTexture(),
    normalMap: getCarbonNormalTexture(),
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.4,
    metalness: 0.32,
    clearcoat: 0.65,
    clearcoatRoughness: 0.14,
    envMapIntensity: 0.85,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0c0f16,
    roughness: 0.72,
    metalness: 0.24,
  });

  const wellLinerMat = new THREE.MeshStandardMaterial({
    color: 0x07090e,
    roughness: 0.92,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x101217,
    roughness: 0.93,
    metalness: 0.04,
    envMapIntensity: 0.2,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xbac4d4,
    roughness: 0.22,
    metalness: 0.9,
    envMapIntensity: 1.3,
  });

  const goldRimMat = new THREE.MeshStandardMaterial({
    color: 0xd99e26,
    roughness: 0.22,
    metalness: 0.88,
    envMapIntensity: 1.25,
  });

  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x7b889c,
    roughness: 0.35,
    metalness: 0.82,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.28,
    metalness: 0.48,
  });

  const headlightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.25, 1.42, 1.65),
  });

  const enduranceHeadMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.55, 1.42, 0.32),
  });

  const drlCyanMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.32, 1.1, 1.6),
  });

  const taillightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.5, 0.22, 0.12),
  });

  const glowAccentMat = new THREE.MeshBasicMaterial({
    color: accentColor.clone().multiplyScalar(1.25),
  });

  const addWheels = (
    wheelbaseHalf: number,
    trackHalf: number,
    radius: number,
    frontWidth: number,
    rearWidth: number = frontWidth,
    customRim: THREE.Material = rimMat,
    aeroCover = false,
  ) => {
    const y = radius;
    group.add(createWheel(-trackHalf, y, wheelbaseHalf, radius, frontWidth, tireMat, customRim, caliperMat, rotorMat, true, aeroCover));
    group.add(createWheel(trackHalf, y, wheelbaseHalf, radius, frontWidth, tireMat, customRim, caliperMat, rotorMat, false, aeroCover));
    group.add(createWheel(-trackHalf, y, -wheelbaseHalf, radius, rearWidth, tireMat, customRim, caliperMat, rotorMat, true, aeroCover));
    group.add(createWheel(trackHalf, y, -wheelbaseHalf, radius, rearWidth, tireMat, customRim, caliperMat, rotorMat, false, aeroCover));
  };

  const addSideMirrors = (xOffset: number, y: number, z: number) => {
    [-1, 1].forEach((side) => {
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.032, 0.055), carbonMat);
      stalk.position.set(side * (xOffset + 0.05), y, z);
      stalk.rotation.z = side * 0.22;
      group.add(stalk);

      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.072, 0.12), carbonMat);
      mirror.position.set(side * (xOffset + 0.14), y + 0.035, z - 0.02);
      mirror.rotation.y = side * -0.22;
      mirror.castShadow = true;
      group.add(mirror);
    });
  };

  const addModernLights = (
    frontZ: number,
    rearZ: number,
    halfWidth: number,
    frontY: number,
    rearY: number,
    fullRearBar: boolean,
    frontMat: THREE.Material = headlightMat,
  ) => {
    [-1, 1].forEach((side) => {
      // Dark recessed headlamp pocket + sharp angled matrix LED blade + crisp DRL eyebrow
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.095, 0.08), darkTrimMat);
      housing.position.set(side * halfWidth * 0.72, frontY, frontZ - 0.02);
      housing.rotation.y = side * -0.2;
      group.add(housing);

      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.042, 0.06), frontMat);
      blade.position.set(side * halfWidth * 0.73, frontY + 0.008, frontZ + 0.012);
      blade.rotation.y = side * -0.2;
      group.add(blade);

      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.05), drlCyanMat);
      drl.position.set(side * halfWidth * 0.78, frontY - 0.035, frontZ);
      drl.rotation.z = side * 0.22;
      drl.rotation.y = side * -0.18;
      group.add(drl);
    });

    // Recessed dark rear mesh fascia behind taillights
    const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 1.72, 0.16, 0.06), darkTrimMat);
    rearFascia.position.set(0, rearY - 0.02, rearZ + 0.01);
    group.add(rearFascia);

    if (fullRearBar) {
      const rearBar = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 1.66, 0.042, 0.065), taillightMat);
      rearBar.position.set(0, rearY, rearZ - 0.012);
      group.add(rearBar);

      // Vertical OLED outer taillight signature hooks
      [-1, 1].forEach((side) => {
        const hook = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.085, 0.065), taillightMat);
        hook.position.set(side * halfWidth * 0.76, rearY - 0.01, rearZ - 0.012);
        group.add(hook);
      });
    } else {
      [-1, 1].forEach((side) => {
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.068, 0.06), taillightMat);
        tail.position.set(side * halfWidth * 0.64, rearY, rearZ - 0.012);
        tail.rotation.y = side * 0.12;
        group.add(tail);
      });
    }
  };

  const addSwanNeckWing = (rearZ: number, height: number, width: number, pylonBaseY = 0.66) => {
    // Primary main airfoil plane
    const mainBlade = new THREE.Mesh(new THREE.BoxGeometry(width, 0.044, 0.28), carbonMat);
    mainBlade.position.set(0, height - 0.01, rearZ + 0.02);
    mainBlade.rotation.x = 0.12;
    mainBlade.castShadow = true;
    mainBlade.receiveShadow = true;
    group.add(mainBlade);

    // Secondary upper slotted DRS flap element
    const upperFlap = new THREE.Mesh(new THREE.BoxGeometry(width - 0.04, 0.032, 0.14), carbonMat);
    upperFlap.position.set(0, height + 0.045, rearZ - 0.12);
    upperFlap.rotation.x = 0.26;
    upperFlap.castShadow = true;
    group.add(upperFlap);

    const gurney = new THREE.Mesh(new THREE.BoxGeometry(width - 0.06, 0.022, 0.032), accentMat);
    gurney.position.set(0, height + 0.072, rearZ - 0.18);
    group.add(gurney);

    // Contoured swept wing endplates
    [-width / 2, width / 2].forEach((x) => {
      const endplate = extrudeProfile(
        [
          [rearZ - 0.22, height - 0.14],
          [rearZ - 0.22, height + 0.1],
          [rearZ + 0.22, height + 0.06],
          [rearZ + 0.2, height - 0.12],
        ],
        0.034,
        bodyMat,
        0.008,
      );
      endplate.position.x = x;
      group.add(endplate);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.032, 0.36), accentMat);
      trim.position.set(x, height - 0.09, rearZ - 0.01);
      group.add(trim);
    });

    // Top-mounted swan-neck pylons curving cleanly over the airfoil leading edge
    [-width * 0.21, width * 0.21].forEach((x) => {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.044, height - pylonBaseY + 0.08, 0.16), carbonMat);
      pylon.position.set(x, pylonBaseY + (height - pylonBaseY) * 0.54, rearZ + 0.12);
      pylon.rotation.x = -0.24;
      pylon.castShadow = true;
      group.add(pylon);

      const swanHook = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.052, 0.24), carbonMat);
      swanHook.position.set(x, height + 0.052, rearZ + 0.04);
      group.add(swanHook);
    });
  };

  const addExhausts = (rearZ: number, xOffsets: number[], y = 0.27, radius = 0.055, angleY = 0) => {
    const tipGeo = new THREE.CylinderGeometry(radius, radius * 1.12, 0.24, 16);
    tipGeo.rotateX(Math.PI / 2);
    const shroudGeo = new THREE.CylinderGeometry(radius * 1.24, radius * 1.28, 0.14, 16);
    shroudGeo.rotateX(Math.PI / 2);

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
      const shroud = new THREE.Mesh(shroudGeo, carbonMat);
      shroud.position.set(x, y, rearZ + 0.04);
      shroud.rotation.y = angleY;
      group.add(shroud);

      const tip = new THREE.Mesh(tipGeo, rimMat);
      tip.position.set(x, y, rearZ);
      tip.rotation.y = angleY;
      group.add(tip);

      const bore = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.78, 14), darkTrimMat);
      bore.rotation.y = Math.PI + angleY;
      bore.position.set(x, y, rearZ - 0.122);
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

  const buildModernSculptedCar = (spec: ModernCarSpec) => {
    const { wheelbaseHalf, wheelRadius, archRadius } = spec;

    // 1. Lofted central aerodynamic monocoque fuselage + sloped nose & hood
    const centerHull = createLoftedHull(
      [
        {
          z: -2.2,
          bottomY: spec.sillY + 0.02,
          waistY: spec.tailY * 0.72,
          topY: spec.tailY,
          crownY: spec.tailY + 0.04,
          halfWidth: 0.61,
          topHalfWidth: 0.54,
        },
        {
          z: -wheelbaseHalf,
          bottomY: spec.sillY,
          waistY: spec.rearCrestY * 0.68,
          topY: spec.rearCrestY - 0.06,
          crownY: spec.rearCrestY,
          halfWidth: 0.62,
          topHalfWidth: 0.56,
        },
        {
          z: -0.45,
          bottomY: spec.sillY,
          waistY: spec.waistY * 0.74,
          topY: spec.waistY + 0.05,
          crownY: spec.waistY + 0.09,
          halfWidth: 0.64,
          topHalfWidth: 0.58,
        },
        {
          z: 0.65,
          bottomY: spec.sillY,
          waistY: spec.hoodBaseY * 0.72,
          topY: spec.hoodBaseY,
          crownY: spec.hoodBaseY + 0.04,
          halfWidth: 0.63,
          topHalfWidth: 0.56,
        },
        {
          z: 1.28,
          bottomY: spec.sillY + 0.01,
          waistY: spec.hoodMidY * 0.72,
          topY: spec.hoodMidY,
          crownY: spec.hoodMidY + 0.04,
          halfWidth: 0.61,
          topHalfWidth: 0.53,
        },
        {
          z: 1.82,
          bottomY: spec.sillY + 0.01,
          waistY: spec.noseY + (spec.hoodMidY - spec.noseY) * 0.45,
          topY: spec.noseY + (spec.hoodMidY - spec.noseY) * 0.62,
          crownY: spec.noseY + (spec.hoodMidY - spec.noseY) * 0.7,
          halfWidth: 0.62,
          topHalfWidth: 0.55,
        },
        {
          z: 2.24,
          bottomY: spec.sillY + 0.01,
          waistY: spec.noseY - 0.02,
          topY: spec.noseY,
          crownY: spec.noseY + 0.025,
          halfWidth: 0.61,
          topHalfWidth: 0.54,
        },
      ],
      bodyMat,
    );
    group.add(centerHull);

    // Seamless front lower intake fascia bridging left and right fenders cleanly
    const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(1.42, Math.max(0.08, spec.noseY - spec.sillY - 0.02), 0.14), darkTrimMat);
    frontGrille.position.set(0, spec.sillY + (spec.noseY - spec.sillY) * 0.45, 2.22);
    group.add(frontGrille);

    // 2. Sculpted side fender pods with real semicircular wheel-arch cutouts
    const wellTopGeo = new THREE.CylinderGeometry(
      archRadius - 0.032,
      archRadius - 0.032,
      spec.fenderWidth - 0.02,
      22,
      1,
      true,
      0,
      Math.PI,
    );
    wellTopGeo.rotateZ(Math.PI / 2);
    const wellBackGeo = new THREE.CircleGeometry(archRadius - 0.03, 22);
    wellBackGeo.rotateY(Math.PI / 2);

    [-spec.fenderX, spec.fenderX].forEach((xPos) => {
      const fenderPod = createSculptedFenderPod(
        {
          wheelbaseHalf,
          wheelRadius,
          archRadius,
          width: spec.fenderWidth,
          sillY: spec.sillY,
          noseY: spec.noseY,
          frontCrestY: spec.frontCrestY,
          waistY: spec.waistY,
          rearCrestY: spec.rearCrestY,
          tailY: spec.tailY,
        },
        bodyMat,
      );
      fenderPod.position.x = xPos;
      group.add(fenderPod);

      [-wheelbaseHalf, wheelbaseHalf].forEach((zAxle) => {
        const linerTop = new THREE.Mesh(wellTopGeo, wellLinerMat);
        linerTop.position.set(xPos > 0 ? spec.fenderX - 0.02 : -spec.fenderX + 0.02, wheelRadius, zAxle);
        group.add(linerTop);

        const linerBack = new THREE.Mesh(wellBackGeo, wellLinerMat);
        linerBack.position.set(xPos > 0 ? 0.635 : -0.635, wheelRadius, zAxle);
        group.add(linerBack);
      });

      // Sidepod aerodynamic intake scoops behind doors
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.78), darkTrimMat);
      scoop.position.set(xPos > 0 ? 0.89 : -0.89, spec.waistY * 0.68, -0.45);
      group.add(scoop);

      // Top fender louver vents
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.022, 0.24), darkTrimMat);
      louver.position.set(xPos, spec.frontCrestY - 0.004, wheelbaseHalf + 0.02);
      louver.rotation.x = 0.08;
      group.add(louver);

      if (spec.hasNeonSkirt) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.04, 3.2), glowAccentMat);
        blade.position.set(xPos > 0 ? 0.99 : -0.99, spec.sillY + 0.04, 0);
        group.add(blade);
      }
    });

    // 3. Cockpit Canopy (Open Speedster vs Teardrop Coupe/Hypercar/SUV)
    if (spec.hasOpenCockpit) {
      const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.14, 1.05), darkTrimMat);
      cockpit.position.set(0, spec.hoodBaseY + 0.02, -0.05);
      group.add(cockpit);

      const visor = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.18, 0.08), glassMat);
      visor.position.set(0, spec.hoodBaseY + 0.14, 0.56);
      visor.rotation.x = -0.56;
      group.add(visor);

      [-0.34, 0.34].forEach((x) => {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.22), carbonMat);
        seat.position.set(x, spec.hoodBaseY + 0.18, -0.42);
        seat.rotation.x = -0.2;
        group.add(seat);

        const hump = createLoftedHull(
          [
            { z: -1.75, bottomY: spec.tailY, waistY: spec.tailY + 0.06, topY: spec.tailY + 0.12, crownY: spec.tailY + 0.14, halfWidth: 0.18, topHalfWidth: 0.12 },
            { z: -0.62, bottomY: spec.waistY + 0.05, waistY: spec.roofPeakY - 0.12, topY: spec.roofPeakY - 0.04, crownY: spec.roofPeakY, halfWidth: 0.22, topHalfWidth: 0.15 },
            { z: -0.46, bottomY: spec.waistY + 0.05, waistY: spec.waistY + 0.14, topY: spec.waistY + 0.2, crownY: spec.waistY + 0.22, halfWidth: 0.2, topHalfWidth: 0.15 },
          ],
          bodyMat,
        );
        hump.position.x = x;
        group.add(hump);

        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.9), accentMat);
        stripe.position.set(x, spec.roofPeakY - 0.04, -1.16);
        stripe.rotation.x = 0.22;
        group.add(stripe);
      });
    } else {
      const canopy = createLoftedHull(
        [
          {
            z: spec.canopyRearZ,
            bottomY: spec.tailY,
            waistY: spec.tailY + 0.05,
            topY: spec.tailY + 0.08,
            crownY: spec.tailY + 0.09,
            halfWidth: spec.canopyHalfW * 0.65,
            topHalfWidth: spec.canopyHalfW * 0.45,
          },
          {
            z: spec.roofRearZ - 0.35,
            bottomY: spec.waistY + 0.03,
            waistY: spec.waistY + (spec.roofPeakY - spec.waistY) * 0.48,
            topY: spec.waistY + (spec.roofPeakY - spec.waistY) * 0.72,
            crownY: spec.waistY + (spec.roofPeakY - spec.waistY) * 0.78,
            halfWidth: spec.canopyHalfW * 0.9,
            topHalfWidth: spec.canopyHalfW * 0.68,
          },
          {
            z: spec.roofRearZ,
            bottomY: spec.waistY + 0.03,
            waistY: spec.waistY + (spec.roofPeakY - spec.waistY) * 0.65,
            topY: spec.roofPeakY - 0.03,
            crownY: spec.roofPeakY,
            halfWidth: spec.canopyHalfW,
            topHalfWidth: spec.canopyHalfW * 0.74,
          },
          {
            z: spec.roofFrontZ,
            bottomY: spec.hoodBaseY,
            waistY: spec.hoodBaseY + (spec.roofPeakY - spec.hoodBaseY) * 0.62,
            topY: spec.roofPeakY - 0.05,
            crownY: spec.roofPeakY - 0.02,
            halfWidth: spec.canopyHalfW,
            topHalfWidth: spec.canopyHalfW * 0.76,
          },
          {
            z: (spec.roofFrontZ + spec.canopyFrontZ) * 0.5,
            bottomY: spec.hoodBaseY - 0.03,
            waistY: spec.hoodBaseY + (spec.roofPeakY - spec.hoodBaseY) * 0.32,
            topY: spec.hoodBaseY + (spec.roofPeakY - spec.hoodBaseY) * 0.45,
            crownY: spec.hoodBaseY + (spec.roofPeakY - spec.hoodBaseY) * 0.48,
            halfWidth: spec.canopyHalfW * 1.02,
            topHalfWidth: spec.canopyHalfW * 0.82,
          },
          {
            z: spec.canopyFrontZ,
            bottomY: spec.hoodBaseY - 0.07,
            waistY: spec.hoodBaseY - 0.02,
            topY: spec.hoodBaseY + 0.01,
            crownY: spec.hoodBaseY + 0.02,
            halfWidth: spec.canopyHalfW * 0.98,
            topHalfWidth: spec.canopyHalfW * 0.84,
          },
        ],
        glassMat,
      );
      group.add(canopy);

      // Painted roof spine / structural halo arch
      if (vehicle.bodyStyle !== 'ev' || options.racePrototype) {
        const roofSpine = createLoftedHull(
          [
            {
              z: spec.roofRearZ - 0.95,
              bottomY: spec.tailY,
              waistY: spec.tailY + 0.08,
              topY: spec.tailY + 0.14,
              crownY: spec.tailY + 0.16,
              halfWidth: 0.16,
              topHalfWidth: 0.12,
            },
            {
              z: spec.roofRearZ,
              bottomY: spec.roofPeakY - 0.09,
              waistY: spec.roofPeakY - 0.03,
              topY: spec.roofPeakY + 0.02,
              crownY: spec.roofPeakY + 0.04,
              halfWidth: spec.canopyHalfW * 0.48,
              topHalfWidth: spec.canopyHalfW * 0.34,
            },
            {
              z: spec.roofFrontZ,
              bottomY: spec.roofPeakY - 0.1,
              waistY: spec.roofPeakY - 0.04,
              topY: spec.roofPeakY + 0.01,
              crownY: spec.roofPeakY + 0.025,
              halfWidth: spec.canopyHalfW * 0.44,
              topHalfWidth: spec.canopyHalfW * 0.32,
            },
          ],
          bodyMat,
        );
        group.add(roofSpine);

        // Sculpted C-pillar flying buttress sails framing side windows & rear haunches
        [-spec.canopyHalfW * 0.74, spec.canopyHalfW * 0.74].forEach((x) => {
          const cPillar = extrudeProfile(
            [
              [spec.roofRearZ - 0.75, spec.tailY + 0.02],
              [spec.roofRearZ - 0.15, spec.roofPeakY - 0.05],
              [spec.roofRearZ + 0.08, spec.roofPeakY - 0.04],
              [spec.roofRearZ - 0.28, spec.tailY + 0.02],
            ],
            0.09,
            bodyMat,
            0.015,
          );
          cPillar.position.x = x;
          group.add(cPillar);
        });
      }
    }

    // 4. Body-style signature details
    if (spec.hasRoofScoop) {
      const snorkel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.46), carbonMat);
      snorkel.position.set(0, spec.roofPeakY + 0.07, spec.roofRearZ + 0.15);
      group.add(snorkel);
    }

    if (spec.hasSharkFin) {
      const sharkFin = extrudeProfile(
        [
          [-1.92, spec.tailY],
          [-1.88, spec.tailY + 0.24],
          [-0.45, spec.roofPeakY - 0.01],
          [-0.45, spec.tailY + 0.06],
        ],
        0.045,
        carbonMat,
        0.01,
      );
      group.add(sharkFin);
    }

    if (spec.hasEngineGlass) {
      const engineGlass = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.05, 0.96), glassMat);
      engineGlass.position.set(0, spec.rearCrestY - 0.01, -1.32);
      engineGlass.rotation.x = 0.06;
      group.add(engineGlass);

      [-0.18, 0.18].forEach((x) => {
        const manifold = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.76), glowAccentMat);
        manifold.position.set(x, spec.rearCrestY - 0.03, -1.32);
        group.add(manifold);
      });
    }

    if (spec.hasBlower) {
      const blower = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.64), carbonMat);
      blower.position.set(0, spec.hoodMidY + 0.09, 1.32);
      blower.castShadow = true;
      group.add(blower);

      const intakeBar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.08), rimMat);
      intakeBar.position.set(0, spec.hoodMidY + 0.12, 1.64);
      group.add(intakeBar);
    }

    if (spec.hasCarbonHood) {
      const carbonHood = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.025, 0.98), carbonMat);
      carbonHood.position.set(0, spec.hoodMidY + 0.02, 1.56);
      carbonHood.rotation.x = 0.21;
      group.add(carbonHood);
    } else {
      const hoodAccent = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.88), accentMat);
      hoodAccent.position.set(0, (spec.noseY + spec.hoodMidY) * 0.56, 1.72);
      hoodAccent.rotation.x = 0.25;
      group.add(hoodAccent);
    }

    if (spec.hasButtressFins) {
      [-0.62, 0.62].forEach((x) => {
        const fin = extrudeProfile(
          [
            [-1.92, spec.tailY],
            [-1.82, spec.tailY + 0.28],
            [-0.48, spec.roofPeakY - 0.04],
            [-0.48, spec.tailY],
          ],
          0.08,
          bodyMat,
          0.015,
        );
        fin.position.x = x;
        group.add(fin);
      });
    }

    if (spec.hasRoofRails) {
      [-0.58, 0.58].forEach((x) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 1.8), rimMat);
        rail.position.set(x, spec.roofPeakY + 0.04, -0.45);
        group.add(rail);
      });
    }

    if (spec.hasDiveCanards) {
      [-0.96, 0.96].forEach((x) => {
        const canard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.032, 0.34), accentMat);
        canard.position.set(x, spec.sillY + 0.16, 1.98);
        canard.rotation.z = x > 0 ? -0.25 : 0.25;
        group.add(canard);
      });
    }

    // 5. Carbon front splitter + support tie-rods, hood NACA vent, side skirts & Venturi diffuser
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.042, 0.56), carbonMat);
    splitter.position.set(0, spec.sillY - 0.015, 2.08);
    splitter.castShadow = true;
    splitter.receiveShadow = true;
    group.add(splitter);

    // Metallic front splitter tie-rods & recessed hood heat extractor vent
    [-0.4, 0.4].forEach((x) => {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.18, 8), rimMat);
      rod.position.set(x, spec.sillY + 0.06, 2.24);
      rod.rotation.x = 0.25;
      group.add(rod);
    });
    const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.025, 0.3), darkTrimMat);
    hoodVent.position.set(0, spec.hoodMidY + 0.008, 1.36);
    hoodVent.rotation.x = 0.18;
    group.add(hoodVent);

    [-0.95, 0.95].forEach((x) => {
      const endFence = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.13, 0.38), accentMat);
      endFence.position.set(x, spec.sillY + 0.045, 2.1);
      group.add(endFence);

      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.042, 1.98), carbonMat);
      skirt.position.set(x, spec.sillY - 0.01, 0);
      skirt.receiveShadow = true;
      group.add(skirt);

      // Rear quarter aero side-skirt flick winglet
      const rearFlick = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.13, 0.24), carbonMat);
      rearFlick.position.set(x > 0 ? 1.0 : -1.0, spec.sillY + 0.05, -0.86);
      group.add(rearFlick);
    });

    // Sculpted rear bumper valence & louvered cooling grille
    const rearBumperTrim = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 0.12), carbonMat);
    rearBumperTrim.position.set(0, spec.sillY + 0.16, -2.18);
    group.add(rearBumperTrim);

    const diffuserDeck = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.055, 0.38), carbonMat);
    diffuserDeck.position.set(0, spec.sillY + 0.03, -2.14);
    diffuserDeck.rotation.x = -0.18;
    group.add(diffuserDeck);

    for (let i = -3; i <= 3; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.16, 0.36), carbonMat);
      fin.position.set(i * 0.24, spec.sillY + 0.05, -2.18);
      group.add(fin);
    }

    // 6. Modern Rear Wing / Active Lip
    if (spec.wingStyle === 'swanNeck' || spec.wingStyle === 'tallGT') {
      const wy = spec.wingY ?? (spec.wingStyle === 'tallGT' ? 1.18 : 1.06);
      addSwanNeckWing(-2.08, wy, 1.94, spec.tailY);
    } else if (spec.wingStyle === 'ducktail') {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.075, 0.22), carbonMat);
      lip.position.set(0, spec.tailY + 0.045, -2.12);
      lip.rotation.x = 0.26;
      lip.castShadow = true;
      group.add(lip);
    }

    // 7. Mirrors, Modern LED Blade Headlights, Segmented OLED Taillights & Rain Light
    addSideMirrors(0.92, spec.waistY + 0.1, 0.68);
    addModernLights(
      2.14,
      -2.21,
      0.92,
      spec.noseY + 0.035,
      spec.tailY - 0.08,
      Boolean(spec.hasFullLightbar),
      spec.hasEnduranceHeads ? enduranceHeadMat : headlightMat,
    );

    const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.095, 0.05), taillightMat);
    rainLight.position.set(0, spec.sillY + 0.18, -2.23);
    group.add(rainLight);

    // 8. Recessed Wheels inside all 4 wheel arches
    addWheels(
      wheelbaseHalf,
      spec.trackHalf,
      wheelRadius,
      spec.frontWheelWidth,
      spec.rearWheelWidth,
      spec.useGoldRims ? goldRimMat : rimMat,
      Boolean(spec.aeroWheelCovers),
    );

    addExhausts(
      -2.22,
      spec.exhaustOffsets,
      spec.exhaustY,
      spec.exhaustRadius ?? 0.052,
      spec.exhaustAngleY ?? 0,
    );
  };

  if (options.racePrototype) {
    buildModernSculptedCar({
      wheelbaseHalf: 1.42,
      wheelRadius: 0.36,
      archRadius: 0.445,
      trackHalf: 0.795,
      frontWheelWidth: 0.28,
      rearWheelWidth: 0.31,
      fenderX: 0.805,
      fenderWidth: 0.32,
      sillY: 0.15,
      noseY: 0.28,
      frontCrestY: 0.72,
      waistY: 0.59,
      rearCrestY: 0.78,
      tailY: 0.63,
      hoodMidY: 0.56,
      hoodBaseY: 0.64,
      roofPeakY: 1.08,
      roofFrontZ: 0.3,
      roofRearZ: -0.24,
      canopyFrontZ: 1.15,
      canopyRearZ: -1.34,
      canopyHalfW: 0.54,
      wingStyle: vehicle.bodyStyle === 'gt' || vehicle.bodyStyle === 'drift' ? 'tallGT' : 'swanNeck',
      wingY: vehicle.bodyStyle === 'gt' || vehicle.bodyStyle === 'drift' ? 1.14 : 1.06,
      hasSharkFin: true,
      hasRoofScoop: true,
      hasDiveCanards: true,
      hasFullLightbar: true,
      exhaustOffsets: [-0.22, 0.22],
      exhaustY: 0.3,
    });
  } else {
    switch (vehicle.bodyStyle) {
      case 'supercar':
        buildModernSculptedCar({
          wheelbaseHalf: 1.42,
          wheelRadius: 0.36,
          archRadius: 0.445,
          trackHalf: 0.795,
          frontWheelWidth: 0.28,
          rearWheelWidth: 0.32,
          fenderX: 0.805,
          fenderWidth: 0.32,
          sillY: 0.14,
          noseY: 0.26,
          frontCrestY: 0.71,
          waistY: 0.58,
          rearCrestY: 0.78,
          tailY: 0.64,
          hoodMidY: 0.52,
          hoodBaseY: 0.62,
          roofPeakY: 1.1,
          roofFrontZ: 0.48,
          roofRearZ: -0.14,
          canopyFrontZ: 1.32,
          canopyRearZ: -0.95,
          canopyHalfW: 0.55,
          wingStyle: 'swanNeck',
          wingY: 1.05,
          hasEngineGlass: true,
          hasFullLightbar: true,
          exhaustOffsets: [-0.16, 0.16],
          exhaustY: 0.34,
          exhaustRadius: 0.06,
        });
        break;

      case 'gt':
        buildModernSculptedCar({
          wheelbaseHalf: 1.42,
          wheelRadius: 0.36,
          archRadius: 0.445,
          trackHalf: 0.795,
          frontWheelWidth: 0.28,
          rearWheelWidth: 0.32,
          fenderX: 0.805,
          fenderWidth: 0.32,
          sillY: 0.14,
          noseY: 0.29,
          frontCrestY: 0.74,
          waistY: 0.62,
          rearCrestY: 0.8,
          tailY: 0.66,
          hoodMidY: 0.58,
          hoodBaseY: 0.68,
          roofPeakY: 1.18,
          roofFrontZ: 0.36,
          roofRearZ: -0.32,
          canopyFrontZ: 1.1,
          canopyRearZ: -1.2,
          canopyHalfW: 0.54,
          wingStyle: 'tallGT',
          wingY: 1.2,
          hasRoofScoop: true,
          hasSharkFin: true,
          hasDiveCanards: true,
          hasFullLightbar: true,
          hasEnduranceHeads: true,
          exhaustOffsets: [-0.5, -0.34, 0.34, 0.5],
          exhaustY: 0.24,
        });
        break;

      case 'cyber':
        buildModernSculptedCar({
          wheelbaseHalf: 1.42,
          wheelRadius: 0.36,
          archRadius: 0.445,
          trackHalf: 0.795,
          frontWheelWidth: 0.28,
          rearWheelWidth: 0.32,
          fenderX: 0.805,
          fenderWidth: 0.32,
          sillY: 0.15,
          noseY: 0.27,
          frontCrestY: 0.7,
          waistY: 0.58,
          rearCrestY: 0.76,
          tailY: 0.62,
          hoodMidY: 0.52,
          hoodBaseY: 0.62,
          roofPeakY: 1.08,
          roofFrontZ: 0.42,
          roofRearZ: -0.22,
          canopyFrontZ: 1.22,
          canopyRearZ: -1.12,
          canopyHalfW: 0.53,
          wingStyle: 'swanNeck',
          wingY: 1.06,
          hasButtressFins: true,
          hasNeonSkirt: true,
          hasFullLightbar: true,
          exhaustOffsets: [-0.24, 0.24],
          exhaustY: 0.32,
        });
        break;

      case 'ev':
        buildModernSculptedCar({
          wheelbaseHalf: 1.42,
          wheelRadius: 0.37,
          archRadius: 0.45,
          trackHalf: 0.8,
          frontWheelWidth: 0.28,
          rearWheelWidth: 0.3,
          fenderX: 0.805,
          fenderWidth: 0.32,
          sillY: 0.16,
          noseY: 0.34,
          frontCrestY: 0.74,
          waistY: 0.65,
          rearCrestY: 0.8,
          tailY: 0.68,
          hoodMidY: 0.62,
          hoodBaseY: 0.7,
          roofPeakY: 1.22,
          roofFrontZ: 0.45,
          roofRearZ: -0.36,
          canopyFrontZ: 1.24,
          canopyRearZ: -1.48,
          canopyHalfW: 0.56,
          wingStyle: 'ducktail',
          hasFullLightbar: true,
          aeroWheelCovers: true,
          exhaustOffsets: [-0.28, 0.28],
          exhaustY: 0.24,
        });
        break;

      case 'drift':
        buildModernSculptedCar({
          wheelbaseHalf: 1.4,
          wheelRadius: 0.36,
          archRadius: 0.445,
          trackHalf: 0.8,
          frontWheelWidth: 0.28,
          rearWheelWidth: 0.32,
          fenderX: 0.805,
          fenderWidth: 0.32,
          sillY: 0.15,
          noseY: 0.34,
          frontCrestY: 0.76,
          waistY: 0.66,
          rearCrestY: 0.82,
          tailY: 0.68,
          hoodMidY: 0.62,
          hoodBaseY: 0.72,
          roofPeakY: 1.22,
          roofFrontZ: 0.38,
          roofRearZ: -0.36,
          canopyFrontZ: 1.06,
          canopyRearZ: -1.18,
          canopyHalfW: 0.54,
          wingStyle: 'tallGT',
          wingY: 1.22,
          hasCarbonHood: true,
          hasNeonSkirt: true,
          useGoldRims: true,
          exhaustOffsets: [0.54],
          exhaustY: 0.24,
          exhaustRadius: 0.085,
          exhaustAngleY: -0.2,
        });
        break;

      case 'muscle':
        buildModernSculptedCar({
          wheelbaseHalf: 1.4,
          wheelRadius: 0.37,
          archRadius: 0.45,
          trackHalf: 0.8,
          frontWheelWidth: 0.28,
          rearWheelWidth: 0.32,
          fenderX: 0.805,
          fenderWidth: 0.32,
          sillY: 0.16,
          noseY: 0.4,
          frontCrestY: 0.8,
          waistY: 0.71,
          rearCrestY: 0.86,
          tailY: 0.72,
          hoodMidY: 0.7,
          hoodBaseY: 0.78,
          roofPeakY: 1.24,
          roofFrontZ: 0.26,
          roofRearZ: -0.52,
          canopyFrontZ: 0.96,
          canopyRearZ: -1.36,
          canopyHalfW: 0.55,
          wingStyle: 'ducktail',
          hasBlower: true,
          exhaustOffsets: [-0.54, -0.36, 0.36, 0.54],
          exhaustY: 0.25,
        });
        break;

      case 'speedster':
        buildModernSculptedCar({
          wheelbaseHalf: 1.4,
          wheelRadius: 0.36,
          archRadius: 0.445,
          trackHalf: 0.795,
          frontWheelWidth: 0.28,
          rearWheelWidth: 0.31,
          fenderX: 0.805,
          fenderWidth: 0.32,
          sillY: 0.15,
          noseY: 0.32,
          frontCrestY: 0.74,
          waistY: 0.64,
          rearCrestY: 0.8,
          tailY: 0.66,
          hoodMidY: 0.58,
          hoodBaseY: 0.68,
          roofPeakY: 1.04,
          roofFrontZ: 0.3,
          roofRearZ: -0.4,
          canopyFrontZ: 0.9,
          canopyRearZ: -1.2,
          canopyHalfW: 0.54,
          wingStyle: 'ducktail',
          hasOpenCockpit: true,
          hasFullLightbar: true,
          exhaustOffsets: [-0.42, 0.42],
          exhaustY: 0.25,
        });
        break;

      case 'suv':
        buildModernSculptedCar({
          wheelbaseHalf: 1.44,
          wheelRadius: 0.41,
          archRadius: 0.495,
          trackHalf: 0.81,
          frontWheelWidth: 0.3,
          rearWheelWidth: 0.32,
          fenderX: 0.81,
          fenderWidth: 0.32,
          sillY: 0.22,
          noseY: 0.54,
          frontCrestY: 0.98,
          waistY: 0.92,
          rearCrestY: 1.02,
          tailY: 0.94,
          hoodMidY: 0.86,
          hoodBaseY: 0.96,
          roofPeakY: 1.54,
          roofFrontZ: 0.38,
          roofRearZ: -1.52,
          canopyFrontZ: 1.15,
          canopyRearZ: -2.08,
          canopyHalfW: 0.62,
          wingStyle: 'none',
          hasRoofRails: true,
          hasFullLightbar: true,
          exhaustOffsets: [-0.56, -0.4, 0.4, 0.56],
          exhaustY: 0.3,
        });
        break;

      case 'buggy': {
        // Modern Sculpted Baja Trophy Raid Machine
        const tub = createLoftedHull(
          [
            { z: -1.72, bottomY: 0.42, waistY: 0.68, topY: 0.86, crownY: 0.9, halfWidth: 0.68, topHalfWidth: 0.56 },
            { z: -0.2, bottomY: 0.4, waistY: 0.72, topY: 0.9, crownY: 0.94, halfWidth: 0.74, topHalfWidth: 0.62 },
            { z: 1.1, bottomY: 0.42, waistY: 0.68, topY: 0.82, crownY: 0.86, halfWidth: 0.7, topHalfWidth: 0.58 },
            { z: 1.76, bottomY: 0.44, waistY: 0.6, topY: 0.72, crownY: 0.74, halfWidth: 0.58, topHalfWidth: 0.48 },
          ],
          bodyMat,
        );
        group.add(tub);

        const skid = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.07, 0.65), rimMat);
        skid.position.set(0, 0.38, 1.68);
        skid.rotation.x = -0.38;
        group.add(skid);

        const cageMat = new THREE.MeshStandardMaterial({
          color: 0x1a1f2b,
          roughness: 0.32,
          metalness: 0.86,
        });
        const hoop = (z: number, h: number) => {
          const pts: THREE.Vector3[] = [];
          for (let i = 0; i <= 12; i++) {
            const t = i / 12;
            const a = Math.PI * t;
            pts.push(new THREE.Vector3(Math.cos(a) * 0.66, 0.86 + Math.sin(a) * h, z));
          }
          const curve = new THREE.CatmullRomCurve3(pts);
          const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.05, 10), cageMat);
          tube.castShadow = true;
          group.add(tube);
        };
        hoop(0.6, 0.68);
        hoop(-0.6, 0.68);

        [-0.66, 0.66].forEach((x) => {
          const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 1.36, 10), cageMat);
          rail.rotation.x = Math.PI / 2;
          rail.position.set(x, 1.54, 0);
          group.add(rail);
        });

        const roof = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.055, 1.26), carbonMat);
        roof.position.set(0, 1.59, 0);
        roof.castShadow = true;
        group.add(roof);

        [-1.18, 1.18].forEach((z) => {
          [-1, 1].forEach((side) => {
            const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.56, 10), accentMat);
            strut.position.set(side * 0.72, 0.68, z);
            strut.rotation.z = side * 0.42;
            group.add(strut);
          });
        });

        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.09, 0.14), carbonMat);
        bar.position.set(0, 1.66, 0.55);
        group.add(bar);
        for (let i = 0; i < 4; i++) {
          const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.08, 12), headlightMat);
          lamp.rotation.x = Math.PI / 2;
          lamp.position.set(-0.42 + i * 0.28, 1.66, 0.62);
          group.add(lamp);
        }

        const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 20), tireMat);
        spare.rotation.x = 0.85;
        spare.position.set(0, 1.0, -1.42);
        spare.castShadow = true;
        group.add(spare);

        addModernLights(1.76, -1.72, 0.72, 0.66, 0.72, true);
        addWheels(1.18, 0.94, 0.5, 0.38, 0.4);
        addExhausts(-1.72, [-0.32, 0.32], 0.44);
        break;
      }

      case 'formula': {
        // Modern Sculpted Grand Prix F1 Aero w/ Halo Cockpit & Lofted Sidepods
        const nose = createLoftedHull(
          [
            { z: -1.96, bottomY: 0.18, waistY: 0.46, topY: 0.78, crownY: 0.92, halfWidth: 0.44, topHalfWidth: 0.26 },
            { z: -0.75, bottomY: 0.16, waistY: 0.48, topY: 0.84, crownY: 0.96, halfWidth: 0.46, topHalfWidth: 0.3 },
            { z: 0.15, bottomY: 0.16, waistY: 0.44, topY: 0.6, crownY: 0.64, halfWidth: 0.42, topHalfWidth: 0.34 },
            { z: 1.45, bottomY: 0.18, waistY: 0.3, topY: 0.4, crownY: 0.43, halfWidth: 0.24, topHalfWidth: 0.18 },
            { z: 2.26, bottomY: 0.16, waistY: 0.21, topY: 0.24, crownY: 0.26, halfWidth: 0.14, topHalfWidth: 0.1 },
          ],
          bodyMat,
        );
        group.add(nose);

        const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.32, 1.15), accentMat);
        sharkFin.position.set(0, 1.0, -1.18);
        group.add(sharkFin);

        [-0.72, 0.72].forEach((x) => {
          const pod = createLoftedHull(
            [
              { z: -1.35, bottomY: 0.16, waistY: 0.36, topY: 0.48, crownY: 0.52, halfWidth: 0.16, topHalfWidth: 0.12 },
              { z: -0.25, bottomY: 0.16, waistY: 0.44, topY: 0.58, crownY: 0.62, halfWidth: 0.25, topHalfWidth: 0.2 },
              { z: 0.46, bottomY: 0.16, waistY: 0.42, topY: 0.58, crownY: 0.62, halfWidth: 0.24, topHalfWidth: 0.19 },
            ],
            accentMat,
          );
          pod.position.x = x;
          group.add(pod);

          const intake = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.08), darkTrimMat);
          intake.position.set(x, 0.44, 0.48);
          group.add(intake);
        });

        // Modern F1 Halo cockpit protection hoop
        const haloPts = [
          new THREE.Vector3(-0.24, 0.66, -0.45),
          new THREE.Vector3(-0.26, 0.82, -0.1),
          new THREE.Vector3(0, 0.84, 0.32),
          new THREE.Vector3(0.26, 0.82, -0.1),
          new THREE.Vector3(0.24, 0.66, -0.45),
        ];
        const haloCurve = new THREE.CatmullRomCurve3(haloPts);
        const halo = new THREE.Mesh(new THREE.TubeGeometry(haloCurve, 20, 0.036, 8), carbonMat);
        group.add(halo);
        const haloPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.24, 8), carbonMat);
        haloPillar.position.set(0, 0.72, 0.34);
        haloPillar.rotation.x = 0.25;
        group.add(haloPillar);

        const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.96), darkTrimMat);
        cockpit.position.set(0, 0.62, -0.15);
        group.add(cockpit);

        const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), accentMat);
        helmet.position.set(0, 0.76, -0.2);
        group.add(helmet);

        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.075, 0.15), drlCyanMat);
        visor.position.set(0, 0.78, -0.08);
        group.add(visor);

        const frontWing = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.052, 0.42), carbonMat);
        frontWing.position.set(0, 0.16, 2.08);
        frontWing.castShadow = true;
        group.add(frontWing);

        const frontFlap = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.036, 0.18), accentMat);
        frontFlap.position.set(0, 0.21, 1.96);
        frontFlap.rotation.x = 0.22;
        group.add(frontFlap);

        [-1.07, 1.07].forEach((x) => {
          const ep = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.2, 0.46), accentMat);
          ep.position.set(x, 0.23, 2.08);
          group.add(ep);
        });

        addSwanNeckWing(-1.94, 1.14, 1.94, 0.72);

        const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.05), taillightMat);
        rainLight.position.set(0, 0.46, -2.02);
        group.add(rainLight);

        addModernLights(2.16, -2.0, 0.42, 0.3, 0.6, false);
        addWheels(1.45, 1.0, 0.4, 0.34, 0.38);
        addExhausts(-2.0, [0], 0.38);
        break;
      }

      case 'sedan':
      default:
        buildModernSculptedCar({
          wheelbaseHalf: 1.4,
          wheelRadius: 0.37,
          archRadius: 0.45,
          trackHalf: 0.8,
          frontWheelWidth: 0.28,
          rearWheelWidth: 0.3,
          fenderX: 0.805,
          fenderWidth: 0.32,
          sillY: 0.16,
          noseY: 0.36,
          frontCrestY: 0.76,
          waistY: 0.66,
          rearCrestY: 0.82,
          tailY: 0.69,
          hoodMidY: 0.64,
          hoodBaseY: 0.72,
          roofPeakY: 1.24,
          roofFrontZ: 0.34,
          roofRearZ: -0.42,
          canopyFrontZ: 1.04,
          canopyRearZ: -1.32,
          canopyHalfW: 0.56,
          wingStyle: 'swanNeck',
          wingY: 1.06,
          hasFullLightbar: true,
          exhaustOffsets: [-0.46, -0.32, 0.32, 0.46],
          exhaustY: 0.25,
        });
        break;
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
  _speedBlurRatio: number = 0,
) {
  carGroup.traverse((child) => {
    if (child.name === 'wheel') {
      child.rotation.x += wheelDeltaAngle;
    }
  });

  const tailMat = carGroup.userData.taillightMat as THREE.MeshBasicMaterial | undefined;
  const tailMats = carGroup.userData.taillightMats as THREE.MeshBasicMaterial[] | undefined;
  const applyTailBrightness = (mat: THREE.MeshBasicMaterial) => {
    if (isBraking) {
      mat.color.setRGB(2.2, 0.022, 0.012);
    } else {
      mat.color.setRGB(0.95, 0.014, 0.008);
    }
  };
  if (tailMat) {
    applyTailBrightness(tailMat);
  }
  if (tailMats && tailMats.length > 0) {
    tailMats.forEach(applyTailBrightness);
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
