// A built-in test motion on the fitted game skeleton, to see how the model bends before exporting:
// arms up, elbows, marching, head and spine turns, fingers. Bends use the game bones' own axes.
import * as THREE from "three";

const LOOP = 10;
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const LOCAL_Y = new THREE.Vector3(0, 1, 0);
const rad = THREE.MathUtils.degToRad;

// 0 outside [a, b], rising to 1 in the middle.
const bump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a)) ** 2);

export class TestMotion {
  constructor(fitted) {
    this.fitted = fitted;
    this.time = 0;
    this.touched = [...fitted.bones.keys()].filter((n) => /^SKEL_/.test(n));
  }

  rest() {
    for (const n of this.touched) this.fitted.bones.get(n).quaternion.copy(this.fitted.restLocal.get(n));
    this.fitted.root.updateMatrixWorld(true);
  }

  turnWorld(name, axis, angle) {
    const b = this.fitted.bones.get(name);
    if (!b || !angle) return;
    const wq = b.getWorldQuaternion(new THREE.Quaternion());
    const pq = b.parent.getWorldQuaternion(new THREE.Quaternion());
    const q = new THREE.Quaternion().setFromAxisAngle(axis, angle).multiply(wq);
    b.quaternion.copy(pq.invert().multiply(q));
    b.updateMatrixWorld(true);
  }

  turnLocal(name, axis, angle) {
    const b = this.fitted.bones.get(name);
    if (!b || !angle) return;
    b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
    b.updateMatrixWorld(true);
  }

  update(dt) {
    this.time = (this.time + dt) % LOOP;
    const t = this.time;
    this.rest();
    const raise = bump(t, 0, 2.5) * rad(75);
    this.turnWorld("SKEL_L_UpperArm", Z, raise);
    this.turnWorld("SKEL_R_UpperArm", Z, -raise);
    const elbow = bump(t, 2.5, 5) * rad(100);
    this.turnLocal("SKEL_L_Forearm", LOCAL_Y, elbow);
    this.turnLocal("SKEL_R_Forearm", LOCAL_Y, elbow);
    for (const [side, a, b] of [["L", 5, 6.25], ["R", 6.25, 7.5]]) {
      const lift = bump(t, a, b);
      this.turnWorld(`SKEL_${side}_Thigh`, X, -lift * rad(70));
      this.turnWorld(`SKEL_${side}_Calf`, X, lift * rad(95));
    }
    const look = Math.sin((Math.PI * 2 * (t - 7.5)) / 2.5) * bump(t, 7.5, 10);
    this.turnWorld("SKEL_Spine3", Y, look * rad(20));
    this.turnWorld("SKEL_Head", Y, look * rad(35));
    const curl = bump(t, 7.5, 10) * rad(60);
    for (const s of ["L", "R"]) {
      for (const n of ["01", "02"]) this.turnLocal(`SKEL_${s}_Finger${n}`, LOCAL_Y, -curl * 0.6);
      for (let f = 1; f <= 4; f++) for (let j = 1; j <= 3; j++) this.turnLocal(`SKEL_${s}_Finger${f}${j}`, LOCAL_Y, -curl);
    }
  }
}
