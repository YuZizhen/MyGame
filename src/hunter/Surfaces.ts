import * as T from "three";

// Narrow high-contrast breaks in the cavern ceiling give curved metal a readable reflection.
export function reflections() {
  const w = 256,
    h = 128;
  const data = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w,
        v = y / h,
        i = 4 * (x + y * w);
      const slit = (cx: number, cy: number, rx: number, ry: number) =>
        Math.exp(-(((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2));
      const cold = 5 * slit(0.27, 0.62, 0.036, 0.26) + 3 * slit(0.78, 0.81, 0.16, 0.065);
      const hot = 4.2 * slit(0.56, 0.49, 0.03, 0.19) + 1.9 * slit(0.91, 0.48, 0.018, 0.25);
      const sky = 0.06 + 0.28 * v;
      data.set([sky + cold * 0.58 + hot, sky + cold * 0.79 + hot * 0.57, sky + cold + hot * 0.21, 1], i);
    }
  const t = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType);
  t.mapping = T.EquirectangularReflectionMapping;
  t.needsUpdate = true;
  return t;
}

// Bake mottling, scratches and pitting once, independently from the floor's block pattern.
export function patinaMap() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  let state = 754;
  function random() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  ctx.fillStyle = "#d2d2d2";
  ctx.fillRect(0, 0, 512, 512);
  for (const side of [12, 48, 160, 512]) {
    const octave = document.createElement("canvas");
    octave.width = octave.height = side;
    const surface = octave.getContext("2d")!;
    const img = surface.createImageData(side, side);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = 255 * random();
      img.data.set([n, n, n, 255], i);
    }
    surface.putImageData(img, 0, 0);
    ctx.globalAlpha = side === 512 ? 0.41 : 0.26;
    ctx.drawImage(octave, 0, 0, 512, 512);
  }
  for (let i = 0; i < 820; i++) {
    const x = random() * 512,
      y = random() * 512;
    ctx.strokeStyle = i % 3 ? "#382a26" : "#fffbf2";
    ctx.lineWidth = 0.25 + random() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + random() * 12 - 6, y + random() * 28 - 14);
    ctx.stroke();
  }
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return map;
}

export function fireSheet(brightness = 1) {
  const material = new T.ShaderMaterial({
    uniforms: { clock: { value: 0 }, brightness: { value: brightness } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main(){
        vUv=uv;
        vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
        center.xy+=position.xy;
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float clock;
      uniform float brightness;
      void main(){
        float y=vUv.y,t=clock*5.;
        float x=vUv.x-.5+(.03+.05*y)*sin(y*8.-t)+.035*sin(y*18.-t*1.7);
        float w=abs(x)+y*.33+.047*sin(x*35.+t-y*6.)+.022*sin(x*54.-t*2.);
        float a=(1.-smoothstep(.18,.41,w))*smoothstep(.0,.12,y)*(1.-smoothstep(.68,.99,y));
        gl_FragColor=vec4(mix(vec3(1.,.13,.03),vec3(1.,.94,.48),1.-smoothstep(.06,.31,w)),a*brightness);
      }`,
  });
  return material;
}
