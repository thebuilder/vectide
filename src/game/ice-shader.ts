import { auroraGLSL } from './aurora';

/** The key light has no source in this sky, so it must not leave a bright spot on polished ice. */
export const noGlint = `#include <lights_fragment_end>
  reflectedLight.directSpecular*=.06;`;

/** Value noise in space. The first number is the value, the rest its slope. */
export const iceGLSL = `
  ${auroraGLSL}
  float iceHash(vec3 p) {
    p=fract(p*vec3(.1031,.1030,.0973)+.13);
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  vec4 iceNoise(vec3 p) {
    vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f),d=6.*f*(1.-f);
    float a=iceHash(i),b=iceHash(i+vec3(1.,0.,0.)),c=iceHash(i+vec3(0.,1.,0.)),e=iceHash(i+vec3(1.,1.,0.));
    float g=iceHash(i+vec3(0.,0.,1.)),h=iceHash(i+vec3(1.,0.,1.)),k=iceHash(i+vec3(0.,1.,1.)),l=iceHash(i+1.);
    float k1=b-a,k2=c-a,k3=g-a,k4=a-b-c+e,k5=a-c-g+k,k6=a-b-g+h,k7=-a+b+c-e+g-h-k+l;
    return vec4(a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z,
      d*vec3(k1+k4*u.y+k6*u.z+k7*u.y*u.z,k2+k5*u.z+k4*u.x+k7*u.z*u.x,k3+k6*u.x+k5*u.y+k7*u.x*u.y));
  }
  // Milky patches between clear ones.
  float iceClouds(vec3 p) {
    return smoothstep(.5,.78,iceNoise(p*vec3(.35,.8,.35)+11.).x);
  }
  // Flat bubbles with a bright rim, one over another in loose stacks.
  float iceGas(vec3 p) {
    vec3 at=p*vec3(1.3,3.6,1.3),cell=floor(at);
    float stack=iceHash(vec3(cell.x,floor(cell.y*.2),cell.z)),pick=iceHash(cell+3.);
    if(stack<.7||pick<.25) return 0.;
    vec3 off=fract(at)-.5+vec3(pick-.6,0.,stack-.85)*.35;
    float size=.16+.26*fract(pick*7.3),r=length(off.xz)/size,soft=max(fwidth(r),.08);
    float lens=1.-smoothstep(1.-soft,1.+soft,length(vec2(r,off.y/.2)));
    return lens*(.3+.7*smoothstep(.45,.95,r))*(.5+.5*fract(pick*13.));
  }
  float noise1(float x) {
    float i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
    return mix(iceHash(vec3(i,3.,7.)),iceHash(vec3(i+1.,3.,7.)),f);
  }
  // Fractures are nearly flat sheets. Each runs for a while, stops, and starts again elsewhere.
  float iceSheet(vec3 p, vec3 across, float gap, float width) {
    float at=dot(p,across)/gap+iceNoise(p*.13+across*9.).x*.62;
    float sheet=floor(at+.5),away=abs(at-sheet)*gap;
    float runs=iceNoise(p*.3+sheet*vec3(3.7,1.3,5.1)).x;
    float open=smoothstep(.56,.76,runs);
    float blur=max(fwidth(at)*gap,.001);
    return open*(1.-smoothstep(width*open,width*open+blur*1.5,away))*min(1.,width*2./blur);
  }
  float iceCracks(vec3 p, float width) {
    return max(iceSheet(p,normalize(vec3(.8,.35,.5)),6.3,width),
      max(iceSheet(p,normalize(vec3(-.55,.6,.6)),7.9,width),
        iceSheet(p,normalize(vec3(.2,.9,-.7)),9.1,width*.7)));
  }
`;
