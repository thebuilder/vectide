import * as T from 'three';

const SIZE = 640,
  STRIPS = 8,
  STEPS = 48;

/**
 * Shared by the sky, the sea and the ice, so all three show the same curtains. The two maps are
 * complete pictures, and the blend moves from the older to the newer one.
 */
export const auroraUniforms = {
  uAuroraOld: { value: null as T.Texture | null },
  uAuroraNew: { value: null as T.Texture | null },
  uAuroraBlend: { value: 1 },
  uAuroraPower: { value: 1 },
};
/** Looks up the light along a ray. The whole sky is one disc, with the horizon as its rim. */
export const auroraGLSL = `
  uniform sampler2D uAuroraOld, uAuroraNew;
  uniform float uAuroraBlend, uAuroraPower;
  vec3 auroraLight(vec3 ray) {
    vec2 at=ray.xz/(1.+max(ray.y,0.))*.49+.5;
    vec3 light=mix(texture2D(uAuroraOld,at).rgb,texture2D(uAuroraNew,at).rgb,uAuroraBlend);
    // The maps hold square roots, which keeps the faint edges smooth in eight bits.
    return light*light*uAuroraPower*1.9*smoothstep(-.02,.06,ray.y);
  }
  // For rough surfaces, which mix the light from a wide part of the sky.
  vec3 auroraGlow(vec3 ray) {
    vec3 around=normalize(vec3(ray.x,abs(ray.y)+.25,ray.z));
    return (auroraLight(around)+auroraLight(normalize(around+vec3(.35,.05,.1)))
      +auroraLight(normalize(around+vec3(-.2,.05,.32)))+auroraLight(normalize(around+vec3(-.15,.1,-.38))))*.25;
  }`;

const material = new T.ShaderMaterial({
  depthTest: false,
  depthWrite: false,
  uniforms: { uTime: { value: 0 } },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: `
    uniform float uTime;
    varying vec2 vUv;
    float hash(vec2 p) {
      vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float noise(vec2 p) {
      vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
    }
    // Curtains hang along the contour lines of a slow noise field, which gives them their folds.
    // x is how much light there is above this spot, y is how far up it reaches.
    vec2 curtain(vec2 p, float blur) {
      p=mat2(.86,.51,-.51,.86)*p;
      vec2 slow=vec2(uTime*.016,-uTime*.009);
      vec2 fold=vec2(noise(p*.62+slow*2.),noise(p*.62+vec2(17.3,4.1)-slow*2.4))-.5;
      vec2 q=p*vec2(.2,.46)+fold*.85+slow;
      float field=noise(q)+.24*(noise(q*2.7+9.)-.5);
      float line=abs(field-.5);
      float sheet=exp(-line*line*2600./blur)/sqrt(blur)+.17*exp(-line*line*130.);
      // Rays stand side by side in the sheet and wander along it.
      float rays=.35+.65*noise(p*vec2(3.1,3.1)+fold*5.+vec2(uTime*.13,0.))
                +.45*(noise(p*9.5+vec2(-uTime*.21,uTime*.05))-.5);
      float bank=smoothstep(.24,.56,noise(p*.21+vec2(31.,7.)-slow*1.6));
      return vec2(sheet*max(0.,rays)*bank,.35+.65*rays);
    }
    void main() {
      vec2 disc=(vUv-.5)/.49;
      float r2=dot(disc,disc);
      if(r2>1.06) { gl_FragColor=vec4(0.,0.,0.,1.); return; }
      // The reverse of the projection in auroraLight.
      vec3 ray=vec3(2.*disc.x,1.-r2,2.*disc.y)/(1.+r2);
      ray.y=max(ray.y,0.);
      float reach=length(ray.xz)*1.55/(ray.y+.075)/${STEPS}.*12.;
      float jitter=hash(gl_FragCoord.xy);
      vec3 light=vec3(0.);
      for(int i=0;i<${STEPS};i++) {
        float up=(float(i)+jitter)/${STEPS}.;
        up*=mix(.55,1.,up);
        vec2 at=ray.xz*(1.+up*1.15)/(ray.y+.075)*1.35;
        // Low over the horizon one step crosses a whole curtain, so those are drawn softer.
        vec2 found=curtain(at,1.+reach*reach*.35);
        if(found.x<.003) continue;
        float fade=smoothstep(0.,.025,up)*exp(-up*3.9/max(.2,found.y));
        vec3 tint=mix(vec3(.12,1.,.42),vec3(.1,.72,.62),smoothstep(.08,.3,up));
        tint=mix(tint,vec3(.6,.2,1.15),smoothstep(.16,.5,up));
        // The lower hem is the brightest, with a thin pink edge on the strongest rays.
        tint+=vec3(.75,.18,.42)*(1.-smoothstep(.0,.07,up))*smoothstep(.5,1.1,found.x);
        light+=tint*found.x*fade;
      }
      light*=3.4/${STEPS}.;
      // Distant curtains run together near the horizon.
      light*=smoothstep(.0,.07,ray.y)*(1.-.35*smoothstep(.5,1.,ray.y));
      light=light/(1.+light*.42);
      gl_FragColor=vec4(sqrt(light),1.);
    }`,
});
/** What paints the maps. The course loader compiles its shader ahead of time. */
export const auroraPainter = new T.Mesh(new T.PlaneGeometry(2, 2), material);
auroraPainter.frustumCulled = false;
const scene = new T.Scene().add(auroraPainter),
  camera = new T.Camera();
let targets: T.WebGLRenderTarget[] = [],
  strip = 0,
  maps = 0,
  clock = 0,
  still = false;

/**
 * Paints one strip of the next map each frame, so a whole one takes an eighth of a second. The maps
 * start black, and the light fades in with the first one.
 */
function advance(renderer: T.WebGLRenderer) {
  const { uAuroraOld, uAuroraNew, uAuroraBlend } = auroraUniforms;
  if (!targets.length) {
    targets = [0, 1, 2].map(
      () => new T.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, generateMipmaps: false }),
    );
  }
  if (still && maps > 1) return;
  if (strip === 0) material.uniforms.uTime.value = clock;
  const target = targets[2],
    before = renderer.getRenderTarget(),
    clears = renderer.autoClear;
  target.scissorTest = true;
  target.scissor.set(0, (strip * SIZE) / STRIPS, SIZE, SIZE / STRIPS);
  renderer.autoClear = false;
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.setRenderTarget(before);
  renderer.autoClear = clears;
  strip++;
  if (strip === STRIPS) {
    // The finished map becomes the one to blend toward.
    targets = [targets[1], targets[2], targets[0]];
    strip = 0;
    maps++;
  }
  uAuroraOld.value = targets[0].texture;
  uAuroraNew.value = targets[1].texture;
  uAuroraBlend.value = strip / STRIPS;
}

/** Keeps the maps up to date while this mesh is on screen. */
export function paintAurora(sky: T.Mesh) {
  sky.onBeforeRender = (renderer) => advance(renderer as T.WebGLRenderer);
}
export function updateAurora(time: number, bass: number, reducedMotion: boolean) {
  still = reducedMotion;
  clock = time;
  auroraUniforms.uAuroraPower.value = reducedMotion ? 1 : 0.85 + 0.55 * bass;
}
