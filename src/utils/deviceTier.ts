import type { GraphicsQuality } from '../types/game';

export interface DeviceGraphicsProfile {
  quality: GraphicsQuality;
  reason: string;
}

let cachedProfile: DeviceGraphicsProfile | null = null;

function probeGpuRenderer(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const gl =
      (canvas.getContext('webgl2', { powerPreference: 'high-performance' }) as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl', { powerPreference: 'high-performance' }) as WebGLRenderingContext | null);
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    const lose = gl.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    return renderer;
  } catch {
    return '';
  }
}

/**
 * Probes CPU core count, device RAM, pointer type, and WebGL GPU renderer once
 * per session to pick a smooth default GraphicsQuality preset automatically.
 */
export function detectRecommendedGraphicsQuality(): DeviceGraphicsProfile {
  if (cachedProfile) return cachedProfile;

  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    cachedProfile = { quality: 'high', reason: 'Desktop default' };
    return cachedProfile;
  }

  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 0;
  const isTouchDevice =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const gpu = probeGpuRenderer().toLowerCase();

  // Software renderers and older mobile/legacy integrated GPUs -> Low for smooth 60 FPS
  const isLowGpu =
    /swiftshader|llvmpipe|softpipe|software|microsoft basic render|mali-4|mali-t|adreno\s*\(tm\)\s*[2345]|powervr|intel\(r\)\s*hd\s*graphics\s*[2345]|uhd\s*graphics\s*600|celeron|pentium/.test(
      gpu,
    );
  if (isLowGpu || (mem > 0 && mem <= 2) || (cores <= 4 && mem > 0 && mem <= 4) || (isTouchDevice && cores <= 4)) {
    cachedProfile = {
      quality: 'low',
      reason: 'Low/Mobile GPU detected — disables mirror & heavy shadow passes for smooth FPS',
    };
    return cachedProfile;
  }

  // Dedicated / Apple Silicon GPUs on desktop -> High ("ultra visuals + mirror podium")
  const isStrongGpu =
    /nvidia|geforce|rtx|gtx|radeon\s*rx|radeon\s*pro|amd\s*radeon\s*\(tm\)\s*rx|arc\s*a|apple\s*m[1-9]|apple\s*gpu/.test(
      gpu,
    );
  if (!isTouchDevice && (isStrongGpu || (cores >= 8 && (mem === 0 || mem >= 8)))) {
    cachedProfile = {
      quality: 'high',
      reason: 'Dedicated / High-Spec GPU — full Mirror, Bloom & 2K Shadows',
    };
    return cachedProfile;
  }

  // Touch phones/tablets with good chips or mid-range integrated laptops -> Medium
  cachedProfile = {
    quality: isTouchDevice && cores <= 6 ? 'low' : 'medium',
    reason:
      isTouchDevice && cores <= 6
        ? 'Mobile device — disables mirror & heavy shadows for smooth FPS'
        : 'Mid-range GPU — balanced PBR shaders & shadows',
  };
  return cachedProfile;
}
