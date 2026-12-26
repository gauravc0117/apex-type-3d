import * as THREE from 'three';

/**
 * Generates an automotive studio HDR-like environment texture via PMREMGenerator.
 * Linear softbox light strips overhead + warm/cool side panels give metallic and
 * clearcoat car materials authentic showroom reflection streaks instead of flat black.
 */
export function createAutomotiveEnvTexture(
  renderer: THREE.WebGLRenderer,
  accentHex: string = '#ff4d3d',
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b101b);

  // Overhead curved studio softbox strips for seamless liquid-metal car highlights
  const stripMatWhite = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.65, 1.75, 1.95) });
  [-3.1, 3.1].forEach((x) => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 18), stripMatWhite);
    strip.position.set(x, 8.0, 0);
    strip.rotation.x = Math.PI / 2;
    envScene.add(strip);
  });

  const centerBar = new THREE.Mesh(
    new THREE.PlaneGeometry(8.5, 1.1),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.42, 1.55) }),
  );
  centerBar.position.set(0, 8.4, 3.8);
  centerBar.rotation.x = Math.PI / 2;
  envScene.add(centerBar);

  // Cool cyan studio rim panel on one flank
  const coolPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 4.0),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 0.72, 1.3) }),
  );
  coolPanel.position.set(-10.5, 2.4, 0);
  coolPanel.rotation.y = Math.PI / 2;
  envScene.add(coolPanel);

  // Subtle warm accent panel matching the car/theme on opposite flank
  const accentColor = new THREE.Color(accentHex).multiplyScalar(1.05);
  const warmPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 3.6),
    new THREE.MeshBasicMaterial({ color: accentColor }),
  );
  warmPanel.position.set(10.5, 2.2, 0);
  warmPanel.rotation.y = -Math.PI / 2;
  envScene.add(warmPanel);

  // Continuous studio horizon bounce band
  const horizonRing = new THREE.Mesh(
    new THREE.CylinderGeometry(14.5, 14.5, 2.2, 32, 1, true),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.38, 0.45, 0.65),
      side: THREE.BackSide,
    }),
  );
  horizonRing.position.y = 1.0;
  envScene.add(horizonRing);

  const renderTarget = pmrem.fromScene(envScene, 0.024);
  pmrem.dispose();
  return renderTarget.texture;
}

/**
 * Generates a deep midnight highway environment texture for race cars:
 * dark night sky + crisp overhead highway light strips + neon horizon reflections.
 */
export function createTrackEnvTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x040712);

  // Subtle cool indigo night horizon glow
  const horizonBand = new THREE.Mesh(
    new THREE.CylinderGeometry(18, 18, 3.2, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.22, 0.34, 0.72),
      side: THREE.BackSide,
    }),
  );
  horizonBand.position.y = 1.2;
  envScene.add(horizonBand);

  // Subtle warm-magenta distant city accent on one edge
  const cityGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 2.4),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.65, 0.2, 0.45) }),
  );
  cityGlow.position.set(0, 1.4, 16);
  cityGlow.rotation.y = Math.PI;
  envScene.add(cityGlow);

  // Overhead highway light strips for sleek car roof/hood streaks at night
  const lightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.6, 4.4) });
  for (let i = -1; i <= 1; i += 2) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 26), lightMat);
    strip.position.set(i * 4.2, 10, 0);
    strip.rotation.x = Math.PI / 2;
    envScene.add(strip);
  }

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

/**
 * Architectural dark carbon-slate paddock floor overlay with brushed radial segments,
 * precision pit-lane calibration ticks, and subtle outer falloff.
 */
export function createShowroomFloorTexture(accentHex: string = '#ff4d3d'): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Dark satin carbon-slate base that blends softly from semi-translucent center to dark edge
  const bgGrad = ctx.createRadialGradient(cx, cy, 45, cx, cy, size * 0.5);
  bgGrad.addColorStop(0, 'rgba(14, 19, 32, 0.58)');
  bgGrad.addColorStop(0.45, 'rgba(9, 13, 24, 0.78)');
  bgGrad.addColorStop(0.8, 'rgba(5, 8, 16, 0.94)');
  bgGrad.addColorStop(1, 'rgba(3, 5, 12, 0.99)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  // Fine radial brushed metal / concrete sector spokes
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 145, Math.sin(a) * 145);
    ctx.lineTo(Math.cos(a) * 440, Math.sin(a) * 440);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(148, 163, 184, 0.08)' : 'rgba(148, 163, 184, 0.03)';
    ctx.lineWidth = i % 3 === 0 ? 1.5 : 1;
    ctx.stroke();
  }
  ctx.restore();

  // Subtle architectural tile grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
  ctx.lineWidth = 1;
  const step = 48;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Concentric calibration rings
  const radii = [155, 225, 295, 380, 445];
  radii.forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx === 1 ? `${accentHex}44` : idx === 2 ? 'rgba(56, 189, 248, 0.14)' : 'rgba(226, 232, 240, 0.07)';
    ctx.lineWidth = idx === 1 ? 2 : 1;
    ctx.stroke();
  });

  // Clean pit-bay L-bracket alignment markers around center car pad
  const bracketDist = 112;
  const bracketLen = 22;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
  ctx.lineWidth = 2.4;
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].forEach(([sx, sy]) => {
    const bx = cx + sx * bracketDist;
    const by = cy + sy * (bracketDist * 1.35);
    ctx.beginPath();
    ctx.moveTo(bx - sx * bracketLen, by);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx, by - sy * bracketLen);
    ctx.stroke();
  });

  // Clean degree calibration ticks around turntable groove
  ctx.save();
  ctx.translate(cx, cy);
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const isMajor = deg % 30 === 0;
    const r1 = 216;
    const r2 = isMajor ? 234 : 225;
    ctx.beginPath();
    ctx.moveTo(Math.cos(rad) * r1, Math.sin(rad) * r1);
    ctx.lineTo(Math.cos(rad) * r2, Math.sin(rad) * r2);
    ctx.strokeStyle = isMajor ? `${accentHex}88` : 'rgba(203, 213, 225, 0.18)';
    ctx.lineWidth = isMajor ? 2 : 1;
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Soft elliptical ambient-occlusion contact shadow placed underneath showroom cars
 * so tires and chassis look firmly planted on the paddock floor.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.85, 'rgba(0, 0, 0, 0.15)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft horizon city mist gradient texture to blend skyscrapers smoothly into night air.
 */
export function createHorizonMistTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, 'rgba(3, 5, 13, 0.95)');
  grad.addColorStop(0.32, 'rgba(18, 28, 58, 0.52)');
  grad.addColorStop(0.65, 'rgba(42, 24, 72, 0.18)');
  grad.addColorStop(1, 'rgba(3, 5, 13, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural deep midnight wet-asphalt road texture with subtle tire grooves.
 */
export function createAsphaltTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070910';
  ctx.fillRect(0, 0, w, h);

  // Subtle glossy center lane tire tracks
  const laneCenters = [0.14, 0.32, 0.5, 0.68, 0.86];
  laneCenters.forEach((lc) => {
    const x = lc * w;
    const grad = ctx.createLinearGradient(x - 24, 0, x + 24, 0);
    grad.addColorStop(0, 'rgba(6, 8, 14, 0)');
    grad.addColorStop(0.3, 'rgba(2, 3, 7, 0.55)');
    grad.addColorStop(0.5, 'rgba(18, 24, 38, 0.22)');
    grad.addColorStop(0.7, 'rgba(2, 3, 7, 0.55)');
    grad.addColorStop(1, 'rgba(6, 8, 14, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - 28, 0, 56, h);
  });

  // Fine asphalt speckle grain
  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const shade = Math.random() > 0.5 ? 200 : 10;
    const alpha = Math.random() * 0.04;
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade + 12}, ${alpha})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 24);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Procedural night-toned crimson & slate racing curb texture (avoids bloom blow-out).
 */
export function createCurbTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const segs = 4;
  const segH = canvas.height / segs;
  for (let i = 0; i < segs; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#b91c1c' : '#64748b';
    ctx.fillRect(0, i * segH, canvas.width, segH);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(0, i * segH, 10, segH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 44);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural night city skyscraper texture with crisp fine office windows.
 */
export function createSkyscraperTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const facadeGrad = ctx.createLinearGradient(0, 0, 0, h);
  facadeGrad.addColorStop(0, '#091020');
  facadeGrad.addColorStop(0.5, '#060a15');
  facadeGrad.addColorStop(1, '#03050c');
  ctx.fillStyle = facadeGrad;
  ctx.fillRect(0, 0, w, h);

  let seed = 9042;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Floor-by-floor office curtain wall bands
  const floors = 42;
  const floorH = h / floors;
  const cols = 18;
  const winW = w / cols;

  for (let r = 1; r < floors; r++) {
    const y = r * floorH;
    // Spandrel concrete/steel horizontal band
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(0, y, w, floorH * 0.34);

    // Subtle open-plan illuminated floor strips
    const floorActive = rand() < 0.45;
    for (let c = 0; c < cols; c++) {
      const x = c * winW;
      const lit = floorActive ? rand() < 0.42 : rand() < 0.14;
      if (lit) {
        const tone = rand();
        ctx.fillStyle =
          tone < 0.56
            ? 'rgba(255, 214, 150, 0.55)'
            : tone < 0.88
            ? 'rgba(147, 197, 253, 0.46)'
            : 'rgba(253, 186, 116, 0.42)';
      } else {
        ctx.fillStyle = 'rgba(18, 28, 48, 0.65)';
      }
      ctx.fillRect(x + 1.5, y + floorH * 0.38, winW - 3, floorH * 0.54);
    }
  }

  // Vertical structural mullions
  ctx.fillStyle = 'rgba(4, 7, 14, 0.8)';
  for (let c = 0; c < cols; c += 3) {
    ctx.fillRect(c * winW, 0, 2, h);
  }

  // Subtle architectural crown parapet
  ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
  ctx.fillRect(0, 0, w, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Soft directional headlight beam / ground light pool texture for night asphalt.
 */
export function createHeadlightBeamTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  // Twin expanding cone beams projecting downward in texture space (+Z in world)
  [0.34, 0.66].forEach((cx) => {
    const grad = ctx.createRadialGradient(w * cx, h * 0.95, 4, w * cx, h * 0.42, h * 0.56);
    grad.addColorStop(0, 'rgba(224, 242, 254, 0.72)');
    grad.addColorStop(0.35, 'rgba(147, 197, 253, 0.28)');
    grad.addColorStop(1, 'rgba(147, 197, 253, 0)');
    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.moveTo(w * cx - 10, h);
    ctx.lineTo(w * cx - 64, 0);
    ctx.lineTo(w * cx + 64, 0);
    ctx.lineTo(w * cx + 10, h);
    ctx.closePath();
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Crisp checkered racing line texture.
 */
export function createCheckeredTexture(cols = 18, rows = 3): THREE.CanvasTexture {
  const cell = 32;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d')!;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#cbd5e1' : '#090d16';
      ctx.fillRect(c * cell, r * cell, cell, cell);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Carbon fiber weave texture for splitters, skirts, diffusers, and wings.
 */
export function createCarbonTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#12151d';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 8) {
    for (let x = 0; x < size; x += 8) {
      ctx.fillStyle = ((x + y) / 8) % 2 === 0 ? '#1c212e' : '#0d1017';
      ctx.fillRect(x, y, 7, 7);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft radial glow sprite texture for floating dust motes, bokeh, and underglow pools.
 */
export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.25, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(0.6, 'rgba(255, 255, 255, 0.18)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural midnight sky dome for the Night Mode race circuit.
 */
export function createMidnightSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(750, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x010308) },
      midColor: { value: new THREE.Color(0x060b1c) },
      horizonColor: { value: new THREE.Color(0x111a38) },
      cityHazeColor: { value: new THREE.Color(0x281845) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 cityHazeColor;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.25, h));
        col = mix(col, topColor, smoothstep(0.18, 0.75, h));
        // Subtle cyber-indigo/violet night city horizon glow ahead (+Z)
        float aheadFocus = pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z)), vec3(0.0, 0.0, 1.0)), 0.0), 3.0);
        float horizonMask = exp(-abs(dir.y) * 11.0);
        col += cityHazeColor * aheadFocus * horizonMask * 0.7;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Generates a natural sunlit outdoor sky, horizon haze & dark asphalt ground reflection map
 * for Day Mode cars so clearcoat paint retains deep contrast instead of clipping bright pink.
 */
export function createDayEnvTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x74a9e6);

  // Sky zenith
  const zenith = new THREE.Mesh(
    new THREE.SphereGeometry(18, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.35, 0.62, 1.05),
      side: THREE.BackSide,
    }),
  );
  envScene.add(zenith);

  // Dark asphalt ground dome underneath for authentic automotive door/fender horizon reflection
  const groundDome = new THREE.Mesh(
    new THREE.SphereGeometry(18, 18, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.11, 0.13, 0.16),
      side: THREE.BackSide,
    }),
  );
  envScene.add(groundDome);

  // Warm crisp horizon bounce band
  const horizonBand = new THREE.Mesh(
    new THREE.CylinderGeometry(17.5, 17.5, 3.6, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.92, 0.96, 1.04),
      side: THREE.BackSide,
    }),
  );
  horizonBand.position.y = 1.0;
  envScene.add(horizonBand);

  // Crisp solar specular highlight patch
  const sunPatch = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 20),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.45, 2.1) }),
  );
  sunPatch.position.set(9, 10, 10);
  sunPatch.lookAt(0, 0, 0);
  envScene.add(sunPatch);

  // Soft overhead skylight reflection strips
  const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.05, 1.12, 1.2) });
  [-3.4, 3.4].forEach((x) => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 20), stripMat);
    strip.position.set(x, 10.5, 0);
    strip.rotation.x = Math.PI / 2;
    envScene.add(strip);
  });

  const rt = pmrem.fromScene(envScene, 0.036);
  pmrem.dispose();
  return rt.texture;
}

/**
 * Architectural sunlit titanium-stone motorsport paddock floor overlay for Day Mode.
 */
export function createDayShowroomFloorTexture(accentHex: string = '#ff4d3d'): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  const bgGrad = ctx.createRadialGradient(cx, cy, 45, cx, cy, size * 0.5);
  bgGrad.addColorStop(0, 'rgba(203, 213, 225, 0.52)');
  bgGrad.addColorStop(0.5, 'rgba(148, 163, 184, 0.72)');
  bgGrad.addColorStop(0.85, 'rgba(100, 116, 139, 0.88)');
  bgGrad.addColorStop(1, 'rgba(148, 163, 184, 0.96)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  // Radial brushed metal lines
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 145, Math.sin(a) * 145);
    ctx.lineTo(Math.cos(a) * 440, Math.sin(a) * 440);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(15, 23, 42, 0.12)' : 'rgba(15, 23, 42, 0.05)';
    ctx.lineWidth = i % 3 === 0 ? 1.5 : 1;
    ctx.stroke();
  }
  ctx.restore();

  // Architectural pavement tile grid
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = 1;
  const step = 48;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Calibration circles
  const radii = [155, 225, 295, 380, 445];
  radii.forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx === 1 ? `${accentHex}77` : idx === 2 ? 'rgba(2, 132, 199, 0.25)' : 'rgba(15, 23, 42, 0.12)';
    ctx.lineWidth = idx === 1 ? 2.4 : 1;
    ctx.stroke();
  });

  // Pit-bay L-bracket markers
  const bracketDist = 112;
  const bracketLen = 22;
  ctx.strokeStyle = 'rgba(2, 132, 199, 0.55)';
  ctx.lineWidth = 2.6;
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].forEach(([sx, sy]) => {
    const bx = cx + sx * bracketDist;
    const by = cy + sy * (bracketDist * 1.35);
    ctx.beginPath();
    ctx.moveTo(bx - sx * bracketLen, by);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx, by - sy * bracketLen);
    ctx.stroke();
  });

  ctx.save();
  ctx.translate(cx, cy);
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const isMajor = deg % 30 === 0;
    const r1 = 216;
    const r2 = isMajor ? 234 : 225;
    ctx.beginPath();
    ctx.moveTo(Math.cos(rad) * r1, Math.sin(rad) * r1);
    ctx.lineTo(Math.cos(rad) * r2, Math.sin(rad) * r2);
    ctx.strokeStyle = isMajor ? `${accentHex}cc` : 'rgba(15, 23, 42, 0.24)';
    ctx.lineWidth = isMajor ? 2.2 : 1;
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Sun-baked realistic tarmac texture for Day Mode racing.
 */
export function createDayAsphaltTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#242b38';
  ctx.fillRect(0, 0, w, h);

  const laneCenters = [0.14, 0.32, 0.5, 0.68, 0.86];
  laneCenters.forEach((lc) => {
    const x = lc * w;
    const grad = ctx.createLinearGradient(x - 24, 0, x + 24, 0);
    grad.addColorStop(0, 'rgba(30, 36, 48, 0)');
    grad.addColorStop(0.3, 'rgba(18, 22, 30, 0.45)');
    grad.addColorStop(0.5, 'rgba(42, 50, 65, 0.25)');
    grad.addColorStop(0.7, 'rgba(18, 22, 30, 0.45)');
    grad.addColorStop(1, 'rgba(30, 36, 48, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - 28, 0, 56, h);
  });

  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const shade = Math.random() > 0.5 ? 210 : 15;
    const alpha = Math.random() * 0.055;
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${alpha})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 24);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Crisp bright FIA red-and-white racing curb texture for Day Mode.
 */
export function createDayCurbTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const segs = 4;
  const segH = canvas.height / segs;
  for (let i = 0; i < segs; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f1f5f9';
    ctx.fillRect(0, i * segH, canvas.width, segH);
    ctx.fillStyle = 'rgba(15,23,42,0.14)';
    ctx.fillRect(0, i * segH, 8, segH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 44);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Architectural sunlit glass-and-steel downtown skyscraper facade for Day Mode.
 */
export function createDaySkyscraperTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const glassBase = ctx.createLinearGradient(0, 0, 0, h);
  glassBase.addColorStop(0, '#5a7ea6');
  glassBase.addColorStop(0.45, '#3b5878');
  glassBase.addColorStop(1, '#26364a');
  ctx.fillStyle = glassBase;
  ctx.fillRect(0, 0, w, h);

  let seed = 4188;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Architectural curtain-wall floors with delicate glass reflection variance
  const floors = 44;
  const floorH = h / floors;
  const cols = 18;
  const winW = w / cols;

  for (let r = 1; r < floors; r++) {
    const y = r * floorH;
    // Aluminum / concrete spandrel band
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, y, w, floorH * 0.32);

    const skyTint = 1 - r / floors;
    for (let c = 0; c < cols; c++) {
      const x = c * winW;
      const v = rand();
      if (v < 0.32) {
        ctx.fillStyle = `rgba(191, 219, 254, ${0.28 + skyTint * 0.25})`;
      } else if (v < 0.68) {
        ctx.fillStyle = `rgba(147, 197, 253, ${0.2 + skyTint * 0.22})`;
      } else {
        ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
      }
      ctx.fillRect(x + 1.5, y + floorH * 0.35, winW - 3, floorH * 0.58);
    }
  }

  // Subtle vertical structural ribs
  ctx.fillStyle = 'rgba(30, 41, 59, 0.55)';
  for (let c = 0; c < cols; c += 3) {
    ctx.fillRect(c * winW, 0, 2, h);
  }

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, w, 5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Soft sunny horizon atmospheric mist gradient for Day Mode.
 */
export function createDayHorizonMistTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, 'rgba(207, 228, 251, 0.92)');
  grad.addColorStop(0.4, 'rgba(219, 234, 254, 0.45)');
  grad.addColorStop(1, 'rgba(219, 234, 254, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sunny cerulean gradient sky dome with warm solar horizon glow for Day Mode.
 */
export function createDaySkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(750, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1e64d8) },
      midColor: { value: new THREE.Color(0x63a9f7) },
      horizonColor: { value: new THREE.Color(0xdbeafe) },
      sunGlowColor: { value: new THREE.Color(0xfff1c9) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunGlowColor;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.22, 0.8, h));
        float sunFocus = pow(max(dot(normalize(vec3(dir.x, max(dir.y, 0.05), dir.z)), normalize(vec3(0.45, 0.28, 0.85))), 0.0), 6.0);
        col += sunGlowColor * sunFocus * 0.35;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Creates stylized low-poly volumetric cloud clusters for Day Mode skies.
 */
export function createDayCloudsGroup(
  count: number,
  xSpread: number,
  zMin: number,
  zMax: number,
  yMin: number,
  yMax: number,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const sphereGeo = new THREE.SphereGeometry(1, 10, 8);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.95,
    metalness: 0.0,
  });

  for (let i = 0; i < count; i++) {
    const cluster = new THREE.Group();
    const puffs = 3 + (i % 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(sphereGeo, cloudMat);
      const scale = (2.6 + ((i + p) % 3) * 1.1) * (p === 0 ? 1.25 : 0.9);
      puff.scale.set(scale * 1.4, scale * 0.78, scale);
      puff.position.set((p - puffs / 2) * 3.2, (p % 2) * 0.9, ((p * 7) % 3) * 1.2);
      cluster.add(puff);
    }
    const cx = ((i * 73) % (xSpread * 2)) - xSpread;
    const cz = zMin + (i / Math.max(count, 1)) * (zMax - zMin);
    const cy = yMin + ((i * 19) % Math.max(yMax - yMin, 1));
    cluster.position.set(cx, cy, cz);
    group.add(cluster);
  }

  return {
    group,
    dispose: () => {
      sphereGeo.dispose();
      cloudMat.dispose();
    },
  };
}

/**
 * Moody overcast / dusk-daylight sky dome matching the game's dark high-contrast
 * charcoal + red-orange/gold identity without a harsh bright-blue daytime look.
 */
export function createMoodyDaylightSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(750, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x162033) },
      midColor: { value: new THREE.Color(0x304259) },
      horizonColor: { value: new THREE.Color(0x64758b) },
      sunGlowColor: { value: new THREE.Color(0xd99b66) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunGlowColor;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
        col = mix(col, topColor, smoothstep(0.18, 0.78, h));

        // Subtle procedural overcast cloud streaks for depth
        float band = sin(dir.x * 5.0 + dir.z * 3.0) * cos(dir.z * 4.5 - dir.x * 2.0);
        float cloudMask = smoothstep(0.04, 0.45, h) * (1.0 - smoothstep(0.45, 0.85, h));
        col += vec3(0.07, 0.085, 0.11) * (band * 0.5 + 0.5) * cloudMask;

        // Warm low-angle sun halo on the right-front horizon
        vec3 sunDir = normalize(vec3(0.52, 0.34, 0.78));
        float sunAmt = max(dot(dir, sunDir), 0.0);
        col += sunGlowColor * pow(sunAmt, 7.0) * 0.42;
        col += vec3(1.0, 0.9, 0.76) * pow(sunAmt, 64.0) * 0.45;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Baked static PMREM environment map for moody endurance daylight racing:
 * soft steel-blue sky zenith, warm dusk horizon band, overcast highlight strips,
 * and dark charcoal tarmac bounce so clearcoat car paint reflects realistic surroundings.
 */
export function createMoodyDaylightEnvTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x28364a);

  // Sky hemisphere
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(20, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.32, 0.44, 0.62),
      side: THREE.BackSide,
    }),
  );
  envScene.add(skyDome);

  // Ground dark tarmac bounce
  const groundDome = new THREE.Mesh(
    new THREE.SphereGeometry(20, 18, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.08, 0.09, 0.11),
      side: THREE.BackSide,
    }),
  );
  envScene.add(groundDome);

  // Soft horizon ring with crisp contrast band for clearcoat body reflections
  const horizonBand = new THREE.Mesh(
    new THREE.CylinderGeometry(19, 19, 4.6, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.72, 0.78, 0.88),
      side: THREE.BackSide,
    }),
  );
  horizonBand.position.y = 1.5;
  envScene.add(horizonBand);

  // Warm sun highlight patch for glossy car body speculars
  const sunPatch = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 20),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 2.75, 1.85) }),
  );
  sunPatch.position.set(10, 9, 12);
  sunPatch.lookAt(0, 0, 0);
  envScene.add(sunPatch);

  // Crisp overcast cloud sky reflection strips overhead
  const cloudStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.42, 1.52, 1.7) });
  [-4.8, 0, 4.8].forEach((x, idx) => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 24), cloudStripMat);
    strip.position.set(x, 12 + idx * 0.4, 0);
    strip.rotation.x = Math.PI / 2;
    envScene.add(strip);
  });

  const rt = pmrem.fromScene(envScene, 0.032);
  pmrem.dispose();
  return rt.texture;
}

/**
 * High-resolution 1024x1024 charcoal-tarmac asphalt texture with multi-scale mineral
 * aggregate, rubbered-in racing grooves, subtle tar seams, and weathered edge lines.
 */
export function createRaceAsphaltTexture(isDay = false): THREE.CanvasTexture {
  const w = 1024;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDay ? '#2e3543' : '#252b37';
  ctx.fillRect(0, 0, w, h);

  // Subtle longitudinal paving lanes & tonal variation
  for (let i = 0; i < 10; i++) {
    const x = (i / 10) * w;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(x, 0, w / 10, h);
  }

  // Rubbered-in tire grooves along each of the 5 racing lanes
  const laneCenters = [0.14, 0.32, 0.5, 0.68, 0.86];
  laneCenters.forEach((lc) => {
    const x = lc * w;
    [-22, 22].forEach((offset) => {
      const grad = ctx.createLinearGradient(x + offset - 20, 0, x + offset + 20, 0);
      grad.addColorStop(0, 'rgba(10, 12, 16, 0)');
      grad.addColorStop(0.5, 'rgba(7, 9, 13, 0.34)');
      grad.addColorStop(1, 'rgba(10, 12, 16, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x + offset - 20, 0, 40, h);
    });
  });

  // Deterministic multi-scale mineral aggregate grain
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 42000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const isLight = rand() > 0.47;
    const sz = rand() > 0.84 ? 2.6 : 1.5;
    const alpha = isLight ? 0.035 + rand() * 0.045 : 0.04 + rand() * 0.05;
    ctx.fillStyle = isLight ? `rgba(205, 215, 230, ${alpha})` : `rgba(6, 8, 12, ${alpha})`;
    ctx.fillRect(x, y, sz, sz);
  }

  // Subtle longitudinal tar cracks/seams
  [0.23, 0.41, 0.77].forEach((ratio, idx) => {
    ctx.strokeStyle = 'rgba(8, 10, 14, 0.35)';
    ctx.lineWidth = idx === 1 ? 2.0 : 1.4;
    ctx.beginPath();
    ctx.moveTo(w * ratio, 0);
    ctx.lineTo(w * (ratio + 0.004), h * 0.5);
    ctx.lineTo(w * (ratio - 0.002), h);
    ctx.stroke();
  });

  // Painted solid outer boundary lines near road edges
  ctx.fillStyle = isDay ? 'rgba(241, 245, 249, 0.9)' : 'rgba(226, 232, 240, 0.85)';
  ctx.fillRect(20, 0, 13, h);
  ctx.fillRect(w - 33, 0, 13, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 26);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Mipmapped, smoothed tangent-space Normal Map for subtle asphalt sheen without pixel static.
 */
export function createAsphaltNormalTexture(): THREE.CanvasTexture {
  const size = 256;
  const raw = new Float32Array(size * size);
  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < size * size; i++) {
    raw[i] = rand();
  }

  // Smooth 3x3 box blur on heightfield so normals never cause moire shimmer
  const smooth = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = (y + dy + size) % size;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = (x + dx + size) % size;
          sum += raw[yy * size + xx];
        }
      }
      smooth[y * size + x] = sum / 9;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  const strength = 0.45;

  for (let y = 0; y < size; y++) {
    const ym1 = (y - 1 + size) % size;
    const yp1 = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm1 = (x - 1 + size) % size;
      const xp1 = (x + 1) % size;

      const dX = (smooth[y * size + xp1] - smooth[y * size + xm1]) * strength;
      const dY = (smooth[yp1 * size + x] - smooth[ym1 * size + x]) * strength;

      const invLen = 1 / Math.sqrt(dX * dX + dY * dY + 1);
      const nx = -dX * invLen;
      const ny = -dY * invLen;
      const nz = invLen;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 52);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Road roughness map: smoother polished rubber tire grooves vs rougher mineral tarmac shoulders.
 */
export function createAsphaltRoughnessTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dadada'; // ~0.85 mineral tarmac roughness
  ctx.fillRect(0, 0, size, size);

  const laneCenters = [0.14, 0.32, 0.5, 0.68, 0.86];
  laneCenters.forEach((lc) => {
    const x = lc * size;
    const grad = ctx.createLinearGradient(x - 16, 0, x + 16, 0);
    grad.addColorStop(0, 'rgba(170, 170, 170, 0)');
    grad.addColorStop(0.5, 'rgba(155, 155, 155, 0.72)'); // subtle satin tire groove without white glare streaks
    grad.addColorStop(1, 'rgba(170, 170, 170, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - 16, 0, 32, size);
  });

  let seed = 8801;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 6000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(110 + rand() * 110);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 26);
  return tex;
}

/**
 * Matching grayscale bump texture for realistic tarmac aggregate micro-relief.
 */
export function createAsphaltBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 16000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(70 + rand() * 115);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 1.8, 1.8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 26);
  return tex;
}

/**
 * Muted roadside grass & turf texture so track verges feel natural, not a flat plane.
 */
export function createGrassTexture(isDay = false): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDay ? '#2d5428' : '#1b291c';
  ctx.fillRect(0, 0, size, size);

  let seed = 7711;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 9000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const pick = rand();
    if (pick < 0.45) {
      ctx.fillStyle = isDay ? 'rgba(65, 115, 50, 0.28)' : 'rgba(42, 68, 40, 0.34)';
    } else if (pick < 0.8) {
      ctx.fillStyle = isDay ? 'rgba(30, 58, 25, 0.28)' : 'rgba(15, 24, 15, 0.38)';
    } else {
      ctx.fillStyle = isDay ? 'rgba(92, 112, 58, 0.22)' : 'rgba(54, 58, 36, 0.24)';
    }
    ctx.fillRect(x, y, 2 + rand() * 3, 2 + rand() * 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Crushed-stone gravel runoff strip texture placed between track curbs and barriers.
 */
export function createGravelTexture(isDay = false): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDay ? '#646a73' : '#323741';
  ctx.fillRect(0, 0, size, size);

  let seed = 9191;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = isDay ? Math.floor(85 + rand() * 65) : Math.floor(38 + rand() * 48);
    ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Weathered FIA-style rumble curbing in the game's red-orange & charcoal palette.
 */
export function createRaceCurbTexture(isDay = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const segs = 4;
  const segH = canvas.height / segs;
  for (let i = 0; i < segs; i++) {
    ctx.fillStyle =
      i % 2 === 0 ? (isDay ? '#dc2626' : '#c93b2e') : isDay ? '#e2e8f0' : '#333c4d';
    ctx.fillRect(0, i * segH, canvas.width, segH);
    // Bevel shadow & tire scuffing
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, i * segH, 10, segH);
    ctx.fillRect(0, i * segH, canvas.width, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 44);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generic motorsport trackside hoarding banner in the game's charcoal + red-orange + gold palette.
 */
export function createTrackBannerTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#151922';
  ctx.fillRect(0, 0, w, h);

  // Diagonal racing stripes (red-orange & gold)
  ctx.fillStyle = '#e04234';
  for (let x = -40; x < w + 40; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + 22, 0);
    ctx.lineTo(x + 42, 0);
    ctx.lineTo(x + 20, h);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#d99e2b';
  ctx.fillRect(0, 0, w, 6);
  ctx.fillRect(0, h - 6, w, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Fine metallic paint micro-flake tangent-space normal map for authentic automotive lacquer shimmer.
 */
export function createCarPaintFlakeNormalTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let seed = 31415;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < size * size; i++) {
    const nx = (rand() - 0.5) * 0.45;
    const ny = (rand() - 0.5) * 0.45;
    const nz = Math.sqrt(Math.max(0.01, 1 - nx * nx - ny * ny));
    const idx = i * 4;
    data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
    data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
    data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    data[idx + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Twill carbon-fiber normal map paired with createCarbonTexture() for real woven relief.
 */
export function createCarbonNormalTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cell = (((x >> 3) + (y >> 3)) & 1) === 0;
      const nx = cell ? 0.25 : -0.25;
      const ny = cell ? -0.25 : 0.25;
      const nz = 0.935;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Transparent steel wire catch-fence texture for trackside FIA safety fencing.
 */
export function createCatchFenceTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.72)';
  ctx.lineWidth = 2;

  const step = 16;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(203, 213, 225, 0.9)';
  ctx.lineWidth = 2.5;
  [24, 64, 104].forEach((y) => {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tiered stadium grandstand seating texture with concrete steps and spectator accents.
 */
export function createGrandstandTexture(isDay = false): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDay ? '#334155' : '#1b222e';
  ctx.fillRect(0, 0, w, h);

  let seed = 5150;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const rows = 10;
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    ctx.fillStyle = r % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, y, w, rowH * 0.45);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, y + rowH - 2, w, 2);

    for (let x = 4; x < w - 4; x += 7) {
      if (rand() < 0.65) {
        const pick = rand();
        ctx.fillStyle =
          pick < 0.22
            ? '#d9483b'
            : pick < 0.36
            ? '#e0a938'
            : pick < 0.65
            ? '#94a3b8'
            : '#475569';
        ctx.fillRect(x, y + 2, 4, rowH * 0.52);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Warm atmospheric solar corona sprite texture for sky sun glow.
 */
export function createSunGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  grad.addColorStop(0, 'rgba(255, 248, 232, 1.0)');
  grad.addColorStop(0.14, 'rgba(255, 224, 178, 0.72)');
  grad.addColorStop(0.4, 'rgba(235, 168, 108, 0.22)');
  grad.addColorStop(1, 'rgba(235, 168, 108, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Crisp motorsport distance-marker sign board texture (charcoal + gold/red stripe accents).
 */
export function createDistanceMarkerTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#f5b942';
  ctx.fillRect(0, 0, w, 8);
  ctx.fillStyle = '#e04234';
  ctx.fillRect(0, h - 8, w, 8);

  ctx.fillStyle = '#e2e8f0';
  [24, 54, 84].forEach((x) => {
    ctx.fillRect(x, 18, 16, 28);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Overhead circuit sector-bridge telemetry banner texture in charcoal + red-orange + gold.
 */
export function createSectorBridgeBannerTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#12161f';
  ctx.fillRect(0, 0, w, h);

  // Clean gold & red-orange top/bottom speed borders
  ctx.fillStyle = '#ff4d3d';
  ctx.fillRect(0, 0, w, 10);
  ctx.fillStyle = '#f5b942';
  ctx.fillRect(0, h - 8, w, 8);

  // Bold geometric racing chevrons on left & right flanks
  for (let i = 0; i < 4; i++) {
    const lx = 26 + i * 24;
    ctx.fillStyle = i % 2 === 0 ? '#ff4d3d' : '#f5b942';
    ctx.beginPath();
    ctx.moveTo(lx, 72);
    ctx.lineTo(lx + 14, 24);
    ctx.lineTo(lx + 26, 24);
    ctx.lineTo(lx + 12, 72);
    ctx.closePath();
    ctx.fill();

    const rx = w - 40 - i * 24;
    ctx.beginPath();
    ctx.moveTo(rx, 72);
    ctx.lineTo(rx - 14, 24);
    ctx.lineTo(rx - 26, 24);
    ctx.lineTo(rx - 12, 72);
    ctx.closePath();
    ctx.fill();
  }

  // Center stylized sector bars
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(w / 2 - 72, 34, 144, 6);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(w / 2 - 52, 50, 104, 5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Soft atmospheric overcast cloud clusters for moody endurance daylight skies.
 */
export function createMoodyCloudsGroup(
  count: number,
  xSpread: number,
  zMin: number,
  zMax: number,
  yMin: number,
  yMax: number,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const sphereGeo = new THREE.SphereGeometry(1, 10, 8);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0x62748c,
    emissive: new THREE.Color(0x1f2a38),
    roughness: 0.98,
    metalness: 0.0,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  for (let i = 0; i < count; i++) {
    const cluster = new THREE.Group();
    const puffs = 3 + (i % 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(sphereGeo, cloudMat);
      const scale = (3.4 + ((i + p) % 3) * 1.3) * (p === 0 ? 1.3 : 0.92);
      puff.scale.set(scale * 1.8, scale * 0.52, scale * 1.2);
      puff.position.set((p - puffs / 2) * 3.8, (p % 2) * 0.65, ((p * 7) % 3) * 1.4);
      cluster.add(puff);
    }
    const cx = ((i * 79) % (xSpread * 2)) - xSpread;
    const cz = zMin + (i / Math.max(count, 1)) * (zMax - zMin);
    const cy = yMin + ((i * 23) % Math.max(yMax - yMin, 1));
    cluster.position.set(cx, cy, cz);
    group.add(cluster);
  }

  return {
    group,
    dispose: () => {
      sphereGeo.dispose();
      cloudMat.dispose();
    },
  };
}
