import * as T from "three"

// Screen-space derivatives keep the floor grid fine at every zoom level.
export function makeGrid() {
  const material = new T.ShaderMaterial({
    uniforms: { alpha: { value: 0.19 } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 pos;
      void main(){
        vec4 world = modelMatrix * vec4(position,1.);
        pos=world.xz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      varying vec2 pos;
      uniform float alpha;
      void main(){
        vec2 cell=pos/0.82;
        vec2 fw=max(fwidth(cell),vec2(.0001));
        vec2 d=abs(fract(cell+.5)-.5)/fw;
        float line=1.-smoothstep(0.,.95,min(d.x,d.y));
        float fade=1.-smoothstep(5.,16.,length(pos));
        fade*=1.-smoothstep(.06,.21,max(fw.x,fw.y));
        gl_FragColor=vec4(.57,.58,.65,line*fade*alpha);
      }`,
  })
  const floor = new T.Mesh(new T.PlaneGeometry(90, 90), material)
  floor.rotation.x = -Math.PI / 2
  floor.renderOrder = -3
  return floor
}

export function contactShadow(size: T.Vector3, sample: boolean) {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext("2d")!
  if (sample) {
    ctx.fillStyle = "#15192e"
    for (const [blur, opacity] of [
      [29, 0.22],
      [10, 0.18],
      [3, 0.13],
    ]) {
      ctx.filter = "blur(" + blur + "px)"
      ctx.globalAlpha = opacity
      ctx.fillRect(79, 75, 358, 358)
    }
  } else {
    const ramp = ctx.createRadialGradient(256, 256, 0, 256, 256, 256)
    ramp.addColorStop(0, "rgba(35,38,52,0.17)")
    ramp.addColorStop(0.6, "rgba(35,38,52,0.09)")
    ramp.addColorStop(1, "rgba(35,38,52,0)")
    ctx.fillStyle = ramp
    ctx.fillRect(0, 0, 512, 512)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  const plane = new T.Mesh(new T.PlaneGeometry(size.x * 1.43, Math.max(1.5, size.z) * 1.43), material)
  plane.rotation.x = -Math.PI / 2
  plane.renderOrder = -2
  return plane
}
