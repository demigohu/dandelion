import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

// The approved art study (Meshy models + shaders), ported from the standalone prototype.
// The meshes keep their sculpted shape; colour comes from where a point sits on the plant.

export type FlowerScene = {
  blow(): void;
  liquidate(): void;
  regrow(): void;
  dispose(): void;
};

const SEED = new THREE.Color(0xe9e3d2);
const CORE = new THREE.Color(0x07110c);
const MOSS = new THREE.Color(0x1f3a28);
const RIM = new THREE.Color(0x5f8c66);
const GOLD = new THREE.Color(0xc8953f);
const FLOWER_HEIGHT = 4.4;

const vert = /* glsl */ `
  varying vec3 vLocal; varying vec3 vN; varying vec3 vV;
  #ifdef USE_INSTANCING
  attribute float aAlpha; varying float vAlpha;
  #endif
  void main() {
    vLocal = position;
    vec4 p = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p; n = mat3(instanceMatrix) * n; vAlpha = aAlpha;
    #endif
    vec4 mv = modelViewMatrix * p;
    vN = normalize(normalMatrix * n);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;

const noise = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`;

function plantMaterial(o: { headC: THREE.Vector3; headR: number; neckY: number; dissolveDir: number; bare: boolean }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      headC: { value: o.headC }, headR: { value: o.headR }, neckY: { value: o.neckY },
      seedCol: { value: SEED }, core: { value: CORE }, moss: { value: MOSS }, rim: { value: RIM }, gold: { value: GOLD },
      dissolve: { value: 0 }, dissolveDir: { value: o.dissolveDir }, bare: { value: o.bare ? 1 : 0 },
    },
    vertexShader: vert,
    fragmentShader: /* glsl */ `
      uniform vec3 headC; uniform float headR; uniform float neckY;
      uniform vec3 seedCol; uniform vec3 core; uniform vec3 moss; uniform vec3 rim; uniform vec3 gold;
      uniform float dissolve; uniform float dissolveDir; uniform float bare;
      varying vec3 vLocal; varying vec3 vN; varying vec3 vV;
      ${noise}
      void main() {
        // The whole plant dissolves from the windward side, so only one flower is on screen at a time.
        float edge = vnoise(vLocal * 22.0) * 0.55 + (dissolveDir * vLocal.x / headR * 0.25 + 0.5) * 0.45;
        if (edge < dissolve) discard;
        float fres = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), 2.0);
        vec3 c;
        float d = length(vLocal - headC) / headR;
        bool underHead = vLocal.y < headC.y - 0.8 * headR && length(vLocal.xz - headC.xz) < 0.42 * headR;
        if (d < 1.08 && vLocal.y > neckY && !underHead) {
          if (bare > 0.5) {
            c = seedCol * (0.22 + 0.4 * fres) + gold * 0.04;
            gl_FragColor = vec4(c, 1.0);
            return;
          }
          // Only the spike tips catch light; the ball reads round because its rim is backlit.
          float outer = smoothstep(0.6, 1.0, d);
          float achene = smoothstep(0.5, 0.65, d) * (1.0 - smoothstep(0.65, 0.8, d));
          float backlight = 0.34 + 0.66 * fres;
          c = mix(core, seedCol * 0.95, outer) * backlight + seedCol * pow(outer, 4.0) * 0.3 + gold * achene * 0.1;
        } else {
          float lift = smoothstep(-1.0, neckY, vLocal.y);
          c = moss * (0.35 + 0.65 * lift) + rim * pow(fres, 1.6) * (0.2 + 0.4 * lift);
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

const seedMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { seedCol: { value: SEED }, gold: { value: GOLD } },
    vertexShader: vert,
    fragmentShader: /* glsl */ `
      uniform vec3 seedCol; uniform vec3 gold;
      varying vec3 vLocal; varying vec3 vN; varying vec3 vV; varying float vAlpha;
      void main() {
        float fres = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), 1.5);
        float para = smoothstep(-0.05, 0.25, vLocal.y);
        vec3 c = mix(gold * 0.75, seedCol * (0.7 + 0.5 * fres), para);
        // Dither instead of blending: hundreds of crossing filaments never sort correctly.
        float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        if (dither > vAlpha) discard;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });

type Seed = { live: boolean; pos: THREE.Vector3; vel: THREE.Vector3; axis: THREE.Vector3; spin: number; size: number; age: number; life: number };

export function createFlowerScene(
  canvas: HTMLCanvasElement,
  opts: { reduceMotion: boolean; onReady?: () => void; onError?: (e: Error) => void },
): FlowerScene {
  const reduce = opts.reduceMotion;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();

  // Night-meadow gradient as a full-screen quad, brighter around the flower.
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { focus: { value: new THREE.Vector2(0.68, 0.55) }, aspect: { value: 1 } },
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.999, 1.0); }`,
    fragmentShader: `
      uniform vec2 focus; uniform float aspect; varying vec2 vUv;
      void main() {
        vec2 d = (vUv - focus) * vec2(aspect, 1.0);
        float g = smoothstep(1.1, 0.0, length(d));
        gl_FragColor = vec4(mix(vec3(0.004, 0.010, 0.007), vec3(0.016, 0.038, 0.025), g), 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.4, 0.72);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // Soft halo behind the head and drifting pollen, for depth.
  const spriteCanvas = document.createElement("canvas");
  spriteCanvas.width = spriteCanvas.height = 128;
  const g = spriteCanvas.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.3, "rgba(255,255,255,0.35)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const sprite = new THREE.CanvasTexture(spriteCanvas);
  sprite.colorSpace = THREE.SRGBColorSpace;

  const flower = new THREE.Group();
  scene.add(flower);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite, color: 0x1f3d2a, transparent: true, opacity: 0.22, depthWrite: false }));
  halo.renderOrder = -1;
  scene.add(halo);

  const DUST = 120;
  const dustPos = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 18;
    dustPos[i * 3 + 1] = (Math.random() - 0.5) * 10;
    dustPos[i * 3 + 2] = -2 - Math.random() * 8;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({
    size: 0.07, map: sprite, color: 0xe6bf55, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending,
  })));

  // ---------- Seeds ----------
  const SEEDS = reduce ? 30 : 90;
  const flock: Seed[] = Array.from({ length: SEEDS }, () => ({
    live: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), axis: new THREE.Vector3(0, 1, 0), spin: 0, size: 0, age: 0, life: 0,
  }));
  const wind = new THREE.Vector3();
  const windAt = (t: number) =>
    wind.set(1, 0.18 + 0.1 * Math.sin(t * 0.5), 0.25 * Math.sin(t * 0.21)).normalize()
      .multiplyScalar(reduce ? 0.1 : 0.32 + 0.2 * Math.sin(t * 0.37) + 0.12 * Math.sin(t * 1.31 + 1.7));

  let full: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  let bald: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  let seeds: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  let seedNode = new THREE.Matrix4();
  const headLocal = new THREE.Vector3();
  let headR = 1;
  const headWorld = new THREE.Vector3();
  let liquidated = false;
  const dissolve = { full: 0, bald: 1, fullTarget: 0, baldTarget: 1 };

  function emit(strength = 1, bias: THREE.Vector3 | null = null) {
    const s = flock.find((f) => !f.live);
    if (!s || !full) return null;
    const dir = new THREE.Vector3().randomDirection();
    if (dir.y < -0.35) dir.y = -dir.y;
    if (bias && dir.dot(bias) < 0) dir.addScaledVector(bias, 0.8).normalize();
    s.pos.copy(headWorld).addScaledVector(dir, headR * 0.92);
    s.vel.copy(dir).multiplyScalar(0.35 * strength).addScaledVector(wind, 1.2 * strength);
    if (bias) s.vel.addScaledVector(bias, 0.6 * strength);
    s.axis.copy(dir);
    s.spin = Math.random() * Math.PI * 2;
    s.size = 0.17 + Math.random() * 0.08;
    s.age = 0;
    s.life = 9 + Math.random() * 6;
    s.live = true;
    return s;
  }

  // ---------- Load the Meshy models (meshopt-compressed) ----------
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const load = async (name: string) => {
    const gltf = await loader.loadAsync(`/model/web/${name}.glb`);
    let mesh: THREE.Mesh | undefined;
    gltf.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !mesh) mesh = o as THREE.Mesh;
    });
    if (!mesh) throw new Error(`${name}.glb has no mesh`);
    return mesh as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  };

  let disposed = false;
  Promise.all([load("dandelion-full"), load("dandelion-bald"), load("dandelion-seed")])
    .then(([fullMesh, baldMesh, seedMesh]) => {
      if (disposed) return;
      // The widest part of the full model is the seed ball at the top.
      fullMesh.geometry.computeBoundingBox();
      const bb = fullMesh.geometry.boundingBox!;
      const r = (bb.max.x - bb.min.x) / 2;
      const headC = new THREE.Vector3((bb.max.x + bb.min.x) / 2, bb.max.y - r, (bb.max.z + bb.min.z) / 2);
      // The bald model has a smaller head: its receptacle sits at the top, as wide as the model.
      baldMesh.geometry.computeBoundingBox();
      const bbb = baldMesh.geometry.boundingBox!;
      const rb = (bbb.max.x - bbb.min.x) / 2;
      const baldC = new THREE.Vector3((bbb.max.x + bbb.min.x) / 2, bbb.max.y - rb * 0.55, (bbb.max.z + bbb.min.z) / 2);

      const scale = FLOWER_HEIGHT / ((bb.max.y - bb.min.y) * fullMesh.scale.y);
      fullMesh.material = plantMaterial({ headC, headR: r, neckY: headC.y - r * 1.05, dissolveDir: 1, bare: false });
      baldMesh.material = plantMaterial({ headC: baldC, headR: rb, neckY: baldC.y + rb * 0.12, dissolveDir: -1, bare: true });
      for (const mesh of [fullMesh, baldMesh]) {
        mesh.position.multiplyScalar(scale);
        mesh.scale.multiplyScalar(scale);
        flower.add(mesh);
      }
      baldMesh.material.uniforms.dissolve.value = 1;
      full = fullMesh;
      bald = baldMesh;
      headLocal.copy(headC).multiply(fullMesh.scale).add(fullMesh.position);
      headR = r * fullMesh.scale.x;

      seedNode = new THREE.Matrix4().compose(seedMesh.position, seedMesh.quaternion, seedMesh.scale);
      seeds = new THREE.InstancedMesh(seedMesh.geometry, seedMaterial(), SEEDS);
      seeds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      seeds.geometry.setAttribute("aAlpha", new THREE.InstancedBufferAttribute(new Float32Array(SEEDS), 1));
      seeds.frustumCulled = false;
      scene.add(seeds);

      resize();
      flower.updateMatrixWorld(true);
      headWorld.copy(headLocal).applyMatrix4(flower.matrixWorld);
      // Start with seeds already adrift, so the first frame is a scene, not an empty sky.
      for (let i = 0; i < (reduce ? 10 : 30); i++) {
        const s = emit(0.8);
        if (!s) break;
        s.pos.copy(headWorld).add(new THREE.Vector3(Math.random() * 6.5 - 0.5, Math.random() * 4 - 0.8, Math.random() * 3 - 1.5));
        s.axis.set(0, 1, 0);
        s.age = 0.6 + Math.random() * s.life * 0.5;
      }
      opts.onReady?.();
    })
    .catch((e: Error) => opts.onError?.(e));

  // ---------- Pointer = breath ----------
  const pointer = { x: -9999, y: -9999, dx: 0, dy: 0, speed: 0 };
  const onMove = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (pointer.x > -9000) { pointer.dx = x - pointer.x; pointer.dy = y - pointer.y; }
    pointer.x = x;
    pointer.y = y;
    pointer.speed = Math.min(60, Math.hypot(pointer.dx, pointer.dy));
  };
  const onLeave = () => { pointer.x = pointer.y = -9999; pointer.speed = 0; };
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerleave", onLeave);

  // ---------- Layout ----------
  let width = 0, height = 0;
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    bloom.setSize(width, height);
    camera.aspect = width / height;
    const wide = camera.aspect > 1.05;
    skyMat.uniforms.aspect.value = camera.aspect;
    skyMat.uniforms.focus.value.set(wide ? 0.68 : 0.5, wide ? 0.55 : 0.6);
    camera.position.set(0, 0.3, wide ? 11 : 17);
    camera.updateProjectionMatrix();
    const halfW = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z * camera.aspect;
    flower.position.set(wide ? halfW * 0.38 : 0, wide ? -0.9 : -0.2, 0);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // Render only while the canvas is on screen and the tab is visible.
  let onScreen = true;
  const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; schedule(); });
  io.observe(canvas);
  const onVisibility = () => schedule();
  document.addEventListener("visibilitychange", onVisibility);

  // ---------- Frame ----------
  const clock = new THREE.Clock();
  const Y = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), qs = new THREE.Quaternion(), m = new THREE.Matrix4();
  const tmp = new THREE.Vector3(), proj = new THREE.Vector3(), edge = new THREE.Vector3(), scl = new THREE.Vector3();
  const bias = new THREE.Vector3(), haloOffset = new THREE.Vector3(0, 0, -0.6), right = new THREE.Vector3();
  let px = 0, py = 0, emitClock = 0, raf = 0, paused = true;

  function schedule() {
    if (disposed || raf) return;
    if (!onScreen || document.hidden) { paused = true; return; }
    if (paused) { clock.getDelta(); paused = false; } // drop the time spent paused, not each frame's
    raf = requestAnimationFrame(frame);
  }

  function frame() {
    raf = 0;
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    const w = windAt(t);

    if (!reduce) {
      flower.rotation.z = -w.x * 0.04 + Math.sin(t * 0.7) * 0.008;
      flower.rotation.x = w.z * 0.03;
      px += ((pointer.x > -9000 ? pointer.x / width - 0.5 : 0) * 0.8 - px) * 0.03;
      py += ((pointer.y > -9000 ? pointer.y / height - 0.5 : 0) * 0.5 - py) * 0.03;
    }
    camera.position.x = px;
    camera.position.y = 0.3 - py;
    camera.lookAt(flower.position.x * 0.55, flower.position.y + 1.4, 0);
    flower.updateMatrixWorld(true);

    if (full && bald && seeds) {
      headWorld.copy(headLocal).applyMatrix4(flower.matrixWorld);
      halo.position.copy(headWorld).add(haloOffset);
      halo.scale.setScalar(headR * 3.4);

      // Liquidation: the full head dissolves away and the bare head grows in.
      const k = reduce ? 1 : Math.min(1, dt * 0.55);
      dissolve.full += (dissolve.fullTarget - dissolve.full) * k;
      dissolve.bald += (dissolve.baldTarget - dissolve.bald) * k;
      full.material.uniforms.dissolve.value = dissolve.full;
      bald.material.uniforms.dissolve.value = dissolve.bald;
      full.visible = dissolve.full < 0.995;
      bald.visible = dissolve.bald < 0.995;

      if (!liquidated && !reduce) {
        emitClock += dt;
        if (emitClock > 0.45) { emitClock = 0; emit(0.8); }
        // A fast sweep across the head blows seeds loose in the sweep's direction.
        if (pointer.x > -9000 && pointer.speed > 2.5) {
          proj.copy(headWorld).project(camera);
          edge.copy(headWorld).add(right.set(headR, 0, 0)).project(camera);
          const cx = (proj.x * 0.5 + 0.5) * width, cy = (-proj.y * 0.5 + 0.5) * height;
          const rPx = Math.abs((edge.x - proj.x) * 0.5 * width) * 1.15;
          if (Math.hypot(pointer.x - cx, pointer.y - cy) < rPx) {
            bias.set(pointer.dx, -pointer.dy, 0).normalize();
            const n = Math.min(4, Math.floor(pointer.speed / 8) + 1);
            for (let i = 0; i < n; i++) emit(1 + pointer.speed / 30, bias);
          }
        }
      }
      pointer.speed *= 0.85;

      const alpha = seeds.geometry.attributes.aAlpha as THREE.InstancedBufferAttribute;
      for (let i = 0; i < SEEDS; i++) {
        const s = flock[i];
        if (!s.live) { alpha.setX(i, 0); m.makeScale(0, 0, 0); seeds.setMatrixAt(i, m); continue; }
        s.age += dt;
        const p = s.pos;
        tmp.set(Math.sin(p.y * 1.1 + t * 0.6 + i), 0.6 * Math.cos(p.x * 0.9 - t * 0.5 + i * 0.3), Math.sin(p.x * 0.7 + p.y * 0.6 + t * 0.4)).multiplyScalar(0.25);
        s.vel.addScaledVector(w, 0.55 * dt).addScaledVector(tmp, dt);
        s.vel.y += 0.06 * dt;
        s.vel.multiplyScalar(Math.exp(-0.75 * dt));
        p.addScaledVector(s.vel, dt);
        // In flight a seed hangs under its parachute: achene down, tilted by its motion.
        tmp.set(0, 1, 0).addScaledVector(s.vel, -0.5).normalize();
        s.axis.lerp(tmp, Math.min(1, 1.6 * dt)).normalize();
        s.spin += dt * (0.3 + s.vel.length() * 0.6);
        const fadeIn = Math.min(1, s.age / 0.5), fadeOut = Math.min(1, (s.life - s.age) / 2);
        if (s.age > s.life || Math.abs(p.x) > 14 || p.y > 9 || p.y < -8) { s.live = false; continue; }
        q.setFromUnitVectors(Y, s.axis);
        qs.setFromAxisAngle(s.axis, s.spin);
        q.premultiply(qs);
        m.compose(p, q, scl.setScalar(s.size * (0.6 + 0.4 * fadeIn))).multiply(seedNode);
        seeds.setMatrixAt(i, m);
        alpha.setX(i, Math.max(0, Math.min(fadeIn, fadeOut)));
      }
      seeds.instanceMatrix.needsUpdate = true;
      alpha.needsUpdate = true;
    }

    if (!reduce) {
      for (let i = 0; i < DUST; i++) {
        dustPos[i * 3] += w.x * dt * 0.25;
        dustPos[i * 3 + 1] += (0.03 + w.y * 0.1) * dt;
        if (dustPos[i * 3] > 9) dustPos[i * 3] -= 18;
        if (dustPos[i * 3 + 1] > 5) dustPos[i * 3 + 1] -= 10;
      }
      dustGeo.attributes.position.needsUpdate = true;
    }

    composer.render();
    schedule();
  }
  schedule();

  const gust = new THREE.Vector3(1, 0.3, 0), burst = new THREE.Vector3(1, 0.35, 0.1);
  return {
    blow() {
      if (liquidated) return;
      for (let i = 0; i < 18; i++) emit(1.6, gust);
    },
    liquidate() {
      if (!full || liquidated) return;
      liquidated = true;
      for (let i = 0; i < SEEDS; i++) emit(2.2, burst);
      dissolve.fullTarget = 1;
      dissolve.baldTarget = 0;
    },
    regrow() {
      liquidated = false;
      dissolve.fullTarget = 0;
      dissolve.baldTarget = 1;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
      sprite.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
