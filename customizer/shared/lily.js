// The GlowFlora lily: the finished pose of the fold-by-fold paper lily, on a 100 mm sheet. 55 mm from its closed point to the petal tips
// and 56 mm across. Points at +z, with the closed point at the origin.
import * as THREE from "three";
import { position, normal, index } from "./lily-data.js";

export const LILY = { height: 54.6, across: 56.2, rim: 47.8 };    // mm; rim: where the petals bend out
/** The closed part is a square cone with its flat sides toward x and y: how far its outside is from the axis, at height z and angle a. */
export const lilyRadius = (z, a) => (Math.max(0, z) * 0.208) / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));

/** @param {number} [size] times the 100 mm sheet */
export function lilyGeometry(size = 1) {
  const g = new THREE.BufferGeometry(), uv = new Float32Array(index.length * 2);
  g.setAttribute("position", new THREE.Float32BufferAttribute(position.map((v) => (v / 100) * size), 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal.map((v) => v / 100), 3));
  g.setIndex(index);
  const flat = g.toNonIndexed(), p = flat.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3();
  // the grain of the print lies in each face, level with the ground
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    b.cross(c).normalize();
    across.set(-b.y, b.x, 0); if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
    up.crossVectors(b, across.normalize());
    for (let k = i; k < i + 3; k++) { a.fromBufferAttribute(p, k); uv[k * 2] = a.dot(across) / 8; uv[k * 2 + 1] = a.dot(up) / 8; }
  }
  flat.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  flat.computeBoundingSphere();
  return flat;
}
