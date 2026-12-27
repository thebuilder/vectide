import { courseStyle } from './course-style';
import * as T from 'three';
import type { MusicSpectrum, Spectrum } from './spectrum';
import type { Track } from './tracks';

/** A continuous trace beyond the outermost islands and buildings, rendered in one pass. */
export function createMusicVisuals(track: Track) {
  const radius = 1650;
  const geometry = new T.CylinderGeometry(radius, radius, 360, 2048, 1, true);
  geometry.translate(0, 175, 0);
  const uniforms = {
    uTime: { value: 0 },
    uBands: { value: new T.Vector3() },
    uBeat: { value: 0 },
    uWave: { value: new Float32Array(32) },
    uTint: { value: new T.Color(track.accent) },
    uEcho: { value: new T.Color(courseStyle(track.id).echo) },
  };
  let lastTime = 0;
  const group = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        uniform float uTime, uBeat, uWave[32];
        uniform vec3 uBands;
        varying vec2 vUv;
        varying vec3 vLines;
        void main(){
          vUv = uv;
          // All frequencies close at the cylinder seam. Each live trace
          // rides a slower swell so the silent title still has a silhouette.
          float a = uv.x * 6.2831853;
          float t = uTime * .38;
          float sampleAt = fract(uv.x * 12.) * 32.;
          int i = int(sampleAt);
          float wave = mix(uWave[i], uWave[(i+1)%32], fract(sampleAt));
          float swell = .5 + .26*sin(13.*a+t) + .16*sin(23.*a-1.6*t) + .08*cos(39.*a+t);
          float overtone = .5 + .28*cos(17.*a-t) + .22*sin(29.*a+t);
          float peak = swell*swell * (.36 + .22*uBands.x);
          float fine = .022*sin(73.*a+2.*t) + .016*sin(127.*a-t);
          vLines.x = .085 + peak + .07*overtone + fine + .15*wave + .05*uBeat;
          vLines.y = .07 + overtone*overtone*(.33 + .15*uBands.y) + .08*swell - .08*wave;
          vLines.z = .055 + .56*peak + .04*sin(44.*a-t) + .08*uBands.z;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        uniform vec3 uTint, uEcho, uBands;
        uniform float uBeat;
        varying vec2 vUv;
        varying vec3 vLines;
        void main() {
          float h = vUv.y;
          vec3 delta = h - vLines;
          vec3 px = abs(delta) / max(fwidth(delta),vec3(.001));
          vec3 line = 1.-smoothstep(vec3(.12),vec3(1.05),px);
          vec3 halo = exp(-abs(delta)*43.);
          float stripe = abs(fract(vUv.x*640.)-.5);
          float bars = 1.-smoothstep(.10,.29,stripe);
          float body = smoothstep(0.,.04,-delta.x) * (.04+bars*.15);
          float fade = smoothstep(.01,.13,h);
          vec3 tint = mix(uTint,uEcho,smoothstep(.15,.55,h)*.8);
          vec3 color = tint*(line.x*.85+halo.x*.28+body)*(.64+.36*uBands.x+.22*uBeat);
          color += uEcho*(line.y*.38+halo.y*.16+smoothstep(.0,.09,-delta.y)*.055);
          color += uTint*(line.z*.30+halo.z*.12);
          gl_FragColor = vec4(color,fade*.74);
        }`,
    }),
  );
  group.name = 'Music spectrum';
  return {
    group,
    update(time: number, bands: Spectrum, music?: MusicSpectrum, reducedMotion = false) {
      uniforms.uTime.value = reducedMotion ? 0 : time;
      if (reducedMotion) uniforms.uBands.value.setScalar(0);
      else uniforms.uBands.value.set(bands.low, bands.mid, bands.high);
      uniforms.uBeat.value = reducedMotion ? 0 : (music?.beatStrength ?? 0);
      const dt = T.MathUtils.clamp(time - lastTime, 0, 0.1);
      lastTime = time;
      const trace = uniforms.uWave.value;
      if (music && !reducedMotion) {
        const blend = 1 - Math.exp(-dt * 10);
        for (let i = 0; i < trace.length; i++) trace[i] += (music.waveform[i] - trace[i]) * blend;
      } else trace.fill(0);
    },
  };
}
