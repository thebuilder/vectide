import * as T from 'three';

export const MAX_SPLASHES = 10;
export const MAX_SWIMMERS = 4;
/** Seconds until the foam of a splash has broken up. */
export const SPLASH_LIFE = 5;

/** Foam that animals leave on the sea. The water shader draws it, so it rides the waves. */
export class Whitewater {
  /** Place, age in seconds and size, where 1 is a dolphin. */
  readonly points: T.Vector4[] = Array.from({ length: MAX_SPLASHES }, () => new T.Vector4());
  readonly count = { value: 0 };
  /** Place, heading, and how hard a fin or back cuts the surface: 0 not at all, 1 a dolphin. */
  readonly swimmers: T.Vector4[] = Array.from(
    { length: MAX_SWIMMERS },
    () => new T.Vector4(0, 0, 0, 0),
  );
  private splashes: { x: number; z: number; size: number; time: number }[] = [];
  private time = 0;
  add(x: number, z: number, size: number) {
    this.splashes.unshift({ x, z, size, time: this.time });
    this.splashes.length = Math.min(this.splashes.length, MAX_SPLASHES);
  }
  update(time: number) {
    // A new race starts with clean water.
    if (time < this.time) this.splashes = [];
    this.time = time;
    this.splashes = this.splashes.filter((s) => time - s.time < SPLASH_LIFE);
    this.splashes.forEach((s, i) => this.points[i].set(s.x, s.z, time - s.time, s.size));
    this.count.value = this.splashes.length;
  }
}

export const splashGLSL = `
        for(int i=0;i<${MAX_SWIMMERS};i++){
          float size=uSwim[i].w;
          if(size<.05) continue;
          vec2 offset=vWorld.xz-uSwim[i].xy, way=vec2(sin(uSwim[i].z),cos(uSwim[i].z));
          float behind=-dot(offset,way)/size, side=abs(dot(offset,vec2(way.y,-way.x)))/size;
          if(behind<-.6||behind>11.||side>5.) continue;
          float grain=noise(vWorld.xz*2.6)*.6+noise(vWorld.xz*7.+uTime)*.4;
          float fade=smoothstep(-.5,.3,behind)*(1.-smoothstep(1.5,10.,behind));
          // Two arms spread from the fin, with torn foam between them close behind it.
          float arm=1.-smoothstep(.05,.2+.05*behind,abs(side-.18-max(0.,behind)*.3+(grain-.5)*.3));
          float trail=(1.-smoothstep(.1,.55+.1*behind,side))*(1.-smoothstep(.5,6.,behind));
          float foam=max(arm*smoothstep(.3,.6,grain+.1),trail*smoothstep(.35,.62,grain+.12))*fade;
          color=mix(color,vec3(.42,.71,.73),foam*.66*min(1.,size*1.4));
        }
        for(int i=0;i<${MAX_SPLASHES};i++){
          if(i>=uSplashCount) break;
          vec2 offset=vWorld.xz-uSplash[i].xy;
          float away=length(offset), age=uSplash[i].z, size=sqrt(uSplash[i].w);
          float reach=size*(1.3+1.7*(1.-exp(-age*1.1)));
          if(away>reach+4.*size*age+2.) continue;
          float left=1.-smoothstep(.25,1.,age/${SPLASH_LIFE.toFixed(1)});
          vec2 q=vWorld.xz+vec2(noise(vWorld.xz*.9+uTime*.4),noise(vWorld.xz*.9-uTime*.35))*1.2;
          float grain=noise(q*1.7)*.55+noise(q*4.9)*.45;
          float thick=(1.-smoothstep(.25,1.15,away/reach+(grain-.5)*.8))*left;
          // The patch tears open into bubbles as it spreads.
          float lace=1.-smoothstep(.05+.6*thick,.14+.7*thick,cellWall(q*1.7+grain));
          float cover=smoothstep(0.,.25,thick)*max(lace,smoothstep(.8,1.15,thick+grain*.3));
          float ring=(1.-smoothstep(.0,.35+.2*age,abs(away-size*(1.+3.4*age))))*exp(-age*1.7);
          color=mix(color,vec3(.45,.74,.76),max(cover*.72,ring*.3*grain));
        }`;
