import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { GraphicsQuality } from '../../types/game';

export interface ExternalModelOptions {
  primaryColor?: string;
  secondaryColor?: string;
  targetLength?: number;
  withNitroFlames?: boolean;
  isRaceCar?: boolean;
  graphicsQuality?: GraphicsQuality;
}

interface ModelProfile {
  yawOffset?: number;
  targetLength?: number;
  preservePaintMap?: boolean;
}

const MODEL_PROFILES: Record<string, ModelProfile> = {
  '/models/ferrari.glb': { yawOffset: Math.PI, targetLength: 4.65 },
  '/models/bmw-m4.glb': { yawOffset: 0, targetLength: 4.7 },
  '/models/mustang-shelby.glb': { yawOffset: 0, targetLength: 4.72 },
  '/models/911-turbo-s.glb': { yawOffset: 0, targetLength: 4.6 },
  '/models/car-concept.glb': { yawOffset: 0, targetLength: 4.68 },
  '/models/streamliner.glb': { yawOffset: 0, targetLength: 4.86 },
  '/models/endurance.glb': { yawOffset: 0, targetLength: 4.8 },
  '/models/rally.glb': { yawOffset: 0, targetLength: 4.66 },
  '/models/hypercar.glb': { yawOffset: 0, targetLength: 4.74 },
  '/models/wedge.glb': { yawOffset: 0, targetLength: 4.55 },
  '/models/mclaren.glb': { yawOffset: 0, targetLength: 5.1, preservePaintMap: true },
  '/models/mercedes-gls-580.glb': { yawOffset: 0, targetLength: 4.84 },
};

function resolveTierModelUrl(modelUrl: string, graphicsQuality?: GraphicsQuality): string {
  if (graphicsQuality === 'low' && modelUrl.startsWith('/models/')) {
    return modelUrl.replace('/models/', '/models-low/');
  }
  return modelUrl;
}

const cachedRawTemplates = new Map<string, Promise<THREE.Group>>();

let sharedGltfLoader: GLTFLoader | null = null;
function getGltfLoader(): GLTFLoader {
  if (!sharedGltfLoader) {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/draco/gltf/');
    sharedGltfLoader = new GLTFLoader();
    sharedGltfLoader.setDRACOLoader(dracoLoader);
    sharedGltfLoader.setMeshoptDecoder(MeshoptDecoder);
  }
  return sharedGltfLoader;
}

function isPaintSlot(matName: string): boolean {
  const n = matName.toLowerCase();
  if (n.includes('carbone') || n.includes('interior')) return false;
  return (
    n === 'paint' ||
    n === 'body' ||
    n === 'body_d' ||
    n === 'body_color' ||
    n === 'meshesbody151mtl' ||
    n === 'mesheszx1mtl' ||
    n === 'ext_paint_primary' ||
    n.includes('polar_white') ||
    n.includes('carpaint') ||
    n.includes('body_paint') ||
    n.includes('wedge_paint') ||
    n.includes('paint_satingraphite') ||
    n.includes('liquidgraphite') ||
    n.startsWith('paint ')
  );
}

function createUpgradedMaterial(
  srcMat: THREE.Material,
  primaryColor: THREE.Color,
  secondaryColor: THREE.Color,
  profile: ModelProfile,
  isRaceCar: boolean,
  graphicsQuality: GraphicsQuality,
  taillightMats: THREE.MeshBasicMaterial[],
): THREE.Material {
  const rawName = srcMat.name || '';
  const name = rawName.toLowerCase();
  const srcStd = srcMat as THREE.MeshStandardMaterial;
  const isLow = graphicsQuality === 'low';
  const isHigh = graphicsQuality === 'high';

  // 1. Primary metallic body paint (Physical clearcoat on medium/high; fast PBR on low)
  if (isPaintSlot(rawName)) {
    const keepMap = profile.preservePaintMap && !isRaceCar && srcStd.map ? srcStd.map : null;
    const baseColor = keepMap ? new THREE.Color(0xffffff) : primaryColor;
    const isSatin = name.includes('satingraphite');
    if (isLow) {
      return new THREE.MeshStandardMaterial({
        color: baseColor,
        map: keepMap,
        roughness: isSatin ? 0.28 : 0.22,
        metalness: isSatin ? 0.45 : 0.56,
        envMapIntensity: 1.05,
      });
    }
    return new THREE.MeshPhysicalMaterial({
      color: baseColor,
      map: keepMap,
      roughness: isSatin ? 0.22 : 0.16,
      metalness: isSatin ? 0.52 : 0.6,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.4,
    });
  }

  // Secondary F1 stripes vs BMW M4 livery accent (keep BMW trunk sleek carbon/metallic accent)
  if (name === 'mesheslivery1mtl') {
    if (!isHigh) {
      return new THREE.MeshStandardMaterial({
        color: 0x1a1f2b,
        roughness: 0.28,
        metalness: 0.48,
        envMapIntensity: 1.0,
      });
    }
    return new THREE.MeshPhysicalMaterial({
      color: 0x1a1f2b,
      roughness: 0.24,
      metalness: 0.48,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.2,
    });
  }

  if (name === 'ext_paint_secondary' || name === 'ext_paint_accent') {
    const keepMap = profile.preservePaintMap && !isRaceCar && srcStd.map ? srcStd.map : null;
    if (!isHigh) {
      return new THREE.MeshStandardMaterial({
        color: keepMap ? new THREE.Color(0xffffff) : secondaryColor,
        map: keepMap,
        roughness: 0.26,
        metalness: 0.55,
        envMapIntensity: 1.05,
      });
    }
    return new THREE.MeshPhysicalMaterial({
      color: keepMap ? new THREE.Color(0xffffff) : secondaryColor,
      map: keepMap,
      roughness: 0.24,
      metalness: 0.55,
      clearcoat: 0.85,
      envMapIntensity: 1.25,
    });
  }

  // 2. Matte rubber tires
  if (
    name === 'tyre' ||
    name === 'tires' ||
    name === 'pneu' ||
    name === 'ext_tyre' ||
    name === 'meshesm8rim0011mtl' ||
    name.includes('tyre') ||
    name.includes('tire') ||
    name.includes('rubber')
  ) {
    return new THREE.MeshStandardMaterial({
      color: 0x11141a,
      map: srcStd.map ?? null,
      roughness: 0.92,
      metalness: 0.04,
      envMapIntensity: 0.22,
    });
  }

  // 3. Tinted cabin windows & windshield glass (no costly transmission pass on any tier)
  if (
    name === 'glass' ||
    name === 'vitre' ||
    name === 'vitre_noir' ||
    name === 'glass_darktint' ||
    name === 'glass_gray' ||
    name === 'mesheswindows1mtl' ||
    name.includes('windowstint') ||
    name.includes('windshield') ||
    name.includes('glass_tint') ||
    name.includes('streamliner_glass')
  ) {
    if (!isHigh) {
      return new THREE.MeshStandardMaterial({
        color: 0x09101c,
        roughness: 0.14,
        metalness: 0.24,
        transparent: true,
        opacity: 0.78,
        envMapIntensity: 1.05,
      });
    }
    return new THREE.MeshPhysicalMaterial({
      color: 0x060b14,
      roughness: 0.07,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.78,
      envMapIntensity: 1.38,
    });
  }

  // 4. Taillights / Brakelight LEDs (linear-sRGB deep crimson to avoid ACES whiteout)
  if (
    name === 'taillight' ||
    name === 'brakelight' ||
    name === 'light_red' ||
    name === 'taillight_glass' ||
    name === 'meshesredlight1mtl' ||
    name === 'feux_rouge' ||
    name === 'feux_rouge_reflect' ||
    name === 'feux_stop' ||
    name === 'feux_texture' ||
    name.includes('color_a07') ||
    name.includes('color_a08')
  ) {
    const tailMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.95, 0.014, 0.008),
    });
    taillightMats.push(tailMat);
    return tailMat;
  }

  // 5. Crisp Front Headlights / DRL strips
  if (
    name === 'headlight' ||
    name === 'light_white' ||
    name === 'projector_glass' ||
    name === 'meshesled111mtl' ||
    name === 'phare' ||
    name === 'phare_op' ||
    name === 'feux_blanc_reflect'
  ) {
    return new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 1.5, 1.68),
    });
  }

  // 6. Clear headlamp / taillamp outer lens covers (Meshesheadlight51Mtl covers both front & rear lamps on BMW M4)
  if (
    name === 'meshesheadlight51mtl' ||
    name.includes('lights_glass') ||
    name.includes('phare_glass') ||
    name.includes('feux_glass') ||
    name.includes('lens')
  ) {
    if (!isHigh) {
      return new THREE.MeshStandardMaterial({
        color: name === 'meshesheadlight51mtl' ? 0x1e293b : 0xdbeafe,
        roughness: 0.14,
        metalness: 0.2,
        transparent: true,
        opacity: name === 'meshesheadlight51mtl' ? 0.24 : 0.36,
        envMapIntensity: 1.0,
      });
    }
    return new THREE.MeshPhysicalMaterial({
      color: name === 'meshesheadlight51mtl' ? 0x1e293b : 0xdbeafe,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 0.95,
      transparent: true,
      opacity: name === 'meshesheadlight51mtl' ? 0.24 : 0.36,
      envMapIntensity: 1.25,
    });
  }

  // 7. Alloy wheel rims, brake discs & bright metallic trim
  if (
    name === 'wheel_rim' ||
    name === 'brake_disc' ||
    name === 'disc' ||
    name === 'disk' ||
    name === 'rim1' ||
    name === 'rim2' ||
    name === 'jante' ||
    name === 'jante_ecrou' ||
    name === 'ext_rim' ||
    name === 'meshesm8rim1mtl' ||
    name === 'wheel_disc' ||
    name === 'endurance_discdark' ||
    name === 'metal_brushed' ||
    name === 'metal_gray' ||
    name === 'streamliner_brightring' ||
    name.includes('color_m01') ||
    name.includes('color_m02') ||
    name.includes('color_m03') ||
    name.includes('color_m04') ||
    name.includes('edge_color198198198') ||
    (name.includes('chrome') && !name.includes('black'))
  ) {
    const darkDisc = name.includes('discdark') || name.includes('wheel_disc') || name === 'streamliner_brightring';
    return new THREE.MeshStandardMaterial({
      color: name === 'streamliner_brightring' ? 0x64748b : darkDisc ? 0x2f3747 : 0xd0d7e3,
      roughness: name === 'streamliner_brightring' ? 0.32 : 0.2,
      metalness: 0.9,
      envMapIntensity: name === 'streamliner_brightring' ? 0.9 : 1.25,
    });
  }

  // 8. Brake calipers & performance accents
  if (name === 'caliper' || name === 'brake' || name === 'frein' || name === 'caliper1mtl' || name.includes('caliper')) {
    return new THREE.MeshStandardMaterial({
      color: secondaryColor,
      roughness: 0.26,
      metalness: 0.65,
      envMapIntensity: 1.0,
    });
  }

  // 9. Woven Carbon Fiber / Matte Trim / Undercarriage / Grilles
  if (
    name === 'trim' ||
    name === 'plastic' ||
    name === 'carbon_dark' ||
    name === 'carbon_fiber' ||
    name === 'body_carbone' ||
    name === 'ext_carbon' ||
    name === 'trim_black' ||
    name === 'meshespiggrill1mtl' ||
    name === 'meshesblack161mtl' ||
    name === 'meshespillars1mtl' ||
    name === 'plastique_noir' ||
    name.includes('grille') ||
    name.includes('chromeblack') ||
    name.includes('interior') ||
    name.includes('undercarriage') ||
    name.includes('intakeblack') ||
    name.includes('endurance_void') ||
    name.includes('color_m08')
  ) {
    return new THREE.MeshStandardMaterial({
      color: 0x131720,
      map: srcStd.map ?? null,
      roughness: name.includes('carbon') ? 0.34 : 0.62,
      metalness: name.includes('carbon') ? 0.35 : 0.25,
      envMapIntensity: 0.72,
    });
  }

  // Fallback preserving original textured/colored PBR appearance cleanly
  if (srcStd.map) {
    return new THREE.MeshStandardMaterial({
      color: srcStd.color ? srcStd.color.clone() : new THREE.Color(0xffffff),
      map: srcStd.map,
      normalMap: isLow ? null : (srcStd.normalMap ?? null),
      roughness: Math.min(0.75, Math.max(0.22, srcStd.roughness ?? 0.45)),
      metalness: srcStd.metalness ?? 0.35,
      envMapIntensity: isLow ? 0.72 : 0.9,
    });
  }

  const baseColor = srcStd.color?.clone() ?? new THREE.Color(0x94a3b8);
  return new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: 0.46,
    metalness: 0.38,
    envMapIntensity: 0.85,
  });
}

function createSubGeometryFromTris(
  srcGeo: THREE.BufferGeometry,
  triIndices: number[],
  worldMat: THREE.Matrix4,
): THREE.BufferGeometry {
  const posAttr = srcGeo.getAttribute('position');
  const normAttr = srcGeo.getAttribute('normal');
  const uvAttr = srcGeo.getAttribute('uv');
  const index = srcGeo.getIndex();

  const normalMat = new THREE.Matrix3().getNormalMatrix(worldMat);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  const outPos = new Float32Array(triIndices.length * 9);
  const outNorm = normAttr ? new Float32Array(triIndices.length * 9) : null;
  const outUv = uvAttr ? new Float32Array(triIndices.length * 6) : null;

  for (let i = 0; i < triIndices.length; i++) {
    const tri = triIndices[i];
    for (let k = 0; k < 3; k++) {
      const vIdx = index ? index.getX(tri * 3 + k) : tri * 3 + k;
      const dst = i * 3 + k;
      v.fromBufferAttribute(posAttr, vIdx).applyMatrix4(worldMat);
      outPos[dst * 3] = v.x;
      outPos[dst * 3 + 1] = v.y;
      outPos[dst * 3 + 2] = v.z;
      if (outNorm && normAttr) {
        n.fromBufferAttribute(normAttr, vIdx).applyMatrix3(normalMat).normalize();
        outNorm[dst * 3] = n.x;
        outNorm[dst * 3 + 1] = n.y;
        outNorm[dst * 3 + 2] = n.z;
      }
      if (outUv && uvAttr) {
        outUv[dst * 2] = uvAttr.getX(vIdx);
        outUv[dst * 2 + 1] = uvAttr.getY(vIdx);
      }
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  if (outNorm) out.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  else out.computeVertexNormals();
  if (outUv) out.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  return out;
}

function isStaticChassisWheelPart(name: string, mats: THREE.Material[]): boolean {
  const n = name.toLowerCase();
  if (/(steering|caliper|brakepad|frein|axle|suspension|_brake$|^brake(_?\d+)?$)/i.test(n)) {
    return true;
  }
  return mats.some((m) => {
    const mn = (m?.name || '').toLowerCase();
    return mn === 'frein' || mn === 'caliper' || mn === 'caliper1mtl' || mn.includes('caliper') || mn === 'brake';
  });
}

function isWheelMaterial(mat: THREE.Material | undefined): boolean {
  const mn = (mat?.name || '').toLowerCase();
  if (!mn || mn.includes('caliper') || mn.includes('brake') || mn === 'frein' || mn.includes('steering')) {
    return false;
  }
  return (
    mn === 'pneu' ||
    mn === 'tyre' ||
    mn === 'tyres' ||
    mn === 'tires' ||
    mn === 'ext_tyre' ||
    mn === 'ext_rim' ||
    mn === 'wheel_rim' ||
    mn === 'jante' ||
    mn === 'jante_ecrou' ||
    mn === 'jante_logo' ||
    mn === 'disk' ||
    mn === 'tireside' ||
    mn === 'tiretread' ||
    mn === 'rim1' ||
    mn === 'rim2' ||
    mn === 'meshesm8rim1mtl' ||
    mn === 'meshesm8rim0011mtl' ||
    mn.includes('tyre') ||
    mn.includes('tire') ||
    mn.includes('rim')
  );
}

/**
 * Splits a combined 4-wheel mesh into independent quadrant pivot groups so every
 * car wheel rotates smoothly on its axle inside the race loop.
 */
function setupWheelRotation(wrapper: THREE.Group): void {
  // Neutralize any pre-existing GLB node names equal to "wheel" so only our axle-aligned pivots match
  wrapper.traverse((obj) => {
    if (obj.name.toLowerCase() === 'wheel') {
      obj.name = 'orig_wheel_part';
    }
  });

  wrapper.updateMatrixWorld(true);

  const namedWheelNodes: THREE.Object3D[] = [];
  const cornerGroups = new Map<string, THREE.Mesh[]>();

  wrapper.traverse((obj) => {
    const n = obj.name || '';
    // Ferrari / Porsche / F1 / Concept named wheel root groups (handles sanitized wheel001_2 too)
    if (
      /^(wheel_fl|wheel_fr|wheel_rl|wheel_rr|wheel\.?\d+_\d+|WHEEL_LF|WHEEL_RF|WHEEL_LR|WHEEL_RR|WheelFrontL|WheelFrontR|WheelRearL|WheelRearR)$/i.test(
        n,
      )
    ) {
      namedWheelNodes.push(obj);
      return;
    }

    // Collect-cars corner prefixes (*_Wheel_FL_*, etc.) excluding static axles and brake calipers
    const collectMatch = n.match(/_Wheel_(FL|FR|RL|RR)_/i);
    if (collectMatch && (obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (isStaticChassisWheelPart(n, mats)) return;
      const key = collectMatch[1].toUpperCase();
      const arr = cornerGroups.get(key) ?? [];
      arr.push(mesh);
      cornerGroups.set(key, arr);
    }
  });

  const pivotRotatingMeshes = (meshes: THREE.Mesh[]) => {
    if (meshes.length === 0) return;
    const mergedBox = new THREE.Box3();
    meshes.forEach((m) => mergedBox.expandByObject(m));
    if (mergedBox.isEmpty()) return;

    const centerWorld = new THREE.Vector3();
    mergedBox.getCenter(centerWorld);
    const pivot = new THREE.Group();
    pivot.name = 'wheel';
    pivot.position.copy(wrapper.worldToLocal(centerWorld));
    wrapper.add(pivot);
    meshes.forEach((m) => pivot.attach(m));
  };

  if (namedWheelNodes.length > 0) {
    namedWheelNodes.forEach((root) => {
      root.updateMatrixWorld(true);
      const rotatingMeshes: THREE.Mesh[] = [];
      root.traverse((desc) => {
        if (!(desc as THREE.Mesh).isMesh) return;
        const m = desc as THREE.Mesh;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        if (isStaticChassisWheelPart(m.name || '', mats)) return;
        rotatingMeshes.push(m);
      });
      pivotRotatingMeshes(rotatingMeshes);
    });
    return;
  }

  if (cornerGroups.size > 0) {
    cornerGroups.forEach(pivotRotatingMeshes);
    return;
  }

  // Fallback for merged or un-prefixed wheel meshes (BMW M4, Mustang, GLS 580)
  const quadrantBuckets: Record<string, Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }>> = {
    FL: [],
    FR: [],
    RL: [],
    RR: [],
  };
  const isolatedCornerGroups = new Map<string, THREE.Mesh[]>();
  const meshesToRemove: THREE.Mesh[] = [];

  wrapper.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (isStaticChassisWheelPart(mesh.name || '', mats)) return;

    const hasWheelMat = mats.some((mat) => isWheelMaterial(mat));
    if (!hasWheelMat) return;

    const box = new THREE.Box3().setFromObject(mesh);
    const size = new THREE.Vector3();
    box.getSize(size);

    // Already an isolated single tire/rim mesh -> defer pivot grouping until traversal finishes
    if (!Array.isArray(mesh.material) && size.x < 0.7 && size.z < 1.1) {
      const c = new THREE.Vector3();
      box.getCenter(c);
      const cLocal = wrapper.worldToLocal(c);
      const cornerKey = `${cLocal.z >= 0 ? 'F' : 'R'}${cLocal.x >= 0 ? 'L' : 'R'}`;
      const list = isolatedCornerGroups.get(cornerKey) ?? [];
      list.push(mesh);
      isolatedCornerGroups.set(cornerKey, list);
      return;
    }

    if (!mesh.geometry) return;
    const posAttr = mesh.geometry.getAttribute('position');
    if (!posAttr) return;
    const index = mesh.geometry.getIndex();
    const worldMat = mesh.matrixWorld;
    const p0 = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();

    const pushTri = (t: number, qLists: Record<string, number[]>) => {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      p0.fromBufferAttribute(posAttr, i0).applyMatrix4(worldMat);
      p1.fromBufferAttribute(posAttr, i1).applyMatrix4(worldMat);
      p2.fromBufferAttribute(posAttr, i2).applyMatrix4(worldMat);
      const cx = (p0.x + p1.x + p2.x) / 3;
      const cz = (p0.z + p1.z + p2.z) / 3;
      const key = `${cz >= 0 ? 'F' : 'R'}${cx >= 0 ? 'L' : 'R'}`;
      qLists[key].push(t);
    };

    if (!Array.isArray(mesh.material)) {
      const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
      if (triCount <= 0) return;
      const qLists: Record<string, number[]> = { FL: [], FR: [], RL: [], RR: [] };
      for (let t = 0; t < triCount; t++) {
        pushTri(t, qLists);
      }
      Object.entries(qLists).forEach(([key, tris]) => {
        if (tris.length === 0) return;
        const subGeo = createSubGeometryFromTris(mesh.geometry, tris, worldMat);
        quadrantBuckets[key].push({ geo: subGeo, mat: mesh.material as THREE.Material });
      });
      meshesToRemove.push(mesh);
    } else if (mesh.geometry.groups && mesh.geometry.groups.length > 0) {
      // Multi-material merged mesh (e.g. FBX car where tires share one geometry with body)
      const bodyTrisByMat = new Map<number, number[]>();
      const wheelTrisByMat = new Map<number, Record<string, number[]>>();

      mesh.geometry.groups.forEach((grp) => {
        const matIdx = grp.materialIndex ?? 0;
        const mat = mats[matIdx];
        const startTri = Math.floor(grp.start / 3);
        const countTri = Math.floor(grp.count / 3);
        if (isWheelMaterial(mat)) {
          let qLists = wheelTrisByMat.get(matIdx);
          if (!qLists) {
            qLists = { FL: [], FR: [], RL: [], RR: [] };
            wheelTrisByMat.set(matIdx, qLists);
          }
          for (let t = startTri; t < startTri + countTri; t++) {
            pushTri(t, qLists);
          }
        } else {
          let list = bodyTrisByMat.get(matIdx);
          if (!list) {
            list = [];
            bodyTrisByMat.set(matIdx, list);
          }
          for (let t = startTri; t < startTri + countTri; t++) {
            list.push(t);
          }
        }
      });

      // Precompute static tire bounding zones ONCE before scanning inner spoke/disc groups
      const tireBoxes: Record<string, THREE.Box3> = {};
      wheelTrisByMat.forEach((qLists) => {
        (['FL', 'FR', 'RL', 'RR'] as const).forEach((key) => {
          const tris = qLists[key];
          if (!tris.length) return;
          if (!tireBoxes[key]) tireBoxes[key] = new THREE.Box3();
          tris.forEach((t) => {
            for (let k = 0; k < 3; k++) {
              const vi = index ? index.getX(t * 3 + k) : t * 3 + k;
              p0.fromBufferAttribute(posAttr, vi).applyMatrix4(worldMat);
              tireBoxes[key].expandByPoint(p0);
            }
          });
        });
      });

      const tireZones: Record<string, { cx: number; cy: number; cz: number; halfX: number; maxR: number }> = {};
      const tmpC = new THREE.Vector3();
      const tmpS = new THREE.Vector3();
      Object.entries(tireBoxes).forEach(([key, tb]) => {
        tb.getCenter(tmpC);
        tb.getSize(tmpS);
        tireZones[key] = {
          cx: tmpC.x,
          cy: tmpC.y,
          cz: tmpC.z,
          halfX: tmpS.x * 0.62,
          maxR: Math.max(tmpS.y, tmpS.z) * 0.44,
        };
      });

      wheelTrisByMat.forEach((qLists, matIdx) => {
        const mat = mats[matIdx];
        Object.entries(qLists).forEach(([key, tris]) => {
          if (!tris.length) return;
          const subGeo = createSubGeometryFromTris(mesh.geometry, tris, worldMat);
          quadrantBuckets[key].push({ geo: subGeo, mat });
        });
      });

      // Keep paint/glass/interior geometry intact on original mesh by filtering only non-wheel groups!
      const newGroups: Array<{ start: number; count: number; materialIndex: number }> = [];
      const parent = mesh.parent ?? wrapper;

      mesh.geometry.groups.forEach((grp) => {
        const matIdx = grp.materialIndex ?? 0;
        const mat = mats[matIdx];
        if (isWheelMaterial(mat)) {
          return; // Extracted into rotating wheel pivots above
        }
        const mName = (mat?.name || '').toLowerCase();
        const maybeInnerWheelPart =
          !isPaintSlot(mat?.name || '') &&
          !mName.includes('glass') &&
          !mName.includes('vitre') &&
          !mName.includes('light') &&
          !mName.includes('interior');

        if (!maybeInnerWheelPart) {
          newGroups.push({ start: grp.start, count: grp.count, materialIndex: matIdx });
          return;
        }

        const startTri = Math.floor(grp.start / 3);
        const countTri = Math.floor(grp.count / 3);
        const remainingBodyTris: number[] = [];
        const capturedWheelTris: Record<string, number[]> = { FL: [], FR: [], RL: [], RR: [] };

        for (let t = startTri; t < startTri + countTri; t++) {
          const i0 = index ? index.getX(t * 3) : t * 3;
          const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
          p0.fromBufferAttribute(posAttr, i0).applyMatrix4(worldMat);
          p1.fromBufferAttribute(posAttr, i1).applyMatrix4(worldMat);
          p2.fromBufferAttribute(posAttr, i2).applyMatrix4(worldMat);
          const cx = (p0.x + p1.x + p2.x) / 3;
          const cy = (p0.y + p1.y + p2.y) / 3;
          const cz = (p0.z + p1.z + p2.z) / 3;
          const key = `${cz >= 0 ? 'F' : 'R'}${cx >= 0 ? 'L' : 'R'}`;
          const tz = tireZones[key];
          if (tz) {
            const radiusYZ = Math.hypot(cy - tz.cy, cz - tz.cz);
            if (Math.abs(cx - tz.cx) <= tz.halfX && radiusYZ <= tz.maxR) {
              capturedWheelTris[key].push(t);
              continue;
            }
          }
          remainingBodyTris.push(t);
        }

        let extractedAny = false;
        Object.entries(capturedWheelTris).forEach(([key, cTris]) => {
          if (!cTris.length) return;
          extractedAny = true;
          const subGeo = createSubGeometryFromTris(mesh.geometry, cTris, worldMat);
          quadrantBuckets[key].push({ geo: subGeo, mat });
        });

        if (!extractedAny) {
          newGroups.push({ start: grp.start, count: grp.count, materialIndex: matIdx });
        } else if (remainingBodyTris.length > 0) {
          const bGeo = createSubGeometryFromTris(mesh.geometry, remainingBodyTris, worldMat);
          const bMesh = new THREE.Mesh(bGeo, mat);
          bMesh.castShadow = true;
          bMesh.receiveShadow = true;
          bMesh.userData.sharedCachedGeometry = true;
          parent.add(bMesh);
        }
      });

      mesh.geometry.clearGroups();
      newGroups.forEach((g) => mesh.geometry.addGroup(g.start, g.count, g.materialIndex));
      if (newGroups.length === 0) {
        meshesToRemove.push(mesh);
      }
    }
  });

  meshesToRemove.forEach((m) => m.parent?.remove(m));

  isolatedCornerGroups.forEach((meshes) => {
    pivotRotatingMeshes(meshes);
  });

  Object.values(quadrantBuckets).forEach((entries) => {
    if (entries.length === 0) return;
    const cornerBox = new THREE.Box3();
    entries.forEach((e) => {
      e.geo.computeBoundingBox();
      if (e.geo.boundingBox) cornerBox.union(e.geo.boundingBox);
    });
    const center = new THREE.Vector3();
    cornerBox.getCenter(center);

    const pivot = new THREE.Group();
    pivot.name = 'wheel';
    pivot.position.copy(center);
    wrapper.add(pivot);

    entries.forEach((e) => {
      e.geo.translate(-center.x, -center.y, -center.z);
      const part = new THREE.Mesh(e.geo, e.mat);
      part.castShadow = true;
      part.receiveShadow = true;
      part.userData.sharedCachedGeometry = true;
      pivot.add(part);
    });
  });
}

function normalizeAndCacheTemplate(
  raw: THREE.Group,
  modelUrl: string,
  targetLength: number,
): THREE.Group {
  const profile = MODEL_PROFILES[modelUrl] ?? {};
  if (profile.yawOffset) {
    raw.rotation.y += profile.yawOffset;
  }

  raw.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(raw);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxHoriz = Math.max(size.z, size.x, 0.001);
  const scale = targetLength / maxHoriz;

  const wrapper = new THREE.Group();
  raw.scale.multiplyScalar(scale);
  raw.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  wrapper.add(raw);

  setupWheelRotation(wrapper);

  wrapper.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.sharedCachedGeometry = true;
    }
  });

  // Record final rear bumper Z for optional nitro exhaust flames
  wrapper.updateMatrixWorld(true);
  const finalBox = new THREE.Box3().setFromObject(wrapper);
  wrapper.userData.rearBumperZ = finalBox.min.z;

  return wrapper;
}

function fetchTemplate(
  canonicalUrl: string,
  targetLength: number,
  graphicsQuality?: GraphicsQuality,
): Promise<THREE.Group> {
  const resolvedUrl = resolveTierModelUrl(canonicalUrl, graphicsQuality);
  const key = `${resolvedUrl}:${targetLength}`;
  const existing = cachedRawTemplates.get(key);
  if (existing) return existing;

  const promise = (async () => {
    const gltf = await getGltfLoader().loadAsync(resolvedUrl);
    return normalizeAndCacheTemplate(gltf.scene, canonicalUrl, targetLength);
  })().catch((err) => {
    cachedRawTemplates.delete(key);
    throw err;
  });

  cachedRawTemplates.set(key, promise);
  return promise;
}

/**
 * Warms the template cache for a model URL ahead of user selection.
 */
export function preloadExternalCarModel(
  modelUrl: string,
  graphicsQuality?: GraphicsQuality,
): void {
  const profile = MODEL_PROFILES[modelUrl];
  const targetLength = profile?.targetLength ?? 4.68;
  fetchTemplate(modelUrl, targetLength, graphicsQuality).catch(() => {
    // Ignore speculative preload failures
  });
}

/**
 * Loads a cached external car model (GLB), clones its hierarchy with shared
 * geometry and fresh per-car PBR materials tinted to the requested palette.
 */
export async function loadExternalCarModel(
  modelUrl: string,
  options: ExternalModelOptions = {},
): Promise<THREE.Group> {
  const profile = MODEL_PROFILES[modelUrl] ?? {};
  const targetLength = options.targetLength ?? profile.targetLength ?? 4.68;
  const graphicsQuality: GraphicsQuality = options.graphicsQuality ?? 'high';
  const template = await fetchTemplate(modelUrl, targetLength, graphicsQuality);
  const instance = template.clone(true);

  const primaryColor = new THREE.Color(options.primaryColor || '#FF4D3D');
  const secondaryColor = new THREE.Color(options.secondaryColor || '#F5B942');
  const taillightMats: THREE.MeshBasicMaterial[] = [];
  const enableShadows = graphicsQuality !== 'low';

  instance.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.userData.sharedCachedGeometry = true;
      mesh.castShadow = enableShadows;
      mesh.receiveShadow = enableShadows;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => {
          const upgraded = createUpgradedMaterial(
            m,
            primaryColor,
            secondaryColor,
            profile,
            Boolean(options.isRaceCar),
            graphicsQuality,
            taillightMats,
          );
          upgraded.name = m.name || upgraded.name;
          return upgraded;
        });
      } else if (mesh.material) {
        const prevName = mesh.material.name;
        const upgraded = createUpgradedMaterial(
          mesh.material,
          primaryColor,
          secondaryColor,
          profile,
          Boolean(options.isRaceCar),
          graphicsQuality,
          taillightMats,
        );
        upgraded.name = prevName || upgraded.name;
        mesh.material = upgraded;
      }
    }
  });

  if (options.withNitroFlames) {
    const rearZ = (template.userData.rearBumperZ as number | undefined) ?? -2.28;
    const nitroFlames: THREE.Mesh[] = [];
    const flameGeo = new THREE.ConeGeometry(0.085, 0.72, 10);
    flameGeo.rotateX(-Math.PI / 2);
    const flameMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.38, 0.92, 1.45),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    [-0.24, 0.24].forEach((xPos) => {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(xPos, 0.28, rearZ - 0.14);
      flame.visible = false;
      instance.add(flame);
      nitroFlames.push(flame);
    });
    instance.userData.nitroFlames = nitroFlames;
  }

  instance.userData.taillightMats = taillightMats;
  return instance;
}
