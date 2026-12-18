import * as THREE from 'three';
import type { Vehicle } from '../../types/game';
import { buildCarMesh } from './CarMesh';
import { createAutomotiveEnvTexture } from './studioAssets';

const thumbnailCache = new Map<string, string>();

function buildSvgFallback(vehicle: Vehicle): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 90">
    <rect x="20" y="42" width="140" height="24" rx="8" fill="${vehicle.primaryColor}" />
    <path d="M48 42 L68 22 L118 22 L138 42 Z" fill="#0f172a" />
    <rect x="26" y="48" width="128" height="4" rx="2" fill="${vehicle.secondaryColor}" />
    <circle cx="52" cy="68" r="12" fill="#090d16" stroke="#94a3b8" stroke-width="3" />
    <circle cx="128" cy="68" r="12" fill="#090d16" stroke="#94a3b8" stroke-width="3" />
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Generates and caches transparent 3D-rendered PNG thumbnails of all vehicles
 * using a single short-lived offscreen WebGLRenderer so every card displays
 * the exact 3D car model in its signature colors.
 */
export function getCarThumbnailsMap(vehicles: Vehicle[]): Record<string, string> {
  const missing = vehicles.filter((v) => !thumbnailCache.has(v.id));

  if (missing.length > 0 && typeof document !== 'undefined') {
    let renderer: THREE.WebGLRenderer | null = null;
    let envTex: THREE.Texture | null = null;

    try {
      const width = 280;
      const height = 160;
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(1);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);

      const scene = new THREE.Scene();
      envTex = createAutomotiveEnvTexture(renderer, '#38bdf8');
      scene.environment = envTex;

      const camera = new THREE.PerspectiveCamera(31, width / height, 0.1, 40);
      camera.position.set(4.35, 1.65, 4.75);
      camera.lookAt(0, 0.56, 0);

      const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x0f172a, 1.15);
      scene.add(hemi);

      const key = new THREE.DirectionalLight(0xffffff, 1.9);
      key.position.set(4.5, 6.5, 5.5);
      scene.add(key);

      const fill = new THREE.DirectionalLight(0x93c5fd, 1.1);
      fill.position.set(-5, 3, 4);
      scene.add(fill);

      const rim = new THREE.DirectionalLight(0xf8fafc, 0.9);
      rim.position.set(-4, 4, -5);
      scene.add(rim);

      missing.forEach((vehicle) => {
        const car = buildCarMesh(vehicle, {
          withNitroFlames: false,
          withNightGroundFX: false,
        });
        car.rotation.y = 0.28;
        scene.add(car);

        renderer!.render(scene, camera);
        const dataUrl = renderer!.domElement.toDataURL('image/png');
        thumbnailCache.set(vehicle.id, dataUrl);

        scene.remove(car);
        car.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.geometry?.dispose();
            if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
            else m.material?.dispose();
          }
        });
      });
    } catch {
      missing.forEach((v) => {
        if (!thumbnailCache.has(v.id)) {
          thumbnailCache.set(v.id, buildSvgFallback(v));
        }
      });
    } finally {
      if (envTex) envTex.dispose();
      if (renderer) renderer.dispose();
    }
  }

  const out: Record<string, string> = {};
  vehicles.forEach((v) => {
    out[v.id] = thumbnailCache.get(v.id) || buildSvgFallback(v);
  });
  return out;
}
