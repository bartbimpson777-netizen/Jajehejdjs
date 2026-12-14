import * as T from "three";
import { terrain, texture } from "./world.js";
import { inferno } from "./debris.js";
import { animateMaterials, vehicle, weapon, soldier, Batch } from "./models.js";
import { eye, air, base, skins, gun, gear, clamp } from "./game.js";
const V = T.Vector3,
  lerp = T.MathUtils.lerp;
const teamColor = [0x4ed7ff, 0xff603a, 0xffe6a3];
function dispose(g) {
  const things = new Set();
  g.traverse((o) => {
    if (o.isInstancedMesh) things.add(o);
    if (o.geometry) things.add(o.geometry);
    if (o.material) {
      things.add(o.material);
      if (o.material.map) things.add(o.material.map);
    }
    if (o.shadow) things.add(o.shadow);
  });
  for (let t of things) t.dispose();
}
export class Renderer {
  constructor(canvas) {
    const r = (this.r = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: "high-performance",
    }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.autoClear = false;
    this.camera = new T.PerspectiveCamera(68, 1, 0.05, 740);
    this.camera.rotation.order = "YXZ";
    this.resize(1.5);
  }
  resize(scale = this.scale) {
    this.scale = scale;
    this.r.setPixelRatio(
      Math.min(scale, (devicePixelRatio || 1) * Math.min(1, scale / 1.12)),
    );
    this.r.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }
  reset() {
    if (this.scene) dispose(this.scene);
    if (this.front) dispose(this.front);
    this.front = null;
    this.scene = new T.Scene();
    this.camera.rotation.set(0, 0, 0);
    this.camera.position.set(0, 0, 0);
    this.r.clear();
  }
  preview(tab, opts) {
    this.reset();
    this.resize(2);
    this.camera.fov = 39;
    this.camera.updateProjectionMatrix();
    const scene = this.scene;
    scene.add(new T.HemisphereLight(0xd4eaff, 0x849baf, 1.9));
    for (let i of [-1, 1]) {
      let l = new T.DirectionalLight(i < 0 ? 0xff783a : 0xc2ecff, 3.8);
      l.position.set(2 * i, 3, i * 2);
      scene.add(l);
    }
    let pivot = (this.pivot = new T.Group()),
      model;
    if (tab === 1) {
      model = weapon(
        opts.slot === 1 ? 3 : opts.weapon,
        opts.skin,
        opts.blade,
        0,
        false,
        opts.knife,
      );
      model.position.z = opts.slot === 1 ? 0.055 : 0.085;
      model.rotation.z = -0.12;
      pivot.rotation.y = 1.58;
      pivot.rotation.x = 0.24;
      pivot.position.z = opts.slot === 1 ? -0.986 : -2.05;
    } else if (tab === 2) {
      model = soldier(opts.agent, skins[opts.suit][1]);
      model.position.y = -0.95;
      pivot.rotation.y = 2.57;
      pivot.position.z = -3.52;
    } else {
      model = vehicle(opts.show, 0);
      model.position.y = air({ mode: opts.show }) ? 0 : -0.92;
      pivot.rotation.y = 2.48;
      pivot.rotation.x = 0.25;
      pivot.position.z = opts.show === 2 || opts.show === 5 ? -16 : -10;
    }
    pivot.add(model);
    scene.add(pivot);
  }
  showroom(time, rot) {
    animateMaterials(time);
    let p = this.pivot;
    p.position.x = -p.position.z * 0.14 * this.camera.aspect;
    p.rotation.y += rot;
    p.position.y = Math.sin(time * 1.6) * 0.012;
    this.r.clear();
    this.r.render(this.scene, this.camera);
  }
  start(game, opts) {
    this.reset();
    this.resize(opts.quality ? 1.95 : 1.55);
    this.game = game;
    this.r.shadowMap.type = opts.quality ? T.PCFShadowMap : T.BasicShadowMap;
    this.r.shadowMap.needsUpdate = true;
    let scene = this.scene;
    terrain(scene, game);
    this.recoil =
      this.kick =
      this.ads =
      this.roll =
      this.bob =
      this.dip =
      this.down =
        0;
    this.third = false;
    this.glow = texture((c, s) => {
      let g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, "#ffffffff");
      g.addColorStop(0.24, "#ffffffaa");
      g.addColorStop(1, "#ffffff00");
      c.fillStyle = g;
      c.fillRect(0, 0, s, s);
    });
    this.fire = game.opts.map === 1 ? null : inferno(scene, game, this.glow);
    this.body = soldier(opts.agent, skins[opts.suit][1], 0, -1, true, true);
    scene.add(this.body);
    this.drop = new T.MeshBasicMaterial({
      map: this.glow,
      color: 0x101827,
      transparent: true,
      opacity: 0.83,
      depthWrite: false,
    });
    for (let a of game.actors) {
      a.shadow = new T.Mesh(new T.PlaneGeometry(1, 1), this.drop);
      a.shadow.rotation.x = -Math.PI / 2;
      scene.add(a.shadow);
      a.marker = new T.Mesh(
        new T.OctahedronGeometry(0.125),
        new T.MeshBasicMaterial({ color: teamColor[a.team] }),
      );
      scene.add(a.marker);
      a.spark = this.sprite(scene, 0xff9d32);
    }
    this.fx = [];
    const line = new T.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 60; i++) {
      let m =
        i < 22
          ? new T.Mesh(
              line,
              new T.MeshBasicMaterial({
                color: 0xffe5a5,
                transparent: true,
                depthWrite: false,
              }),
            )
          : this.sprite(scene, 0xffc270);
      scene.add(m);
      m.visible = false;
      this.fx.push(m);
    }
    this.idx = 0;
    this.pidx = 22;
    this.fragments = new T.InstancedMesh(
      line,
      new T.MeshLambertMaterial({ color: 0x705747 }),
      48,
    );
    this.fragments.frustumCulled = false;
    this.fragments.count = 0;
    scene.add(this.fragments);
    this.chunks = [];
    this.piece = new T.Object3D();
    const front = (this.front = new T.Scene());
    front.add(new T.HemisphereLight(0xf1f9ff, 0x8292ae, 1.9));
    let key = new T.DirectionalLight(0xffe3ce, 2.1);
    key.position.set(-2, 3, 1);
    front.add(key);
    let rim = new T.DirectionalLight(0x9fe0ff, 2.2);
    rim.position.set(1, 1, -2);
    front.add(rim);
    this.guns = [opts.weapon, 3].map((id) => {
      let m = weapon(
        id,
        opts.skin,
        opts.blade,
        skins[opts.agent === 3 ? opts.suit : 0][1],
        true,
        opts.knife,
      );
      front.add(m);
      return m;
    });
    this.fpCam = new T.PerspectiveCamera(60, this.camera.aspect, 0.015, 8);
    this.flare = this.sprite(front, 0xff9931);
    this.cockpit = new Batch()
      .box(0x12202a, 0, -0.415, -0.51, 1.5, 0.4, 0.32, 0.29)
      .box(0x304550, 0, -0.251, -0.57, 0.48, 0.12, 0.1, 0.24)
      .box(0x173942, 0, -0.235, -0.5, 0.36, 0.069, 0.043)
      .mesh();
    front.add(this.cockpit);
  }
  sprite(scene, color) {
    let s = new T.Sprite(
      new T.SpriteMaterial({
        map: this.glow,
        color,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    scene.add(s);
    s.visible = false;
    return s;
  }
  collapse(w) {
    this.game.removeWall(w);
    this.r.shadowMap.needsUpdate = true;
    this.burst({ x: w.x, y: w.y + 1, z: w.z }, 13, true);
    for (let i = 0; i < 18; i++) {
      let x = w.x + (Math.random() - 0.5) * w.w,
        z = w.z + (Math.random() - 0.5) * w.d;
      this.chunks.push({
        x,
        y: w.y + Math.random() * w.h,
        z,
        dx: (Math.random() - 0.5) * 10,
        dy: Math.random() * 6,
        dz: (Math.random() - 0.5) * 10,
        size: 0.12 + Math.random() * 0.37,
        life: 2,
      });
    }
    if (this.chunks.length > 48) this.chunks.splice(0, this.chunks.length - 48);
  }
  debris(dt) {
    let count = 0,
      o = this.piece;
    for (let p of this.chunks) {
      p.life -= dt;
      p.dy -= 16 * dt;
      p.x += p.dx * dt;
      p.z += p.dz * dt;
      p.y += p.dy * dt;
      let floor = this.game.height(p.x, p.z);
      if (p.y < floor) {
        p.y = floor;
        p.dy *= -0.23;
        p.dx *= 0.74;
        p.dz *= 0.74;
      }
      if (p.life <= 0) continue;
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(p.life * p.dx, p.life * p.dy, p.life * p.dz);
      let s = p.size * Math.min(1, p.life * 2);
      o.scale.set(s, s * 0.54, s * 0.81);
      o.updateMatrix();
      this.fragments.setMatrixAt(count++, o.matrix);
    }
    if (count !== this.chunks.length)
      this.chunks = this.chunks.filter((p) => p.life > 0);
    this.fragments.count = count;
    if (count) this.fragments.instanceMatrix.needsUpdate = true;
  }
  burst(end, n, large = false) {
    for (let j = 0; j < n; j++) {
      let p = this.fx[this.pidx++];
      if (this.pidx === 60) this.pidx = 22;
      p.visible = true;
      p.life = p.total = large ? 0.56 : 0.23;
      p.position.copy(end);
      p.spd = new V(
        Math.random() - 0.5,
        Math.random(),
        Math.random() - 0.5,
      ).multiplyScalar(large ? 6 : 1.6);
      p.scale.setScalar(large ? 3 : 0.27);
      p.material.color.set(j % 2 ? 0xff8832 : 0xffe3b2);
    }
  }
  shot(a, end, hit) {
    const me = a === this.game.me;
    if (me) {
      this.kick = 1;
      this.recoil += a.knife ? 0 : a.mode === 1 ? 0.032 : a.aim ? 0.006 : 0.012;
    }
    if (a.knife) return;
    let from = new V(a.x, eye(a) - 0.14, a.z),
      to = new V(end.x, end.y, end.z);
    if (me)
      from.add(
        new V(a.aim ? 0 : 0.19, -0.09, -1.15).applyQuaternion(
          this.camera.quaternion,
        ),
      );
    let m = this.fx[this.idx++ % 22];
    let len = from.distanceTo(to);
    m.position.copy(from).lerp(to, 0.5);
    m.lookAt(to);
    m.scale.set(0.016, 0.016, len);
    m.life = m.total = 0.069;
    m.visible = true;
    if (len < 140)
      this.burst(end, a.mode === 1 ? 7 : 2, a.mode === 1 || (!!hit && !hit.hp));
  }
  draw(dt) {
    let g = this.game,
      m = g.me,
      c = this.camera,
      t = g.time;
    animateMaterials(t);
    let fp = !m.mode || !this.third || m.aim;
    this.ads = lerp(this.ads, +m.aim, Math.min(1, dt * 15));
    this.kick *= Math.exp(-dt * 17);
    this.recoil *= Math.exp(-dt * 12);
    this.dip = lerp(this.dip, m.duck ? 0.57 : 0, Math.min(1, dt * 13));
    this.roll = lerp(this.roll, m.slide ? -0.12 : m.bank * -0.34, dt * 8);
    this.bob = lerp(
      this.bob,
      !m.mode && m.vy === 0 ? Math.min(m.moving / 7, 1) : 0,
      dt * 11,
    );
    let bob = Math.sin(m.phase) * 0.033 * this.bob * (1 - this.ads);
    c.rotation.set(
      m.pitch + this.recoil,
      -m.yaw,
      this.roll + bob * 0.33,
      "YXZ",
    );
    c.position.set(
      m.x,
      (m.mode ? eye(m) : base(m) + 1.62 - this.dip) + bob,
      m.z,
    );
    if (!fp) {
      const d = air(m) ? 13 : 8;
      const back = new V(0, 0, 1).applyQuaternion(c.quaternion);
      const safe = air(m)
        ? d
        : Math.max(
            0.5,
            g.trace(m.x, eye(m), m.z, back.x, back.y, back.z, d + 0.5) - 0.48,
          );
      c.translateZ(safe);
      c.translateY(air(m) ? 3.35 : 2.55);
      c.rotation.x -= air(m) ? 0.067 : 0.111;
    }
    this.fire?.(t, c);
    this.debris(dt);
    let lower = this.body;
    lower.visible = !m.mode && !!m.hp && m.pitch < -0.45;
    if (lower.visible) {
      lower.position.set(m.x, base(m), m.z);
      lower.rotation.y = -m.yaw;
      lower.translateZ(0.425);
      lower.scale.y = 0.954 - this.dip * 0.71;
      lower.legs[0].rotation.x =
        Math.sin(m.phase * 0.69) * this.bob * 0.42 + 0.5;
      lower.legs[1].rotation.x =
        -Math.sin(m.phase * 0.69) * this.bob * 0.42 + 0.5;
    }
    c.fov = lerp(
      c.fov,
      (m.sprint ? 78 : m.mode ? 74 : 68) / lerp(1, gear[gun(m)][6], this.ads),
      Math.min(1, dt * 17),
    );
    c.updateProjectionMatrix();
    for (let p of g.points)
      p.flag.material.color.set(teamColor[p.owner < 0 ? 2 : p.owner]);
    for (let a of g.actors) {
      let distance2 =
        (a.x - c.position.x) ** 2 +
        (base(a) - c.position.y) ** 2 +
        (a.z - c.position.z) ** 2;
      let fine =
        a === m || (g.opts.quality && distance2 < (a.fine ? 15 * 15 : 10 * 10));
      if (a === m && !a.mode && !a.model) continue;
      if (a.lastModel !== a.mode || a.fine !== fine) {
        a.fine = fine;
        if (a.model) {
          this.scene.remove(a.model);
          a.model.traverse((o) => o.geometry?.dispose());
        }
        a.model = a.mode
          ? vehicle(a.mode, a.team, fine)
          : soldier(
              a.agent,
              skins[a === m ? g.opts.suit : a.team ? 2 : 3][1],
              a.team,
              a.i,
              fine,
            );
        a.lastModel = a.mode;
        this.scene.add(a.model);
      }
      let obj = a.model;
      obj.visible =
        a.hp > 0 &&
        (a !== m || !fp) &&
        ((a.x - c.position.x) ** 2 + (a.z - c.position.z) ** 2 >
          (a.mode ? 5 : 0.73) ||
          Math.abs(base(a) - c.position.y) > 3.6) &&
        distance2 < 190 * 190;
      a.shadow.visible = obj.visible && !air(a);
      a.marker.visible = false;
      a.spark.visible = false;
      if (!obj.visible) continue;
      obj.position.set(a.x, base(a), a.z);
      obj.rotation.set(
        air(a) ? a.pitch * 0.58 : 0,
        -a.yaw,
        -a.bank * 0.45,
        "YXZ",
      );
      if (a.mode && !air(a)) {
        obj.rotation.y = -a.heading;
        if (obj.turret) obj.turret.rotation.y = a.heading - a.yaw;
        let h = g.height,
          s = Math.sin(a.heading),
          co = Math.cos(a.heading);
        obj.rotation.x = Math.atan(
          (h(a.x + s, a.z - co) - h(a.x - s, a.z + co)) * 0.5,
        );
        obj.rotation.z = Math.atan(
          (h(a.x + co, a.z + s) - h(a.x - co, a.z - s)) * 0.5,
        );
        obj.position.y += Math.sin(a.phase * 1.7) * 0.016;
      }
      if (obj.rotor) obj.rotor.rotation.y = t * 27;
      if (obj.legs) {
        obj.legs[0].rotation.x =
          Math.sin(a.phase * 0.72) * Math.min(0.79, a.moving * 0.12);
        obj.legs[1].rotation.x = -obj.legs[0].rotation.x;
        obj.position.y += Math.abs(Math.sin(a.phase * 0.72)) * 0.052;
      }
      a.shadow.position.set(a.x, a.floor + 0.065, a.z);
      a.shadow.scale.setScalar(a.mode ? 6 : 2.16);
      if (a !== m) {
        let r = Math.hypot(m.x - a.x, m.z - a.z);
        a.marker.visible = !a.team || (r < 38 && g.visible(m, a));
        a.marker.position.set(a.x, eye(a) + (a.mode ? 1.02 : 0.66), a.z);
        a.marker.scale.setScalar(Math.max(0.42, r * 0.057));
      }
      if (a.flash > 0) {
        a.spark.visible = true;
        a.spark.scale.setScalar(a.mode ? 1.6 : 0.79);
        a.spark.position.set(
          a.x + Math.sin(a.yaw),
          eye(a) - 0.2,
          a.z - Math.cos(a.yaw),
        );
      }
    }
    for (let p of this.fx)
      if (p.visible) {
        p.life -= dt;
        p.material.opacity = Math.max(p.life / p.total, 0);
        if (p.spd) p.position.addScaledVector(p.spd, dt);
        if (p.life <= 0) p.visible = false;
      }
    this.r.clear();
    this.r.render(this.scene, c);
    if (!fp || m.hp <= 0) return;
    let ads = this.ads,
      hip = 1 - ads,
      reload = m.reload ? Math.sin((Math.PI * m.reload) / m.reloadMax) : 0;
    this.cockpit.visible = !!m.mode && !m.aim;
    for (let i = 0; i < 2; i++) {
      let o = this.guns[i];
      o.visible = !m.mode && !!i === m.knife;
      if (!o.visible) continue;
      let swing = m.knife ? Math.sin(this.kick * Math.PI) : 0;
      o.position.set(
        hip * (0.167 + Math.cos(m.phase * 0.5) * 0.012 * this.bob) -
          swing * 0.28,
        lerp(-0.171, -0.144, ads) +
          bob * 0.55 -
          reload * 0.12 -
          (m.sprint ? 0.051 : 0) +
          swing * 0.15,
        -0.49 + this.kick * 0.049 - swing * 0.18,
      );
      if (m.pitch < -0.65 && !m.aim) {
        o.position.x += (-m.pitch - 0.65) * 0.39;
        o.position.y -= (-m.pitch - 0.65) * 0.041;
      }
      o.rotation.set(
        this.kick * 0.082 + reload * 0.56 + m.vy * 0.006,
        hip * (0.145 + (m.sprint ? 0.33 : 0)) + swing * 0.55,
        -reload * 1.1 - 0.08 * hip + swing,
      );
      if (i) o.rotation.x += 0.7;
    }
    this.flare.visible = m.flash > 0 && !m.knife;
    this.flare.position.set(0.085 * hip, -0.083 * hip - 0.031, -0.83);
    this.flare.scale.setScalar(m.mode ? 0.52 : 0.32);
    this.flare.material.opacity = hip * 0.8 + 0.17;
    this.fpCam.aspect = c.aspect;
    this.fpCam.updateProjectionMatrix();
    this.r.clearDepth();
    this.r.render(this.front, this.fpCam);
  }
}
