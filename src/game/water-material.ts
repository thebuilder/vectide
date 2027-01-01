import { MAX_SPLASHES, MAX_SWIMMERS, splashGLSL, Whitewater } from './whitewater';
import { courseStyle } from './course-style';
import { MAX_FLOATS, type Float } from './floats';
import * as T from 'three';
import { auroraGLSL, auroraUniforms } from './aurora';
import { flightTime, landingAhead, type Landing } from './aerial';
import type { Racer } from './physics';
import type { Track } from './tracks';
import { MusicWater, musicWaterGLSL } from './music-water';
import { FOAM_LIFE, SPOUT_TRAIL } from './waterspout';
import { MAX_WATER_PULSES, pulseGLSL, pulseUniformsGLSL } from './water-pulses';
import { waterGLSL, waterHeight, type WaterProfile } from './water';
import { sunDirection } from './sky';
import { currentWater, flowGLSL } from './current-water';
import { damWater } from './dam';
import { breakerGLSL, shoreGLSL } from './shore';

const MAX_HULLS = 12;

export function createWaterMaterial(
  track: Track,
  music = new MusicWater(),
  whitewater = new Whitewater(),
): T.ShaderMaterial {
  const field = track.shore;
  const cells = field ? field.width * field.height : 4,
    grid = new Float32Array(cells * 4),
    // Below the dam the same grid also carries lamplight and churned water.
    dam =
      field && courseStyle(track.id).showpieces.includes('dam')
        ? damWater(track, field)
        : undefined,
    // Where a current runs, these two numbers are its speed along x and z.
    flows = field && track.currents ? currentWater(track.currents, field) : undefined,
    extra = dam ?? flows;
  for (let i = 0; i < cells; i++) {
    grid[i * 4] = field ? field.distance[i] : 32;
    grid[i * 4 + 1] = field ? field.wall[i] : 0;
    if (extra) grid.set([extra[i * 2], extra[i * 2 + 1]], i * 4 + 2);
  }
  const shore = new T.DataTexture(
    grid,
    field?.width ?? 2,
    field?.height ?? 2,
    T.RGBAFormat,
    T.FloatType,
  );
  shore.needsUpdate = true;
  const style = courseStyle(track.id),
    aurora = style.showpieces.includes('aurora'),
    ice = style.docks === 'ice',
    spout = style.showpieces.includes('waterspout'),
    lit = !style.dark;
  const material = new T.ShaderMaterial({
    transparent: true,
    uniforms: {
      ...music.uniforms,
      uShore: { value: shore },
      uShoreBounds: {
        value: new T.Vector4(field?.x ?? 0, field?.z ?? 0, field?.width ?? 2, field?.height ?? 2),
      },
      uTime: { value: 0 },
      uHullCount: { value: 0 },
      uFloatCount: { value: 0 },
      uFloats: { value: Array.from({ length: MAX_FLOATS }, () => new T.Vector4()) },
      uSplashCount: whitewater.count,
      uSplash: { value: whitewater.points },
      uSwim: { value: whitewater.swimmers },
      uHull: { value: Array.from({ length: MAX_HULLS }, () => new T.Vector4()) },
      uHeading: { value: Array.from({ length: MAX_HULLS }, () => new T.Vector4()) },
      uShadowCount: { value: 0 },
      uShadow: { value: Array.from({ length: MAX_HULLS }, () => new T.Vector4()) },
      uLanding: { value: new T.Vector4() },
      uLandingColor: { value: new T.Vector3() },
      ...(spout
        ? { uSpout: { value: Array.from({ length: SPOUT_TRAIL }, () => new T.Vector3()) } }
        : {}),
      uPulseCount: { value: 0 },
      uPulses: { value: Array.from({ length: MAX_WATER_PULSES }, () => new T.Vector4()) },
      uPulseKinds: { value: new Float32Array(MAX_WATER_PULSES) },
      ...(aurora ? auroraUniforms : {}),
      uIntro: { value: 1 },
      uMusic: { value: new T.Vector3() },
      uAmplitude: { value: track.wave },
      sunDir: { value: sunDirection },
      sunTint: {
        value: new T.Color(lit ? style.sunlight : 0),
      },
      base: { value: new T.Color(track.water) },
      horizon: { value: new T.Color(track.horizon) },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uAmplitude;
      varying vec3 vWorld;
      varying vec2 vSlope;
      varying float vHeight;
      varying float vPulse;
      varying float vShore, vWall;
      varying vec2 vDam;
      ${waterGLSL(track)}
      ${pulseGLSL}
      ${shoreGLSL}
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        vPulse = pulseHeightAt(world.xz);
        vec2 shore = shoreAt(world.xz);
        vShore = shore.x;
        vWall = shore.y;
        vec2 cell = (world.xz-uShoreBounds.xy)/4.+.5;
        vec2 inside = step(vec2(0.),cell)*step(cell,uShoreBounds.zw);
        vDam = texture2D(uShore,cell/uShoreBounds.zw).ba*inside.x*inside.y;
        world.y = coastalHeight(heightAt(world.xz) * uAmplitude + vPulse, shore, world.xz);
        // Interpolate the broad swell for lighting only. Keep the actual
        // four-metre contact mesh identical to the CPU water surface.
        vec2 dx = vec2(2.,0.);
        vSlope = vec2(heightAt(world.xz+dx)-heightAt(world.xz-dx),
                      heightAt(world.xz+dx.yx)-heightAt(world.xz-dx.yx))
                 * (.25*uAmplitude*smoothstep(0.,24.,vShore));
        vWorld = world.xyz;
        vHeight = world.y;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      ${pulseUniformsGLSL}
      ${musicWaterGLSL}
      uniform float uIntro;
      uniform vec3 uMusic;
      ${spout ? `uniform vec3 uSpout[${SPOUT_TRAIL}];` : ''}
      uniform vec3 sunDir, sunTint;
      uniform int uHullCount, uFloatCount, uSplashCount;
      uniform vec4 uSplash[${MAX_SPLASHES}], uSwim[${MAX_SWIMMERS}];
      uniform vec4 uFloats[${MAX_FLOATS}];
      uniform vec4 uHull[${MAX_HULLS}], uHeading[${MAX_HULLS}];
      uniform int uShadowCount;
      uniform vec4 uShadow[${MAX_HULLS}], uLanding;
      uniform vec3 uLandingColor;
      uniform vec3 base;
      uniform vec3 horizon;
      uniform float uTime;
      uniform float uAmplitude;
      varying vec3 vWorld;
      varying vec2 vSlope;
      varying float vHeight;
      varying float vPulse;
      varying float vShore, vWall;
      varying vec2 vDam;
      ${seaHazeGLSL}
      ${breakerGLSL}
      ${aurora ? auroraGLSL : ''}
      vec2 gradient(vec2 p) {
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.xx+q.yz)*q.zy)*2.-1.;
      }
      float hash(vec2 p) {
        return .5+.5*gradient(p).x;
      }
      float noise(vec2 p) {
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
      }
      // Differentiate gradient noise to bend the reflection. The slope stays
      // continuous without flattening along the edges of every noise cell.
      vec2 rippleSlope(vec2 p) {
        vec2 cell=floor(p), f=fract(p);
        vec2 ga=gradient(cell), gb=gradient(cell+vec2(1.,0.));
        vec2 gc=gradient(cell+vec2(0.,1.)), gd=gradient(cell+1.);
        float a=dot(ga,f), b=dot(gb,f-vec2(1.,0.));
        float c=dot(gc,f-vec2(0.,1.)), d=dot(gd,f-1.);
        vec2 u=smoothstep(0.,1.,f);
        return mix(mix(ga,gb,u.x),mix(gc,gd,u.x),u.y)
             + 6.*f*(1.-f)*(vec2(b-a,c-a)+(a-b-c+d)*u.yx);
      }
      // Distance to the nearest wall between scattered cells, as in a raft of bubbles.
      float cellWall(vec2 p) {
        vec2 cell=floor(p),f=fract(p);
        float near=8.,next=8.;
        for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
          vec2 offset=vec2(x,y);
          vec2 away=offset+.5+.42*gradient(cell+offset)-f;
          float d=dot(away,away);
          next=min(next,max(near,d));
          near=min(near,d);
        }
        return sqrt(next)-sqrt(near);
      }
      void main() {
        // Never quite zero, or a pixel whose neighbors line up would turn into NaN.
        vec3 facet=normalize(cross(dFdx(vWorld),dFdy(vWorld))+vec3(0.,1e-12,0.));
        if(facet.y<0.) facet=-facet;
        vec3 viewDir=normalize(cameraPosition-vWorld);
        float distanceToCamera=length(cameraPosition-vWorld);
        float crest=clamp(vHeight/max(uAmplitude,.001)*.5+.5,0.,1.);
        float broadNoise=noise(vWorld.xz*.065+vec2(uTime*.035,-uTime*.08));
        float ripples=noise(vWorld.xz*.4+vec2(uTime*.17,uTime*.08));
        mat2 turn=mat2(.8,.6,-.6,.8);
        vec2 p=turn*vWorld.xz;
        vec2 slope=rippleSlope(p*vec2(.65,.39)+vec2(-.37,.11)*uTime+broadNoise);
        vec2 detail=rippleSlope(turn*p*2.7+vec2(.23,-.52)*uTime+ripples);
        float resolved=1.-smoothstep(.15,.85,length(fwidth(p)));
        slope=(slope*vec2(.055,.037)+detail*turn*.038*resolved)*turn;
        slope*=1.-smoothstep(35.,160.,distanceToCamera);
        // The finest ripples are only worth drawing where a pixel can hold them.
        float close=1.-smoothstep(.05,.3,length(fwidth(p)));
        if(close>0.) slope+=rippleSlope(p*vec2(7.4,5.2)+vec2(.9,-.6)*uTime+detail*.35)*.042*close*turn;
        float facetWeight=.13+.87*max(1.-smoothstep(3.,21.,vShore),smoothstep(.05,.4,abs(vPulse)))${dam ? '+.45*vDam.y' : ''};
        vec3 swell=mix(vec3(-vSlope.x,1.,-vSlope.y),facet,facetWeight);
        vec3 normal=normalize(swell-vec3(slope.x,0.,slope.y));
        vec3 ray=reflect(-viewDir,normal);
        float fresnel=pow(1.-clamp(dot(normal,viewDir),0.,1.),3.);
        vec3 deep=base*.52+vec3(.001,.009,.019);
        float shoal=(1.-smoothstep(0.,18.,vShore))*(.55+.45*broadNoise);
        vec3 color=mix(deep,vec3(.004,.158,.17),crest*.44+shoal*.48);
        color*=.82+.37*broadNoise+1.25*normal.x;
        vec3 reflection=mix(horizon*.62,${style.day ? 'vec3(.012,.12,.17)' : 'vec3(.018,.056,.117)'},smoothstep(.015,.38,ray.y));
        ${aurora ? 'reflection+=auroraLight(normalize(vec3(ray.x,abs(ray.y)+.02,ray.z)))*.95;' : ''}
        color=mix(color,reflection,.15+.58*fresnel);
        color+=vec3(.025,.092,.098)*smoothstep(.06,.17,slope.y+.48*slope.x)*(.4+.6*crest);
        ${
          lit
            ? `// Low sun shines through the thin upper part of waves standing between it and the camera.
        float through=pow(max(0.,dot(-viewDir.xz,normalize(sunDir.xz))),3.)*smoothstep(.5,1.05,crest);
        color+=mix(vec3(.01,.13,.115),sunTint*.12,.3)*through*(1.-fresnel);`
            : ''
        }
        float light=clamp(dot(ray,sunDir),0.,1.);
        float specular=smoothstep(.991,.999,light);
        color+=sunTint*(.28*pow(light,38.)+1.12*specular)*(.3+.7*fresnel);
        // High, wind-blown crests pick up thin, broken whitecaps.
        float breaking=max(smoothstep(.78,1.15,vHeight/max(uAmplitude,.001)),smoothstep(.3,1.8,vPulse));
        float foam=breaking*smoothstep(.48,.74,broadNoise*.48+ripples*.52+slope.x);
        color=mix(color,vec3(.18,.50,.48),foam*.49);
        // Foam near land. Breakers on beaches, slop against dock walls.
        if(vShore>-.3 && vShore<21.) {
          float grain=noise(vWorld.xz*2.8+vec2(uTime*.16,0.))*.55+noise(vWorld.xz*7.7)*.45;
          float bubbles=cellWall(p*vec2(1.5,1.9)+grain*1.6);
          float patches=noise(vWorld.xz*.11+vec2(uTime*.05,-uTime*.03));
          // Which crest this is, and how long ago it passed here, both counted in wavelengths.
          float crests=(breakerPhase(vWorld.xz,vShore)+(patches-.5)*2.6)/6.2832-.25;
          float number=floor(crests),since=crests-number;
          // Every crest breaks along its own stretches of the shore, some hard and some not at all.
          float strength=smoothstep(.34,.66,noise(vWorld.xz*.055+number*vec2(7.31,3.17)))*breakerSet(vWorld.xz);
          float shallow=1.-smoothstep(9.,17.,vShore);
          float front=smoothstep(.93,1.,since)+1.-smoothstep(0.,.07,since);
          // It leaves a sheet of bubbles that opens into lace while the water draws back.
          float trail=exp(-since*3.6);
          float sheet=(1.-smoothstep(.1+.32*trail,.2+.42*trail,bubbles))*trail;
          float surf=strength*shallow*(front*.7*smoothstep(.4,.62,grain)+sheet*.62*smoothstep(.3,.6,grain+trail*.2));
          // The last of each wave runs up the beach, stops, and slides back down.
          float arrival=fract((breakerPhase(vWorld.xz,1.)+(patches-.5)*2.6)/6.2832-.25);
          float reach=(.7+2.6*smoothstep(0.,.22,arrival)*(1.-smoothstep(.3,1.,arrival)))*(.55+.75*patches);
          float edge=1.-smoothstep(0.,.55,abs(vShore-reach));
          float wash=(1.-smoothstep(reach-.4,reach+.1,vShore))*.3*(1.-smoothstep(.08,.45,bubbles))+edge*.5*smoothstep(.38,.6,grain);
          // Water slaps along a wall in separate places. Loose foam collects there and stays.
          float slap=smoothstep(.45,.75,noise(vWorld.xz*.21+vec2(uTime*.37,-uTime*.29)));
          float lip=(1.-smoothstep(.2,1.1+1.7*slap,vShore+grain*.7))*(.25+.6*slap)*smoothstep(.36,.62,grain);
          float loose=(1.-smoothstep(1.,6.,vShore))*smoothstep(.55,.8,patches)*(1.-smoothstep(.06,.3,bubbles))*.35;
          float cover=smoothstep(-.3,.25,vShore)*mix(max(surf,wash),max(lip,loose),vWall);
          color=mix(color,vec3(.36,.64,.56),min(.8,cover));
        }
        ${
          ice
            ? `// The foot of a floe reaches out below the surface and glows through the water.
        float foot=exp(-max(vShore,0.)*.42)*smoothstep(-.6,.2,vShore);
        color=mix(color,vec3(.02,.42,.47)*(.75+.5*broadNoise),foot*.62*(1.-fresnel*.6));`
            : ''
        }
        // Drifting foam left behind by breaking crests. It gathers in loose windrows, holds
        // together as a web of bubbles in the middle and thins to threads at the edges.
        if(distanceToCamera<140.){
          vec2 lane=p+vec2(uTime*.22,uTime*.05);
          float gather=noise(lane*vec2(.022,.055)+7.3)*.62+noise(lane*vec2(.075,.15)+2.1)*.38;
          float density=smoothstep(.55,.88,gather+.14*(crest-.5));
          if(density>0.){
            vec2 web=lane*vec2(1.05,1.5)+vec2(noise(lane*.7),noise(lane*.7+19.))*2.2
                    +vec2(noise(lane*2.9+5.),noise(lane*2.9+31.))*.75;
            float tear=noise(lane*1.7+4.)*.6+noise(lane*4.6)*.4;
            float hold=density*smoothstep(.36,.74,tear+density*.2);
            float lace=1.-smoothstep(hold*.2,.03+hold*.5,cellWall(web)+.1*(ripples-.5));
            float grain=(.5+.5*noise(lane*9.))*smoothstep(0.,.35,hold);
            // Threads narrower than a pixel become an even tint instead of shimmering.
            float fine=1.-smoothstep(.25,1.1,length(fwidth(web)));
            float cover=mix(density*.3,lace*grain,fine)*smoothstep(0.,.5,density)*(1.-smoothstep(70.,140.,distanceToCamera));
            color=mix(color,vec3(.21,.43,.44)+sunTint*.05,cover*.56);
          }
        }
        ${flows ? flowGLSL : churnGLSL}
        ${spout ? spoutGLSL : ''}
        color=mix(color,seaHaze(horizon,distanceToCamera),1.-exp(-distanceToCamera*.0008));
        // Music gently catches the existing sun glints and breaking foam, leaving the sea's color steady.
        float nearField=1.-smoothstep(65.,135.,distanceToCamera);
        if(nearField>0.) {
          float detail=crestDetail(vWorld.xz);
          color+=vec3(.035,.055,.05)*uMusicGlint*specular*detail*nearField;
          color+=vec3(.009,.015,.012)*uMusicGlint*foam*nearField;
        }
        // Weapon light lands on the ocean's displaced facets, including crests and troughs.
        for(int i=0;i<${MAX_WATER_PULSES};i++) {
          if(i>=uPulseCount) break;
          float kind=uPulseKinds[i];
          if(kind>4.5) continue;
          vec4 effect=uPulses[i];
          vec2 offset=vWorld.xz-effect.xy;
          if(dot(offset,offset)>900.) continue;
          float distance=length(offset);
          float age=effect.w;
          float glow=0.;
          vec3 tint=vec3(1.8,.012,.035);
          if(kind<3.5) {
            bool mine=kind>2.5;
            float deploy=smoothstep(0.,.55,age);
            float radius=mine?mix(2.,7.,deploy):5.5;
            float halo=1.-smoothstep(0.,radius,distance);
            float core=1.-smoothstep(0.,1.8,distance);
            float power=mine ? .38+uMusic.x*1.35 : 1.;
            float fade=mine ? deploy*(1.-smoothstep(16.,18.,age)) : 1.;
            glow=(halo*halo*.75+core*.8)*power*fade;
          } else if(age>=0. && age<1.1) {
            float flash=(1.-smoothstep(0.,.32,age))*(1.-smoothstep(0.,12.,distance));
            float ring=(1.-smoothstep(.4,2.8,abs(distance-age*23.)))*(1.-smoothstep(.35,1.1,age));
            glow=flash*1.1+ring*.32;
            tint=vec3(1.7,.3,.06);
          }
          color+=tint*glow*(.65+normal.y*.35);
        }
        // How clearly the sea shows what is below it here.
        float clear=0.;
        // Local waterline, evaluated on the wave itself so it follows the
        // banked hull and disappears as each part of the keel clears a crest.
        if(distanceToCamera < 55.){
          for(int i=0;i<${MAX_HULLS};i++){
            if(i>=uHullCount) break;
            vec3 delta = vWorld-uHull[i].xyz;
            float sunk = smoothstep(.55,1.5,delta.y);
            if(dot(delta.xz,delta.xz)>mix(8.,60.,sunk)) continue;
            vec4 axis = uHeading[i];
            float along = dot(delta.xz,axis.xy);
            float across = dot(delta.xz,vec2(axis.y,-axis.x));
            if(sunk>0.){
              // A diving craft shows through a window of smooth water, with the air it
              // took down boiling up around the edges and behind it.
              vec2 window=vec2(across/1.5,(along+.1)/2.5);
              vec2 plume=vec2(across/(1.05-along*.13),(along+2.5)/2.7);
              float open=exp(-dot(window,window));
              float rise=exp(-dot(plume,plume));
              vec2 drift=vWorld.xz+vec2(noise(vWorld.xz*.9+uTime),noise(vWorld.xz*.9-uTime))*.8;
              float froth=noise(drift*2.3)*.5+noise(drift*6.1-uTime*1.1)*.3+noise(drift*15.)*.2;
              float boil=smoothstep(.52,.86,froth+rise*.5-open*.3-.12)*smoothstep(.1,.5,rise);
              color=mix(color,vec3(.02,.2,.22),open*sunk*.4);
              color=mix(color,vec3(.36,.68,.69),boil*sunk*(.45+.4*froth));
              clear=max(clear,open*sunk*(1.-boil*.7));
            }
            float level = delta.y - along*axis.z - across*axis.w;
            float bow = smoothstep(.1,1.8,along);
            float wet = smoothstep(-.51,-.27,level-bow*.38)*(1.-smoothstep(.06,.43,level));
            float contact=wet*(1.-smoothstep(27.,55.,distanceToCamera));
            // At rest the hull only shades the water directly beneath it.
            vec2 offset=vec2(across/.78,(along+.23)/1.48);
            color *= 1.-.39*contact*exp(-dot(offset,offset));
            // Under power, two short fans peel away from the chines.
            // Fade along the hull so the fans never join across the stern.
            float drive=smoothstep(.14,.94,uHull[i].w);
            if(drive>0. && contact>0.){
              float beam=.61-.5*bow-.14*smoothstep(.15,.43,-level);
              float spread=smoothstep(0.,2.55,1.15-along);
              float distanceOut=abs(across)-beam-spread*.21;
              float fan=1.-smoothstep(.0,.11+.32*spread,abs(distanceOut));
              float taper=smoothstep(-1.68,-.85,along)*(1.-smoothstep(.55,1.4,along));
              float bubbles=noise(vWorld.xz*13.+uTime*.6)*.6+noise(vWorld.xz*31.)*.4;
              float froth=contact*drive*taper*fan*smoothstep(.31,.77,bubbles);
              color=mix(color,vec3(.32,.65,.66),froth*.76);
            }
          }
        }
        // Foam collects around each moored float and breaks up as it spreads.
        if(distanceToCamera < 170.){
          for(int i=0;i<${MAX_FLOATS};i++){
            if(i>=uFloatCount) break;
            vec2 offset=vWorld.xz-uFloats[i].xy;
            float away=length(offset), stir=uFloats[i].z;
            if(away>6.5) continue;
            float detail=1.-smoothstep(60.,170.,distanceToCamera);
            vec2 swirl=vWorld.xz+vec2(noise(vWorld.xz*.8+uTime*.35),noise(vWorld.xz*.8-uTime*.3))*1.3;
            float froth=noise(swirl*1.9)*.5+noise(swirl*4.7+uTime*.4)*.3+noise(swirl*11.)*.2;
            float collar=1.-smoothstep(1.2,2.3+stir*1.1,away);
            float skirt=(1.-smoothstep(1.6,4.+stir*2.4,away))*(.5+stir*.5);
            float foam=max(smoothstep(.3,.62,froth+collar*.45-.2)*collar,smoothstep(.55,.8,froth+skirt*.3)*skirt);
            color*=1.-.3*(1.-smoothstep(.8,2.3,away));
            color=mix(color,vec3(.38,.7,.71),foam*(.72+.2*stir)*detail);
          }
        }
        ${splashGLSL}
        // Airborne craft darken the sea below them, softer and wider with height.
        for(int i=0;i<${MAX_HULLS};i++){
          if(i>=uShadowCount) break;
          vec2 offset=vWorld.xz-uShadow[i].xy;
          if(dot(offset,offset)>40.) continue;
          float height=uShadow[i].z;
          vec2 axis=vec2(sin(uShadow[i].w),cos(uShadow[i].w));
          vec2 local=vec2(dot(offset,vec2(axis.y,-axis.x))/(.75+height*.07),dot(offset,axis)/(1.75+height*.07));
          color*=1.-(.72-.34*smoothstep(1.,9.,height))*exp(-dot(local,local));
        }
        // Where the local rider comes down. The ring closes as the moment gets nearer.
        if(uLanding.w>0.){
          float away=length(vWorld.xz-uLanding.xy);
          float wide=.16+.2*uLanding.z;
          float ring=1.-smoothstep(wide*.6,wide,abs(away-2.-uLanding.z*3.));
          color=mix(color,uLandingColor,ring*uLanding.w*.9);
        }
        // The grid uses the same world-space cells and displaced vertices as the ocean.
        if(uIntro<1.){
          vec2 cell=vWorld.xz/4.;
          vec2 edge=abs(fract(cell-.5)-.5)/max(fwidth(cell),vec2(.0001));
          float grid=1.-smoothstep(.45,1.3,min(edge.x,edge.y));
          float distanceFade=1.-smoothstep(120.,650.,distanceToCamera);
          float sheet=smoothstep(0.,.18,uIntro);
          float fill=smoothstep(.25,.7,uIntro-distanceToCamera*.0002);
          vec3 wire=mix(vec3(.003,.009,.017),vec3(.09,.56,.44),grid*distanceFade*sheet*.65);
          color=mix(wire,color,fill);
        }
        // A faint view of nearby submerged hulls and wildlife keeps the waterline readable.
        float opacity=mix(.86+fresnel*.1,1.,smoothstep(20.,85.,distanceToCamera));
        opacity=mix(opacity,.34,clear);
        gl_FragColor=vec4(color,uIntro<.99 ? 1. : opacity);
      }`,
  });
  material.addEventListener('dispose', () => shore.dispose());
  return material;
}

/** The sea boils in a turning ring at the foot of the waterspout, and foam marks where it went. */
const spoutGLSL = `
        {
          vec2 offset=vWorld.xz-uSpout[0].xy;
          float away=length(offset), foot=1.-smoothstep(8.,38.+7.*(noise(offset*.09+uTime*.25)-.5)*2.,away), wake=0.;
          for(int i=0;i<${SPOUT_TRAIL - 1};i++){
            vec2 leg=uSpout[i+1].xy-uSpout[i].xy, reach=vWorld.xz-uSpout[i].xy;
            float t=clamp(dot(reach,leg)/max(.01,dot(leg,leg)),0.,1.);
            float age=mix(uSpout[i].z,uSpout[i+1].z,t);
            float side=length(reach-leg*t);
            wake=max(wake,(1.-smoothstep(5.+age*.7,15.+age*1.2,side))*(1.-smoothstep(1.,${FOAM_LIFE.toFixed(1)},age)));
          }
          float churned=max(foot,wake*.85);
          if(churned>.01){
            // The ring turns with the spray above it, in arms that trail outward.
            float turn=1.7*log(away+4.)-uTime*.95;
            vec2 spun=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*offset;
            float ring=smoothstep(.1,.6,foot);
            vec2 q=mix(vWorld.xz+vec2(uTime*.5,-uTime*.3),spun,ring);
            q+=vec2(noise(q*.35+uTime*.5),noise(q*.35-uTime*.45))*2.4;
            float grain=noise(q*1.2+uTime*.4)*.55+noise(q*3.7)*.45;
            float raft=noise(q*.15+3.)*.6+noise(q*.4)*.4;
            float arms=.5+.5*sin(3.*atan(spun.y,spun.x)+raft*3.);
            float thick=churned*mix(1.1,.72,ring)+(raft-.5)*1.5+(arms-.5)*.95*ring+(crest-.5)*.4-.16;
            float lace=1.-smoothstep(.04+.5*thick,.12+.62*thick,cellWall(q*1.05+grain*1.5));
            float cover=smoothstep(0.,.3,thick)*max(lace,smoothstep(.5,.95,thick+grain*.35));
            cover*=smoothstep(.02,.25,churned);
            color=mix(color,vec3(.03,.17,.22),smoothstep(.1,.8,churned)*.5);
            color=mix(color,mix(vec3(.19,.36,.41),vec3(.45,.6,.64),grain*.7+.3*crest),cover*(.5+.4*churned));
          }
        }`;

/** Churned water below the dam, and its lamps on the surface. */
const churnGLSL = `
        if(vDam.y>.01) {
          // Under the falls and over the turbine outlets the water boils white. Further out the
          // foam drifts away in rafts, thick on the crests and torn open into bubbles between them.
          vec2 drift=vWorld.xz-vec2(0.,uTime*1.5);
          vec2 churn=drift+vec2(noise(vWorld.xz*.35+uTime*.5),noise(vWorld.xz*.35-uTime*.45))*2.6;
          float grain=noise(churn*1.3+uTime*.5)*.55+noise(churn*4.1)*.45;
          float raft=noise(churn*.16+3.)*.6+noise(churn*.42)*.4;
          float thick=vDam.y*1.05+(raft-.5)*1.5+(crest-.5)*.55-.12;
          float lace=1.-smoothstep(.04+.5*thick,.12+.62*thick,cellWall(churn*1.15+grain*1.5));
          float cover=smoothstep(0.,.3,thick)*max(lace,smoothstep(.5,.95,thick+grain*.35));
          cover*=smoothstep(.02,.2,vDam.y);
          color=mix(color,vec3(.03,.24,.25),smoothstep(.1,.7,vDam.y)*.55);
          color=mix(color,mix(vec3(.25,.47,.49),vec3(.47,.66,.67),grain*.7+.3*crest),cover*(.55+.35*vDam.y));
        }
        if(vDam.x>.01) {
          float shine=.5+.5*noise(vWorld.xz*vec2(1.1,1.1)+vec2(uTime*.6,-uTime*.45));
          color+=vec3(1.,.5,.17)*vDam.x*(.1+.42*pow(shine,3.)*(.4+.6*normal.y))*(.7+.6*fresnel);
        }`;

/** Sea color at the horizon, shared by the detailed patch and the plane beyond it. */
export const seaHazeGLSL = `
  vec3 seaHaze(vec3 horizon, float away) {
    return horizon*mix(.23,.62,smoothstep(300.,2600.,away));
  }`;

export function createFarWaterMaterial(track: Track): T.ShaderMaterial {
  return new T.ShaderMaterial({
    uniforms: {
      base: { value: new T.Color(track.water) },
      horizon: { value: new T.Color(track.horizon) },
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world=modelMatrix*vec4(position,1.);
        vWorld=world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform vec3 base, horizon;
      varying vec3 vWorld;
      ${seaHazeGLSL}
      void main() {
        float away=length(cameraPosition-vWorld);
        vec3 near=mix(base*.52,horizon*.62,.5);
        gl_FragColor=vec4(mix(near,seaHaze(horizon,away),1.-exp(-away*.0008)),1.);
      }`,
  });
}

/** The ring tells how the stunt would land if the rider let go now. */
const RING: Record<Landing | 'easy', [number, number, number]> = {
  easy: [0.3, 0.5, 0.48],
  perfect: [0.01, 0.8, 0.16],
  clean: [1, 0.62, 0.05],
  sloppy: [0.9, 0.2, 0.04],
  crash: [0.7, 0.03, 0.06],
};
/** Shadows for every airborne craft, plus a touchdown ring while the local rider has a stunt armed. */
export function updateFlightShadows(
  material: T.ShaderMaterial,
  racers: readonly Racer[],
  local: Racer,
  surface: WaterProfile,
  time: number,
) {
  const { uShadow, uShadowCount, uLanding, uLandingColor } = material.uniforms;
  let count = 0;
  uLanding.value.w = 0;
  for (const r of racers) {
    if (count === MAX_HULLS) break;
    if (r.onRamp || r.wet > 0) continue;
    const height = r.y - waterHeight(r.x, r.z, time, surface);
    if (height < 0.4 || height > 25) continue;
    uShadow.value[count++].set(r.x, r.z, height, r.yaw + r.air.yaw);
    if (r.id === local.id && r.air.armed) {
      uLandingColor.value.set(...RING[landingAhead(r) ?? 'easy']);
      const left = Math.min(2, flightTime(r, time, surface));
      uLanding.value.set(
        r.x + r.vx * left,
        r.z + r.vz * left,
        left,
        T.MathUtils.smoothstep(r.body.airtime, 0.35, 0.6) *
          T.MathUtils.smoothstep(height, 0.5, 1.4),
      );
    }
  }
  uShadowCount.value = count;
}

export function updateWaterPulses(material: T.ShaderMaterial, profile: WaterProfile, time: number) {
  const pulses = (profile.pulses ?? []).slice(0, MAX_WATER_PULSES);
  material.uniforms.uPulseCount.value = pulses.length;
  pulses.forEach((p, i) => {
    material.uniforms.uPulses.value[i].set(
      p.x,
      p.z,
      p.yaw,
      p.age + time - (profile.pulseTime ?? time),
    );
    material.uniforms.uPulseKinds.value[i] = p.kind;
  });
}

export function updateFloatFoam(material: T.ShaderMaterial, floats: readonly Float[]) {
  const { uFloats, uFloatCount } = material.uniforms;
  const count = Math.min(MAX_FLOATS, floats.length);
  for (let i = 0; i < count; i++) {
    const { x, z, dx, dz, stir } = floats[i];
    uFloats.value[i].set(x + dx, z + dz, stir, 0);
  }
  uFloatCount.value = count;
}

export function updateHullContacts(material: T.ShaderMaterial, racers: readonly Racer[]) {
  const { uHull, uHeading, uHullCount } = material.uniforms;
  let count = 0;
  for (const r of racers) {
    if (r.onRamp || r.wet === 0) continue;
    const yaw = r.yaw + r.air.yaw;
    uHull.value[count].set(r.x, r.y, r.z, Math.min(1, Math.hypot(r.vx, r.vz) / 22));
    uHeading.value[count].set(
      Math.sin(yaw),
      Math.cos(yaw),
      Math.sin(r.pitch + r.air.pitch),
      Math.sin(r.roll),
    );
    if (++count === MAX_HULLS) break;
  }
  uHullCount.value = count;
}
