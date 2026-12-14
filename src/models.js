import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { skins } from "./game.js";
const unit = new T.BoxGeometry(),
  round = new T.SphereGeometry(0.5, 10, 7),
  tube = new T.CylinderGeometry(0.5, 0.5, 1, 12),
  cone = new T.CylinderGeometry(0.05, 0.5, 1, 8);
const black = 0x141c22,
  steel = 0x65727b,
  carbon = 0x262f36,
  pale = 0xd4e2eb,
  amber = 0xff7224;
const sphereCoarse = new T.SphereGeometry(0.5, 7, 5);
const bevel = new RoundedBoxGeometry(1, 1, 1, 1, 0.119);
bevel.setIndex(
  Array.from({ length: bevel.attributes.position.count }, (_, i) => i),
);
const sphereFine = new T.SphereGeometry(0.5, 20, 13),
  tubeFine = new T.CylinderGeometry(0.5, 0.5, 1, 24);
const clock = { value: 0 };
export function animateMaterials(t) {
  clock.value = t;
}
function finish(fabric) {
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: fabric ? 0.83 : 0.39,
    metalness: fabric ? 0.03 : 0.43,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.seconds = clock;
    shader.vertexShader =
      "varying vec3 localPos;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n localPos=position;",
      );
    shader.fragmentShader =
      "varying vec3 localPos; uniform float seconds;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
 vec2 coords = localPos.xy+vec2(.83,.19)*localPos.z;
 vec2 cell = floor(coords*${fabric ? "38.0" : "112.0"});
 float grain=fract(52.982*fract(dot(cell,vec2(.06711,.005837))));
 float shade=sin(localPos.z*41.+sin(localPos.y*87.))+sin(localPos.x*36.+localPos.y*52.);
 diffuseColor.rgb *= ${fabric ? "0.67+0.38*smoothstep(-.4,.4,shade+grain)+grain*.23" : "0.91+.18*grain"};
 `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
 float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
 outgoingLight+=vec3(.17,.24,.31)*edge;
 if(diffuseColor.b>.58 && diffuseColor.r>.52 && diffuseColor.g<.11){
 outgoingLight+=vec3(1.7,.07,1.3)*(1.+.49*sin(11.*seconds+localPos.z*35.));}
 if(diffuseColor.b>.7 && diffuseColor.g>.42 && diffuseColor.r<.05)outgoingLight+=vec3(.035,.38,.8);
 #include <opaque_fragment>`,
        );
  };
  mat.customProgramCacheKey = () => (fabric ? "fabric" : "lacquer");
  return mat;
}
const defaultMaterial = finish(false),
  fabric = finish(true);
const distant = new T.MeshLambertMaterial({ vertexColors: true });
const temp = new T.Object3D(),
  v = new T.Vector3(),
  n = new T.Vector3(),
  col = new T.Color(),
  normal = new T.Matrix3();
// Bake rigid parts into a single draw call per articulated group.
export class Batch {
  constructor(fine = false) {
    this.fine = fine;
    this.pos = [];
    this.norm = [];
    this.tint = [];
    this.uv = [];
    this.indices = [];
  }
  part(shape, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    temp.position.set(x, y, z);
    temp.rotation.set(rx, ry, rz);
    temp.scale.set(w, h, d);
    temp.updateMatrix();
    normal.getNormalMatrix(temp.matrix);
    col.set(color);
    const { position, normal: ns } = shape.attributes,
      start = this.pos.length / 3;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(temp.matrix);
      n.fromBufferAttribute(ns, i).applyMatrix3(normal).normalize();
      this.pos.push(v.x, v.y, v.z);
      this.norm.push(n.x, n.y, n.z);
      this.tint.push(col.r, col.g, col.b);
      this.uv.push(
        (Math.abs(n.x) > 0.7 ? v.z : v.x) * 0.24,
        (Math.abs(n.y) > 0.7 ? v.z : v.y) * 0.24,
      );
    }
    for (let i of shape.index.array) this.indices.push(start + i);
    return this;
  }
  box(...args) {
    return this.part(
      this.fine && Math.min(...args.slice(4, 7)) > 0.021 ? bevel : unit,
      ...args,
    );
  }
  ball(...args) {
    return this.part(
      this.fine ? sphereFine : this.coarse ? sphereCoarse : round,
      ...args,
    );
  }
  cyl(...args) {
    return this.part(this.fine ? tubeFine : tube, ...args);
  }
  cone(...args) {
    return this.part(cone, ...args);
  }
  mesh(material = defaultMaterial) {
    let g = new T.BufferGeometry();
    for (let [key, data, size] of [
      ["position", this.pos, 3],
      ["normal", this.norm, 3],
      ["color", this.tint, 3],
      ["uv", this.uv, 2],
    ])
      g.setAttribute(key, new T.Float32BufferAttribute(data, size));
    g.setIndex(this.indices);
    return new T.Mesh(g, material);
  }
}
export function soldier(
  id,
  color,
  team = 0,
  variant = -1,
  fine = true,
  first = false,
) {
  let obj = new T.Group(),
    b = new Batch(fine),
    cloth = id === 3 ? color : [0x506365, 0x444854, 0x879597][id],
    vest = id === 3 ? carbon : 0x303d42,
    light = team ? 0xff471e : 0x36cdff;
  b.coarse = !fine;
  if (variant >= 0) {
    cloth = [
      0x495851, 0x645540, 0x859299, 0x4e5e37, 0x493b35, 0x353c47, 0x8e8065,
      0x466359, 0x9b775e, 0x515161, 0x7f6d54, 0x39464a, 0x656755, 0x435775,
      0x775854, 0x514b44,
    ][variant];
    vest = [0x232e32, 0x4b5143, 0x34383b, 0x554237][variant % 4];
  }
  let w = id === 1 ? 0.59 : 0.49;
  b.ball(cloth, 0, 1.14, 0, w, 0.78, 0.34).box(vest, 0, 1.23, 0, w, 0.51, 0.36);
  b.box(black, 0, 0.92, 0, 0.46, 0.085, 0.37).box(
    cloth,
    0,
    0.82,
    0,
    0.43,
    0.18,
    0.31,
  );
  b.box(black, 0, 1.2, 0.22, 0.38, 0.55, 0.18).box(
    cloth,
    0,
    1.21,
    0.32,
    0.34,
    0.44,
    0.09,
  );
  for (let k of [-1, 1]) {
    b.box(
      black,
      k * 0.168,
      1.255,
      -0.181,
      0.065,
      0.37,
      0.056,
      0.075,
      0,
      -k * 0.21,
    );
    for (let j = 0; j < 4; j++)
      b.box(cloth, k * 0.158, 1.16 + j * 0.07, -0.215, 0.072, 0.044, 0.023);
    b.box(vest, k * 0.212, 0.934, -0.089, 0.112, 0.166, 0.16);
    b.box(black, k * 0.205, 0.939, -0.175, 0.075, 0.032, 0.03);
    b.box(black, k * 0.124, 1.24, 0.386, 0.034, 0.417, 0.057);
    b.box(light, k * 0.124, 1.28, 0.421, 0.033, 0.059, 0.009);
  }
  for (let i = 0; i < 5; i++)
    b.box(cloth, 0, 1.14 + i * 0.061, 0.381, 0.264, 0.021, 0.022);
  if (!first) {
    b.cyl(black, 0, 1.56, 0, 0.22, 0.32, 0.22).ball(
      black,
      0,
      1.665,
      -0.018,
      0.33,
      0.41,
      0.35,
    );
    b.ball(cloth, 0, 1.775, 0.005, 0.402, 0.285, 0.44).box(
      vest,
      0,
      1.784,
      -0.2,
      0.295,
      0.052,
      0.09,
    );
    b.ball(id === 3 ? color : amber, 0, 1.69, -0.15, 0.324, 0.115, 0.138);
    b.box(black, 0, 1.59, -0.163, 0.165, 0.11, 0.08, 0.23);
    if (id === 1) b.box(steel, 0, 1.565, -0.195, 0.17, 0.08, 0.055);
    if (id === 2) b.ball(cloth, 0, 1.53, 0.1, 0.45, 0.34, 0.38);
    if (id === 3) b.box(light, 0, 1.8, -0.25, 0.12, 0.02, 0.02);
    for (let side of [-1, 1]) {
      b.cyl(
        carbon,
        side * 0.192,
        1.675,
        0.008,
        0.102,
        0.049,
        0.102,
        0,
        0,
        Math.PI / 2,
      );
      b.box(cloth, side * 0.167, 1.75, 0.012, 0.075, 0.053, 0.29, 0.12);
      b.box(black, side * 0.056, 1.816, -0.187, 0.076, 0.084, 0.085);
      if (id === 1 || variant % 3 === 0)
        b.cyl(
          steel,
          side * 0.053,
          1.828,
          -0.227,
          0.061,
          0.099,
          0.061,
          Math.PI / 2,
        );
      if (id === 2 || variant % 4 === 0)
        b.ball(cloth, side * 0.138, 1.71, 0.067, 0.153, 0.31, 0.287);
    }
    if (id === 2 || variant % 4 === 0)
      b.ball(cloth, 0, 1.852, 0.046, 0.414, 0.213, 0.44);
    if (id === 1 || variant % 3 === 0)
      b.cyl(black, 0.2, 1.628, 0.259, 0.013, 0.6, 0.013, -0.086);
  }
  for (let i = -1; i <= 1; i++)
    b.box(cloth, i * 0.137, 1.14, -0.207, 0.116, 0.19, 0.09).box(
      black,
      i * 0.137,
      1.18,
      -0.251,
      0.11,
      0.022,
      0.018,
    );
  if (!first) {
    for (let s of [-1, 1]) {
      b.box(black, s * 0.154, 1.31, -0.2, 0.064, 0.305, 0.05, 0, 0, -s * 0.21);
      b.ball(vest, s * 0.185, 1.67, 0, 0.069, 0.17, 0.16);
      b.ball(cloth, s * (w / 2 + 0.033), 1.32, -0.05, 0.212, 0.31, 0.248);
      b.box(light, s * (w / 2 + 0.112), 1.34, -0.063, 0.045, 0.055, 0.15);
      b.ball(cloth, s * 0.206, 1.205, -0.29, 0.17, 0.19, 0.48, -0.35, s * 0.25);
      b.ball(black, s * 0.115, 1.29, -0.47, 0.16, 0.17, 0.18);
    }
    b.box(black, 0.1, 1.365, -0.36, 0.137, 0.134, 0.67)
      .box(steel, 0.1, 1.4, -0.61, 0.12, 0.09, 0.26)
      .cyl(black, 0.1, 1.38, -0.84, 0.069, 0.35, 0.069, Math.PI / 2);
    b.box(black, 0.1, 1.47, -0.37, 0.09, 0.088, 0.14);
  }
  obj.add(b.mesh(fine ? fabric : distant));
  obj.legs = [];
  for (let s of [-1, 1]) {
    let l = new Batch(fine)
      .ball(cloth, 0, -0.226, 0, 0.227, 0.54, 0.25)
      .box(cloth, s * 0.068, -0.21, 0, 0.14, 0.21, 0.23)
      .ball(cloth, 0, -0.59, 0.01, 0.192, 0.44, 0.199)
      .box(vest, 0, -0.46, -0.076, 0.177, 0.17, 0.11)
      .box(black, 0, -0.757, -0.03, 0.185, 0.21, 0.283)
      .box(black, 0, -0.696, -0.095, 0.19, 0.09, 0.204)
      .box(carbon, 0, -0.822, -0.069, 0.197, 0.068, 0.328)
      .box(black, 0, -0.529, 0.01, 0.198, 0.043, 0.21)
      .mesh(fine ? fabric : distant);
    l.position.set(s * 0.134, 0.855, s * 0.063);
    obj.add(l);
    obj.legs.push(l);
  }
  return obj;
}
export function weapon(id, skin, blade, glove, arms = true, knifeType = 0) {
  let type = id === 3 ? blade : skin,
    royal = type === 6,
    neon = type === 7;
  let b = new Batch(true),
    paint = royal ? 0x282e3a : neon ? 0x701447 : skins[type][1],
    accent = royal ? 0xf9bd47 : neon ? 0xff17fa : skin === 0 ? amber : paint;
  const rim = neon ? 0x26ceff : royal ? 0x49b8ee : steel;
  if (id === 3) {
    if (knifeType) {
      for (let i = 0; i < 28; i++) {
        let a = (Math.PI * 2 * i) / 28;
        b.box(
          royal ? accent : steel,
          0,
          0.043 * Math.sin(a),
          0.16 + 0.043 * Math.cos(a),
          0.03,
          0.011,
          0.014,
          -a,
        );
      }
      for (let s of [-1, 1]) {
        b.box(
          royal ? 0xbf9452 : accent,
          s * 0.021,
          0,
          0.026,
          0.015,
          0.057,
          0.198,
          0.07,
        );
        for (let i = 0; i < 4; i++)
          b.cyl(
            black,
            s * 0.031,
            0.003,
            -0.05 + i * 0.048,
            0.013,
            0.008,
            0.013,
            0,
            0,
            Math.PI / 2,
          );
      }
    }
    b.cyl(black, 0, 0, 0.03, 0.046, 0.2, 0.046, Math.PI / 2);
    for (let i = 0; i < 8; i++)
      b.cyl(steel, 0, 0, -0.048 + i * 0.022, 0.048, 0.006, 0.048, Math.PI / 2);
    b.box(carbon, 0, 0, -0.077, 0.036, 0.105, 0.023);
    let sh = new T.Shape();
    sh.moveTo(0, -0.035);
    if (knifeType) {
      sh.bezierCurveTo(0.089, -0.038, 0.169, 0.018, 0.193, 0.111);
      sh.bezierCurveTo(0.117, 0.052, 0.086, 0.036, 0, 0.033);
    } else {
      sh.lineTo(0.22, -0.031);
      sh.lineTo(0.293, 0.019);
      sh.lineTo(0.2, 0.031);
      sh.lineTo(0, 0.034);
    }
    sh.closePath();
    let slot = new T.Path();
    slot.absellipse(0.056, 0.004, 0.031, 0.009, 0, Math.PI * 2, false, 0.22);
    sh.holes.push(slot);
    let bladeGeometry = new T.ExtrudeGeometry(sh, {
      depth: 0.009,
      curveSegments: 26,
      bevelSegments: 3,
      bevelSize: 0.0025,
      bevelThickness: 0.0034,
    });
    bladeGeometry.setIndex(
      Array.from(
        { length: bladeGeometry.attributes.position.count },
        (_, i) => i,
      ),
    );
    b.part(
      bladeGeometry,
      knifeType ? steel : paint,
      -0.0045,
      0,
      -0.089,
      1,
      1,
      1,
      0,
      Math.PI / 2,
    );
    bladeGeometry.dispose();
    for (let i = 0; i < 6; i++)
      b.box(
        black,
        0,
        0.031 + i * 0.0022,
        -0.099 - i * 0.012,
        0.017,
        0.007,
        0.006,
        -0.19,
      );
  } else {
    let len = [0.36, 0.24, 0.49][id];
    // Sculpted silhouette and decorative panels
    b.box(black, 0, -0.113, 0.161, 0.064, 0.175, 0.094, -0.28);
    b.box(carbon, 0, -0.019, 0.31, 0.067, 0.075, 0.233, 0.044);
    b.box(paint, 0, -0.036, 0.433, 0.088, 0.164, 0.083, 0.045);
    b.box(black, 0, -0.032, 0.479, 0.085, 0.168, 0.025, 0.045);
    b.box(black, 0, -0.093, 0.082, 0.022, 0.018, 0.137);
    b.box(steel, 0, -0.052, 0.105, 0.019, 0.071, 0.016, 0.43);
    b.box(carbon, 0, -0.01, 0.162, 0.09, 0.122, 0.31).box(
      paint,
      0,
      0.012,
      0.09,
      0.103,
      0.096,
      0.27,
    );
    b.box(black, 0, -0.073, -0.02, 0.067, 0.21, 0.104, 0.18).box(
      paint,
      0,
      -0.15,
      -0.026,
      0.071,
      0.072,
      0.107,
      0.18,
    );
    b.box(black, 0, 0.012, -len / 2, 0.081, 0.099, len).box(
      paint,
      0,
      0.01,
      -len / 2,
      0.092,
      0.081,
      len - 0.022,
    );
    b.cyl(steel, 0, 0.009, -len - 0.065, 0.042, 0.16, 0.042, Math.PI / 2);
    b.cyl(black, 0, 0.009, -len - 0.151, 0.058, 0.143, 0.058, Math.PI / 2);
    for (let i = 0; i < 5; i++)
      b.cyl(
        carbon,
        0,
        0.009,
        -len - 0.093 - i * 0.022,
        0.061,
        0.008,
        0.061,
        Math.PI / 2,
      );
    b.box(black, 0, 0.066, 0.123 - len / 2, 0.072, 0.016, len + 0.24);
    for (let i = 0; i < (len + 0.225) / 0.017; i++)
      b.box(steel, 0, 0.076, 0.222 - i * 0.017, 0.069, 0.009, 0.011);
    for (let s of [-1, 1]) {
      b.box(black, s * 0.052, 0.01, 0.107, 0.009, 0.034, 0.152);
      b.box(steel, s * 0.054, 0.012, 0.1, 0.013, 0.012, 0.129);
      for (let i = 0; i < len / 0.032 - 1; i++)
        b.box(
          black,
          s * 0.046,
          0.016,
          -0.025 - i * 0.032,
          0.008,
          0.034,
          0.015,
          0.28,
        );
      for (let i = 0; i < 4; i++)
        b.box(
          accent,
          s * 0.053,
          0.02,
          0.16 + i * 0.014,
          0.005,
          0.061,
          0.006,
          -0.34,
        );
      for (let i = 0; i < 3; i++)
        b.cyl(
          steel,
          s * 0.054,
          -0.02,
          0.03 + i * 0.072,
          0.012,
          0.01,
          0.012,
          0,
          0,
          Math.PI / 2,
        );
    }
    for (let s of [-1, 1]) {
      b.box(accent, s * 0.039, 0.011, 0.328, 0.009, 0.009, 0.164);
      b.box(rim, s * 0.046, 0.02, 0.435, 0.008, 0.089, 0.023, 0.24);
      for (let i = 0; i < 5; i++)
        b.box(
          steel,
          s * 0.034,
          -0.109 + 0.004 * i,
          -0.058 + i * 0.017,
          0.005,
          0.107,
          0.005,
          0.18,
        );
      for (let i = 0; i < 6; i++)
        b.box(
          accent,
          s * 0.045,
          0.019,
          0.254 + 0.023 * i,
          0.016,
          0.05,
          0.009,
          -0.38,
        );
      b.box(accent, s * 0.053, 0.052, 0.09, 0.01, 0.008, 0.222);
      b.box(accent, s * 0.048, -0.019, -len * 0.49, 0.009, 0.008, len * 0.88);
      if (neon || royal) {
        b.box(carbon, s * 0.056, 0.015, 0.054, 0.016, 0.074, 0.114);
        for (let i = 0; i < 12; i++) {
          let a = (i * Math.PI) / 6;
          b.box(
            accent,
            s * 0.064,
            0.015 + 0.033 * Math.sin(a),
            0.054 + 0.033 * Math.cos(a),
            0.011,
            0.008,
            0.008,
            -a,
          );
        }
        b.cyl(
          rim,
          s * 0.069,
          0.015,
          0.054,
          0.042,
          0.008,
          0.042,
          0,
          0,
          Math.PI / 2,
        );
        for (let i = 0; i < 4; i++)
          b.box(
            i === 2 ? rim : accent,
            s * 0.057,
            0.034 - i * 0.01,
            -len * 0.62,
            0.015,
            0.004,
            0.12 - i * 0.011,
            0.18,
          );
        b.box(accent, s * 0.045, -0.066, 0.439, 0.009, 0.014, 0.072);
        b.box(accent, s * 0.052, 0.104, 0.129, 0.012, 0.014, 0.081);
      }
    }
    if (neon || royal) {
      b.cyl(carbon, 0, -0.117, -0.014, 0.193, 0.18, 0.193, 0, 0, Math.PI / 2);
      for (let s of [-1, 1]) {
        b.cyl(
          accent,
          s * 0.091,
          -0.117,
          -0.014,
          0.17,
          0.015,
          0.17,
          0,
          0,
          Math.PI / 2,
        );
        b.cyl(
          black,
          s * 0.099,
          -0.117,
          -0.014,
          0.149,
          0.014,
          0.149,
          0,
          0,
          Math.PI / 2,
        );
        b.cyl(
          rim,
          s * 0.108,
          -0.117,
          -0.014,
          0.083,
          0.01,
          0.083,
          0,
          0,
          Math.PI / 2,
        );
      }
      for (let i = 0; i < 7; i++)
        b.cyl(
          i % 2 ? rim : accent,
          0,
          0.01,
          -len - 0.093 - i * 0.022,
          0.069,
          0.009,
          0.069,
          Math.PI / 2,
        );
    }
    b.box(carbon, 0, 0.09, 0.1, 0.098, 0.03, 0.121);
    b.box(black, 0, 0.015, 0.239, 0.102, 0.107, 0.03).box(
      steel,
      0,
      0.036,
      0.256,
      0.077,
      0.022,
      0.008,
    );
    // Open optic around the camera's aim line
    const count = id === 2 ? 32 : 16,
      rad = id === 2 ? 0.049 : 0.044;
    for (let i = 0; i < count; i++) {
      let a = (i * 2 * Math.PI) / count;
      b.box(
        carbon,
        Math.cos(a) * rad,
        0.144 + Math.sin(a) * rad,
        0.118,
        0.012,
        (rad * 6.6) / count,
        id === 2 ? 0.145 : 0.058,
        0,
        0,
        a,
      );
      b.box(
        neon || royal ? accent : steel,
        Math.cos(a) * rad,
        0.144 + Math.sin(a) * rad,
        id === 2 ? 0.19 : 0.146,
        0.009,
        (rad * 6.6) / count,
        0.004,
        0,
        0,
        a,
      );
    }
    b.cyl(black, 0.058, 0.138, 0.119, 0.036, 0.025, 0.036, 0, 0, Math.PI / 2);
    b.box(amber, 0, 0.096, 0.163, 0.024, 0.004, 0.003);
  }
  if (arms) {
    for (let side of id === 3 ? [1] : [-1, 1]) {
      let x = side < 0 ? -0.064 : 0.035,
        z = side < 0 ? -0.128 : 0.112,
        y = id === 3 ? -0.026 : -0.072;
      b.ball(black, x, y, z, 0.139, 0.141, 0.184).ball(
        glove,
        x + side * 0.033,
        y - 0.018,
        z + 0.024,
        0.106,
        0.12,
        0.16,
      );
      for (let i = 0; i < 4; i++)
        b.ball(
          carbon,
          x - side * 0.045,
          y + 0.036,
          z - 0.059 + i * 0.03,
          0.082,
          0.077,
          0.033,
        );
      b.cyl(
        black,
        x + side * 0.047,
        y - 0.051,
        z + 0.093,
        0.151,
        0.058,
        0.153,
        1.12,
        side * 0.54,
      );
      b.cyl(
        glove,
        x + side * 0.171,
        y - 0.123,
        z + 0.26,
        0.168,
        0.423,
        0.172,
        1.18,
        side * 0.59,
      );
      for (let i = 0; i < 4; i++)
        b.cyl(
          carbon,
          x + side * (0.067 + i * 0.016),
          y - 0.058 - i * 0.009,
          z + 0.117 + i * 0.024,
          0.171,
          0.012,
          0.169,
          1.18,
          side * 0.59,
        );
    }
  }
  return b.mesh();
}
export function vehicle(id, team, fine = true) {
  const turret = new Batch(fine),
    b = new Batch(fine),
    body = team ? 0x796351 : 0x566967,
    trim = team ? 0xff5221 : 0x59d7fd,
    glass = 0x173445;
  if (id === 2) {
    b.ball(steel, 0, 0, 0, 1.57, 1.24, 8).ball(
      glass,
      0,
      0.42,
      -1.7,
      0.98,
      0.79,
      2.38,
    );
    for (let s of [-1, 1]) {
      b.box(body, s * 0.79, -0.08, 0.61, 0.77, 0.73, 4.52)
        .cyl(black, s * 0.79, -0.066, 2.91, 0.73, 0.6, 0.73, Math.PI / 2)
        .cyl(amber, s * 0.79, -0.066, 3.21, 0.54, 0.044, 0.54, Math.PI / 2);
      for (let i = 0; i < 22; i++)
        b.box(
          i === 19 ? trim : steel,
          s * (0.63 + i * 0.15),
          0.01,
          -0.65 + i * 0.109,
          0.165,
          0.152,
          3.97 - i * 0.155,
        );
      b.box(
        carbon,
        s * 1.04,
        0.78,
        2.28,
        0.116,
        1.85,
        1.26,
        0.55,
        0,
        -s * 0.36,
      );
      b.box(steel, s * 1.27, 0, 2.86, 2.12, 0.126, 1.09, 0, -s * 0.46);
    }
  } else if (id === 5) {
    b.ball(body, 0, 0, 0, 2, 2.25, 4.6).ball(
      glass,
      0,
      0.33,
      -1.09,
      1.89,
      1.52,
      2.58,
    );
    b.cyl(black, 0, 1.29, 0, 0.21, 0.74, 0.21).box(
      body,
      0,
      0.18,
      3.13,
      0.37,
      0.45,
      4,
      0.13,
    );
    b.box(body, 0, 0.8, 4.94, 0.18, 1.63, 0.67, 0.42);
    for (let s of [-1, 1])
      b.box(black, s * 0.83, -1.19, 0, 0.114, 0.117, 3.5)
        .box(steel, s * 0.72, -0.99, 0, 0.11, 0.66, 0.11, 0, 0, s * 0.35)
        .box(body, s * 1.28, -0.38, 0, 1.16, 0.19, 0.81)
        .cyl(carbon, s * 1.63, -0.44, -0.1, 0.45, 1.67, 0.45, Math.PI / 2);
  } else {
    let small = id === 6,
      light = small || id === 3,
      w = small ? 1 : light ? 1.82 : 2.55,
      len = small ? 2 : light ? 3.2 : 4.15;
    b.box(body, 0, 0.75, 0, w, 0.67, len).box(
      black,
      0,
      0.49,
      0,
      w + 0.08,
      0.28,
      len + 0.09,
    );
    if (light) {
      b.box(carbon, 0, 1.09, 0, w * 0.85, 0.35, len * 0.46);
      b.ball(black, 0, 1.37, 0.034, 0.52, 0.65, 0.36).ball(
        body,
        0,
        1.78,
        -0.056,
        0.385,
        0.39,
        0.39,
      );
      if (!small)
        b.box(body, 0, 1.96, 0, w, 0.13, 1.74).box(
          glass,
          0,
          1.49,
          -0.77,
          w - 0.08,
          0.77,
          0.098,
          0.29,
        );
    } else {
      b.box(body, 0, 1.21, 0, w - 0.25, 0.36, len - 0.23);
      turret.box(carbon, 0, 1.52, 0, 1.82, 0.33, 1.89);
      turret
        .box(body, 0, 1.77, 0, 2.08, 0.49, 2.03)
        .box(black, -0.31, 2, 0.22, 0.65, 0.17, 0.48);
      turret.cyl(
        steel,
        0,
        1.82,
        -1.91,
        id === 1 ? 0.235 : 0.129,
        2.77,
        id === 1 ? 0.235 : 0.129,
        Math.PI / 2,
      );
      turret.cyl(black, 0, 1.82, -3.22, 0.25, 0.58, 0.25, Math.PI / 2);
      turret.cyl(black, 0.82, 2.24, 0.72, 0.027, 1.12, 0.027);
    }
    for (let s of [-1, 1]) {
      b.box(pale, s * w * 0.352, 0.87, -len / 2, 0.24, 0.135, 0.066).box(
        trim,
        s * w * 0.35,
        0.87,
        len / 2,
        0.28,
        0.16,
        0.07,
      );
      if (id === 1) b.box(black, s * 1.31, 0.53, 0, 0.55, 0.97, 4.27);
      let wheels = id === 1 ? 6 : id === 4 ? 4 : 2;
      for (let i = 0; i < wheels; i++) {
        let z = (len - 0.85) * (i / (wheels - 1) - 0.5);
        b.cyl(
          black,
          s * w * 0.526,
          0.447,
          z,
          0.912,
          0.49,
          0.912,
          0,
          0,
          Math.PI / 2,
        )
          .cyl(
            body,
            s * (w * 0.526 + 0.25),
            0.447,
            z,
            0.574,
            0.062,
            0.574,
            0,
            0,
            Math.PI / 2,
          )
          .cyl(
            carbon,
            s * (w * 0.526 + 0.29),
            0.447,
            z,
            0.28,
            0.041,
            0.28,
            0,
            0,
            Math.PI / 2,
          );
      }
      if (!light)
        for (let i = 0; i < 6; i++)
          b.box(body, s * 1.314, 1.083, -1.671 + i * 0.667, 0.41, 0.4, 0.62);
    }
    if (light) turret.cyl(black, 0, 1.38, -1, 0.1, 1.71, 0.1, Math.PI / 2);
  }
  if (id === 1 || id === 4) {
    for (let s of [-1, 1]) {
      for (let i = 0; i < 12; i++) {
        b.box(black, s * 0.53, 1.419, 1.25 + i * 0.063, 0.91, 0.032, 0.029);
        b.box(steel, s * 1.35, 0.956, -1.978 + i * 0.35, 0.49, 0.09, 0.085);
      }
      for (let j = 0; j < 6; j++)
        turret.box(
          steel,
          s * 0.86,
          1.76,
          -0.85 + 0.334 * j,
          0.45,
          0.43,
          0.294,
          0,
          0,
          s * 0.37,
        );
      turret.box(black, s * 0.69, 1.673, 1.121, 0.58, 0.35, 0.32);
      b.box(trim, s * 0.71, 0.78, 2.104, 0.41, 0.109, 0.069);
      for (let j = 0; j < 3; j++)
        turret.cyl(
          carbon,
          s * 0.85,
          2.08,
          0.32 - j * 0.16,
          0.127,
          0.298,
          0.127,
          0,
          0,
          -s * 0.44,
        );
    }
    turret
      .cyl(steel, 0.36, 2.04, 0.21, 0.52, 0.09, 0.52)
      .box(carbon, 0.37, 2.135, 0.19, 0.37, 0.147, 0.2)
      .box(0x49cbfc, 0.37, 2.14, 0.097, 0.285, 0.078, 0.02);
  } else if (id === 2) {
    for (let s of [-1, 1])
      for (let i = 0; i < 5; i++)
        b.box(
          i === 3 ? trim : carbon,
          s * (1.97 + i * 0.098),
          0.106,
          0.315 + i * 0.064,
          0.056,
          0.017,
          1.19,
          0,
          -s * 0.56,
        );
  } else if (id === 3 || id === 6) {
    for (let s of [-1, 1])
      for (let z of [-1, 1])
        b.cyl(
          steel,
          s * (id === 3 ? 0.79 : 0.37),
          1.48,
          z * 0.7,
          0.091,
          0.93,
          0.091,
          z * 0.37,
        );
  }
  let obj = b.mesh(fine ? defaultMaterial : distant);
  if (turret.pos.length) {
    obj.turret = turret.mesh(fine ? defaultMaterial : distant);
    obj.add(obj.turret);
  }
  if (id === 5) {
    obj.rotor = new Batch()
      .box(black, 0, 0, 0, 9, 0.044, 0.25)
      .box(carbon, 0, 0, 0, 0.25, 0.044, 9)
      .mesh();
    obj.rotor.position.y = 1.67;
    obj.add(obj.rotor);
  }
  return obj;
}
