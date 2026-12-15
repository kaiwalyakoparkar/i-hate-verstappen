import * as T from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

// Planar reflection projected onto the track ribbon. Surface noise breaks up
// the image and controls the depth of the water film between wheel tracks.
export function wetFilm(geometry: T.BufferGeometry, grain: T.Texture) {
  const geo = geometry.clone().rotateX(Math.PI / 2);
  const sheet = new Reflector(geo, {
    textureWidth: 768,
    textureHeight: 432,
    multisample: 0,
    clipBias: 0.00035,
    shader: {
      name: "Asphalt film",
      uniforms: {
        color: { value: null },
        textureMatrix: { value: null },
        tDiffuse: { value: null },
        grain: { value: null },
      },
      vertexShader: `
 uniform mat4 textureMatrix;
 varying vec4 projected;
 varying vec2 roadUV;
 varying vec3 viewRay;
 void main(){
 projected=textureMatrix*vec4(position,1.);
 roadUV=uv;
 viewRay=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
      fragmentShader: `
 uniform sampler2D tDiffuse,grain;
 varying vec4 projected;
 varying vec2 roadUV;
 varying vec3 viewRay;
 void main(){
 vec2 q=projected.xy/projected.w;
 float aggregate=texture2D(grain,roadUV*vec2(2.,1.)).r;
 float channel=texture2D(grain,roadUV*.311+vec2(.17,.21)).r;
 float film=smoothstep(.056,.19,channel+aggregate*.18);
 float incidence=abs(normalize(viewRay).y);
 float fresnel=.095+.56*pow(1.-incidence,4.);
 float grainY=aggregate-.14;
 q+=vec2(grainY*.008,(grainY+.4*(channel-.14))*.089)*(1.25-film);
 vec2 spread=vec2(.0007,.004)*(1.4-film);
 vec3 radiance=texture2D(tDiffuse,q).rgb*.36;
 radiance+=(texture2D(tDiffuse,q+spread).rgb+texture2D(tDiffuse,q-spread).rgb)*.22;
 radiance+=(texture2D(tDiffuse,q+2.8*spread).rgb+texture2D(tDiffuse,q-2.8*spread).rgb)*.1;
 gl_FragColor=vec4(radiance,(.28+.72*film)*fresnel*(1.-smoothstep(85.,240.,length(viewRay))));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
    },
  });
  sheet.rotation.x = -Math.PI / 2;
  sheet.position.y = 0.002;
  const mat = sheet.material as T.ShaderMaterial;
  mat.uniforms.grain.value = grain;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  sheet.renderOrder = -2;
  return sheet;
}

const vertex = `varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const fragment = `
varying vec2 st;
uniform sampler2D frame,depthTex,glow;
uniform vec2 px,solar;
uniform float seconds,motion,wet,sunStrength,night;
float depthAt(vec2 p){float d=texture2D(depthTex,p).r;return .045/(1.-d*.999975);}
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
vec2 bead(vec2 uv,float scale,float rate){
 vec2 grid=uv*scale;
 vec2 id=floor(grid);
 float seed=hash(id);
 float age=fract(seed+seconds*rate);
 vec2 delta=fract(grid)-.5-vec2(hash(id+15.)-.5,age-.5)*.65;
 delta.y*=.84;
 float size=.033+seed*.12;
 return delta*(1.-smoothstep(size*.68,size,length(delta)))*sin(age*3.14159)*step(.52,seed);
}
void main(){
 vec2 uv=st;
 vec2 centre=uv-.5;
 float aspect=px.y/px.x;
 if(wet>.5){
  vec2 coord=vec2(uv.x*aspect,uv.y);
  vec2 water=bead(coord,12.,.21+motion*.19)+bead(coord+3.7,26.,.14);
  uv-=water*.076;
 }
 float z=depthAt(uv);
 vec3 c=texture2D(frame,uv).rgb;
 // Approximate shutter travel for the environment. The camera car stays sharp.
 vec2 travel=(uv-vec2(.5,.55))*motion*min(.035,.36/max(z,1.))*smoothstep(5.,9.,z);
 if(length(travel)>px.x){
  for(int i=1;i<=4;i++){
   float f=float(i)*.125;
   c+=texture2D(frame,uv+travel*f).rgb+texture2D(frame,uv-travel*f).rgb;
  }
  c/=9.;
 }
 // Depth discontinuities darken recessed surfaces, with a distance cutoff
 // to avoid a black outline against the sky.
 float occlusion=0.;
 if(z<45.){
   vec2 radius=px*clamp(90./z,2.,18.);
   for(int i=0;i<8;i++){
    float a=float(i)*2.39996;
    float diff=z-depthAt(uv+vec2(cos(a),sin(a))*radius*(.3+.09*float(i)));
    occlusion+=smoothstep(.018,.11,diff)*(1.-smoothstep(.14,.9,diff));
   }
   c*=1.-.059*occlusion;
 }
 vec3 scatter=texture2D(glow,uv).rgb;
 vec2 spread=px*10.;
 scatter+=(texture2D(glow,uv+spread).rgb+texture2D(glow,uv-spread).rgb+texture2D(glow,uv+vec2(spread.x,-spread.y)).rgb+texture2D(glow,uv-vec2(spread.x,-spread.y)).rgb)*.42;
 c+=scatter*(.046+night*.073);
 if(sunStrength>.01){
  float dist=length((solar-uv)*vec2(aspect,1.));
  float visible=smoothstep(320.,500.,depthAt(clamp(solar,vec2(.001),vec2(.999))));
  c+=vec3(1.,.68,.33)*sunStrength*visible*(.014/(dist+.048)+.13*exp(-dist*dist*17.));
 }
 c*=1.-.27*dot(centre,centre);
 c=mix(c,c*vec3(.948,1.,1.065),.32/(1.+dot(c,vec3(1.))));
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor.rgb+=(hash(gl_FragCoord.xy+floor(seconds*22.))-.5)*.007;
}`;
export function optics(renderer: T.WebGLRenderer) {
  const enabled = renderer.extensions.has("EXT_color_buffer_float");
  const buffer = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples: 2,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  });
  const light = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthBuffer: false,
  });
  const size = new T.Vector2();
  const screen = new T.Scene(),
    view = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const params = {
    frame: { value: buffer.texture },
    depthTex: { value: buffer.depthTexture },
    glow: { value: light.texture },
    px: { value: new T.Vector2() },
    seconds: { value: 0 },
    solar: { value: new T.Vector2() },
    sunStrength: { value: 0 },
    night: { value: 0 },
    motion: { value: 0 },
    wet: { value: 0 },
  };
  const grade = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: params,
    depthTest: false,
    depthWrite: false,
  });
  const extract = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: `
 varying vec2 st;uniform sampler2D frame;uniform vec2 px;
 void main(){
 vec3 result=vec3(0.);
 for(int i=0;i<12;i++){
 float a=float(i)*2.4;
 vec3 c=texture2D(frame,st+vec2(cos(a),sin(a))*px*(.6+float(i)*.86)).rgb;
 result+=min(max(c-.88,0.),vec3(7.));
 }
 gl_FragColor=vec4(result/12.,1.);
 }`,
    uniforms: { frame: params.frame, px: params.px },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), grade);
  quad.frustumCulled = false;
  screen.add(quad);
  const source = new T.Vector3();
  return (
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    time: number,
    speed: number,
    wet: boolean,
    sky: string,
    sun: T.Vector3,
    quality: string,
  ) => {
    if (!enabled || quality === "Mobile" || renderer.getScissorTest()) {
      renderer.render(scene, camera);
      return;
    }
    renderer.getDrawingBufferSize(size);
    buffer.setSize(size.x, size.y);
    light.setSize(Math.ceil(size.x / 5), Math.ceil(size.y / 5));
    params.px.value.set(1 / size.x, 1 / size.y);
    params.seconds.value = time * 0.001;
    params.motion.value = Math.min(1, speed / 84);
    params.wet.value = Number(wet);
    params.night.value = Number(sky === "Night");
    source.copy(camera.position).addScaledVector(sun, 540).project(camera);
    params.solar.value.set(source.x * 0.5 + 0.5, source.y * 0.5 + 0.5);
    params.sunStrength.value =
      source.z < 1 && !wet && sky !== "Night"
        ? sky === "Day"
          ? 0.24
          : 0.95
        : 0;
    renderer.setRenderTarget(buffer);
    renderer.render(scene, camera);
    quad.material = extract;
    renderer.setRenderTarget(light);
    renderer.render(screen, view);
    quad.material = grade;
    renderer.setRenderTarget(null);
    renderer.render(screen, view);
  };
}
