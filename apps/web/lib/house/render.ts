import {
  CustomToneMapping,
  DirectionalLight,
  HemisphereLight,
  LinearFilter,
  Mesh,
  type Object3D,
  PerspectiveCamera,
  PMREMGenerator,
  RepeatWrapping,
  type Scene,
  ShaderChunk,
  TextureLoader,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { uniforms } from "./materials.ts";

// Gives highlights and shadows the soft ends of film.
ShaderChunk.tonemapping_pars_fragment =
  ShaderChunk.tonemapping_pars_fragment.replace(
    "vec3 CustomToneMapping( vec3 color ) { return color; }",
    "vec3 CustomToneMapping(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}"
  );

/** Fetches the light that was worked out beforehand. See light/README.md. */
export const loadLight = async (signal: AbortSignal) => {
  const loader = new TextureLoader();
  const picture = async (url: URL) => {
    const texture = await loader.loadAsync(url.href);
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    texture.flipY = false;
    return texture;
  };
  const points = async () => {
    const response = await fetch(
      new URL("./light/points.bin", import.meta.url),
      { signal }
    );
    if (!response.ok) {
      throw new Error(`The light answered ${response.status}`);
    }
    return new Uint8Array(await response.arrayBuffer());
  };
  const [stored, ringOpen, ringClosed, stageOpen, stageClosed] =
    await Promise.all([
      points(),
      picture(new URL("./light/ring-open.webp", import.meta.url)),
      picture(new URL("./light/ring-closed.webp", import.meta.url)),
      picture(new URL("./light/stage-open.webp", import.meta.url)),
      picture(new URL("./light/stage-closed.webp", import.meta.url)),
    ]);
  ringOpen.wrapS = RepeatWrapping;
  ringClosed.wrapS = RepeatWrapping;
  uniforms.ringOpen.value = ringOpen;
  uniforms.ringClosed.value = ringClosed;
  uniforms.stageOpen.value = stageOpen;
  uniforms.stageClosed.value = stageClosed;
  return stored;
};

export const createRenderer = (canvas: HTMLCanvasElement) => {
  const renderer = new WebGLRenderer({
    antialias: true,
    canvas,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = CustomToneMapping;
  renderer.setClearColor("#0E0D0A", 1);
  return renderer;
};

/** The light on the robot and the shine on the brass. */
export const addLights = (scene: Scene, renderer: WebGLRenderer) => {
  const generator = new PMREMGenerator(renderer);
  scene.environment = generator.fromScene(new RoomEnvironment(), 0.03).texture;
  generator.dispose();
  const sun = new DirectionalLight("#FFEBCB", 1.25);
  sun.position.set(-13, 21, 13);
  scene.add(sun, new HemisphereLight("#EFE4D0", "#2a251c", 0.62));
};

export const createCamera = () => new PerspectiveCamera(20, 1, 1, 2000);

/** Draws everything once, very small, so nothing is prepared mid-scroll. */
export const warmUp = (
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera
) => {
  const hidden: Object3D[] = [];
  const culled: Mesh[] = [];
  scene.traverse((object) => {
    if (!object.visible) {
      hidden.push(object);
      object.visible = true;
    }
    if (object instanceof Mesh && object.frustumCulled) {
      culled.push(object);
      object.frustumCulled = false;
    }
  });
  renderer.setSize(64, 64, false);
  renderer.render(scene, camera);
  for (const object of hidden) {
    object.visible = false;
  }
  for (const object of culled) {
    object.frustumCulled = true;
  }
};
