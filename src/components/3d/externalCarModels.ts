import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface ExternalModelOptions {
  primaryColor?: string;
  secondaryColor?: string;
  targetLength?: number;
}

const cachedRawTemplates = new Map<string, Promise<THREE.Group>>();

function createUpgradedMaterial(
  srcMat: THREE.Material,
  primaryColor: THREE.Color,
  secondaryColor: THREE.Color,
): THREE.Material {
  const name = (srcMat.name || '').toLowerCase();

  // Primary painted body shell
  if (name.includes('polar_white') || name.includes('carpaint') || name.includes('body_paint')) {
    return new THREE.MeshPhysicalMaterial({
      color: primaryColor,
      roughness: 0.18,
      metalness: 0.62,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.38,
    });
  }

  // Matte rubber tires
  if (name.includes('tyre') || name.includes('tire') || name.includes('rubber')) {
    return new THREE.MeshStandardMaterial({
      color: 0x111318,
      roughness: 0.93,
      metalness: 0.04,
      envMapIntensity: 0.22,
    });
  }

  // Tinted cabin windows
  if (name.includes('windowstint') || name.includes('windshield') || name.includes('glass_tint')) {
    return new THREE.MeshPhysicalMaterial({
      color: 0x060a12,
      roughness: 0.08,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.78,
      envMapIntensity: 1.35,
    });
  }

  // Clear headlamp / taillamp lens covers
  if (name.includes('lights_glass') || name.includes('lens')) {
    return new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.38,
      envMapIntensity: 1.2,
    });
  }

  // Red taillight / brake caliper accents
  if (name.includes('color_a07') || name.includes('color_a08')) {
    return new THREE.MeshStandardMaterial({
      color: name.includes('a07') ? 0xb91c1c : 0x7f1d1d,
      emissive: new THREE.Color(name.includes('a07') ? 0x450a0a : 0x260606),
      roughness: 0.25,
      metalness: 0.25,
    });
  }

  // Metallic silver / chrome trim & alloy rims
  if (
    name.includes('color_m01') ||
    name.includes('color_m02') ||
    name.includes('color_m03') ||
    name.includes('color_m04') ||
    name.includes('edge_color198198198') ||
    name.includes('chrome') && !name.includes('black')
  ) {
    return new THREE.MeshStandardMaterial({
      color: name.includes('m04') ? 0x8b95a5 : 0xcbd5e1,
      roughness: 0.22,
      metalness: 0.88,
      envMapIntensity: 1.2,
    });
  }

  // Subtle gold caliper / emblem accent slot if present
  if (name.includes('caliper') || name.includes('accent')) {
    return new THREE.MeshStandardMaterial({
      color: secondaryColor,
      roughness: 0.28,
      metalness: 0.65,
    });
  }

  // Dark trim, grille, black window surround, interior, undercarriage & dark edge slots
  if (
    name.includes('grille') ||
    name.includes('chromeblack') ||
    name.includes('interior') ||
    name.includes('undercarriage') ||
    name.includes('color_m08') ||
    name.includes('wire') ||
    name.includes('edge_color000') ||
    name.includes('edge_color151515') ||
    name.includes('edge_color303030') ||
    name.includes('edge_color555')
  ) {
    return new THREE.MeshStandardMaterial({
      color: 0x12161f,
      roughness: 0.64,
      metalness: 0.28,
      envMapIntensity: 0.6,
    });
  }

  // Fallback preserving original material color with clean PBR shading
  const baseColor =
    (srcMat as THREE.MeshPhongMaterial).color?.clone() ?? new THREE.Color(0x94a3b8);
  return new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: 0.48,
    metalness: 0.4,
    envMapIntensity: 0.85,
  });
}

function normalizeAndCacheTemplate(raw: THREE.Group, targetLength: number): THREE.Group {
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

  wrapper.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.sharedCachedGeometry = true;
    }
  });

  return wrapper;
}

function fetchTemplate(modelUrl: string, targetLength: number): Promise<THREE.Group> {
  const key = `${modelUrl}:${targetLength}`;
  const existing = cachedRawTemplates.get(key);
  if (existing) return existing;

  const promise = (async () => {
    const lower = modelUrl.toLowerCase();
    if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(modelUrl);
      return normalizeAndCacheTemplate(gltf.scene, targetLength);
    }

    const loader = new FBXLoader();
    const fbx = await loader.loadAsync(modelUrl);
    return normalizeAndCacheTemplate(fbx, targetLength);
  })().catch((err) => {
    cachedRawTemplates.delete(key);
    throw err;
  });

  cachedRawTemplates.set(key, promise);
  return promise;
}

/**
 * Loads a cached external car model (FBX/GLB), clones its hierarchy with shared
 * geometry and fresh per-car PBR materials tinted to the requested palette.
 */
export async function loadExternalCarModel(
  modelUrl: string,
  options: ExternalModelOptions = {},
): Promise<THREE.Group> {
  const targetLength = options.targetLength ?? 4.65;
  const template = await fetchTemplate(modelUrl, targetLength);
  const instance = template.clone(true);

  const primaryColor = new THREE.Color(options.primaryColor || '#E2E8F0');
  const secondaryColor = new THREE.Color(options.secondaryColor || '#F5B942');

  instance.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.userData.sharedCachedGeometry = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) =>
          createUpgradedMaterial(m, primaryColor, secondaryColor),
        );
      } else if (mesh.material) {
        mesh.material = createUpgradedMaterial(mesh.material, primaryColor, secondaryColor);
      }
    }
  });

  return instance;
}
