import * as T from "three";

// World-space drops wrap in a moving volume, without following camera rotation.
// Project a short exposure of each trajectory into a feathered, tapered quad.
export function precipitation(scene: T.Scene) {
  const count = 12500;
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3),
  );
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  geometry.setAttribute("seed", new T.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
  const uniforms = {
    clock: { value: 0 },
    velocity: { value: new T.Vector3() },
    resolution: { value: new T.Vector2() },
    light: { value: 1 },
  };
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `
 attribute vec4 seed;
 uniform float clock, light;
 uniform vec3 velocity;
 uniform vec2 resolution;
 varying vec2 band;
 varying float opacity;
 void main(){
    vec3 boxSize=vec3(35.,14.,35.);
    float fall=6.+seed.w*4.;
    vec3 wind=vec3(.84+.48*sin(clock*.85+seed.x),-fall,-.42);
    vec3 base=seed.xyz*boxSize+vec3(clock*1.2+.51*sin(clock*.85+seed.x),-fall*clock,-.42*clock);
    vec3 start=vec3(cameraPosition.x-17.5,0.,cameraPosition.z-17.5);
    vec3 p=start+mod(base-start,boxSize);
    vec4 a=projectionMatrix*viewMatrix*vec4(p,1.);
    vec4 b=projectionMatrix*viewMatrix*vec4(p+(wind-velocity)*(.008+seed.y*.006),1.);
    vec2 motion=(b.xy/max(.2,b.w)-a.xy/max(.2,a.w))*resolution*.5;
    float len=max(length(motion),.0001);
    vec2 axis=motion/len;
    vec2 across=vec2(-axis.y,axis.x);
    float width=clamp(.49+seed.w*.26+1.1/max(1.,a.w),.55,1.32);
    vec2 d=axis*min(len,39.)*position.y+across*width*position.x;
    gl_Position=a;
    gl_Position.xy+=2.*d/resolution*a.w;
    band=position.xy;
    float fade=smoothstep(.9,2.8,a.w)*(1.-smoothstep(9.,17.,length(p-cameraPosition)));
    opacity=fade*light*(.08+.34*seed.w*seed.w)*smoothstep(.04,.3,p.y)*(.7+.3*sin(p.y*1.5+seed.z*52.));
 }`,
    fragmentShader: `
 varying vec2 band;
 varying float opacity;
 void main(){
  float edge=exp(-3.7*band.x*band.x);
  float taper=smoothstep(.0,.38,band.y)*(1.-smoothstep(.64,1.,band.y));
  gl_FragColor=vec4(vec3(.66,.78,.91),opacity*edge*taper);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
  });
  mat.forceSinglePass = true;
  const rain = new T.Mesh(geometry, mat);
  rain.frustumCulled = false;
  rain.renderOrder = 6;
  rain.visible = false;
  scene.add(rain);
  const axis = new T.Vector3();
  return (
    cam: T.PerspectiveCamera,
    ms: number,
    speed: number,
    wet: boolean,
    time: string,
    mobile: boolean,
  ) => {
    rain.visible = wet;
    if (!wet) return;
    geometry.instanceCount = mobile ? 4600 : count;
    uniforms.clock.value = ms * 0.001;
    uniforms.velocity.value
      .copy(cam.getWorldDirection(axis))
      .multiplyScalar(speed);
    uniforms.resolution.value.set(innerWidth, innerHeight);
    uniforms.light.value = time === "Night" ? 0.7 : 1.15;
  };
}
