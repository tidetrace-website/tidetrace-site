/* TideTrace — 3D model viewer (three.js UMD, no external loaders).
   If assets/model.obj exists it is loaded; otherwise a procedural massing model is built. */
(function () {
  "use strict";

  const COL = {
    hull: 0xe6ebe8,
    hullShade: 0xcfd8d4,
    dark: 0x1b2a32,
    deck: 0x101c23,
    orange: 0xd8632f,
    green: 0x4f8f43,
    blue: 0x2f5fc4,
    steel: 0x9aa7ab,
    water: 0x0b2432
  };

  const PARTS = [
    { id: "thruster", label: "Twin thrusters", note: "Stern-mounted; steer by varying thrust either side.", view: [2.55, 0.42] },
    { id: "leg", label: "Six curved legs", note: "Three per side; rotate down to walk up a gentle ramp.", view: [-1.35, 0.30] },
    { id: "sampler", label: "Water sampler", note: "Propeller → spur gear → rack pushes one syringe.", view: [-0.7, 1.25] },
    { id: "camera", label: "Bow camera", note: "Looks ahead for floating litter; guide wings funnel it in.", view: [0.05, 0.30] }
  ];

  const canvas = document.getElementById("viewer-canvas");
  if (!canvas || !window.THREE) return;

  const host = canvas.parentElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 16 / 10, 0.1, 100);

  // lighting
  scene.add(new THREE.HemisphereLight(0xdff2f5, 0x0b1a22, 2.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(6, 9, 7);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fd8e2, 1.1);
  rim.position.set(-7, 4, -6);
  scene.add(rim);

  const group = new THREE.Group();
  scene.add(group);
  const procedural = new THREE.Group();
  group.add(procedural);

  const mat = (c, r = 0.55, m = 0.05) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });

  const materials = {
    hull: mat(COL.hull, 0.5, 0.08),
    hullShade: mat(COL.hullShade, 0.6, 0.05),
    dark: mat(COL.dark, 0.6, 0.15),
    deck: mat(COL.deck, 0.7, 0.1),
    orange: mat(COL.orange, 0.45, 0.1),
    green: mat(COL.green, 0.55, 0.05),
    blue: mat(COL.blue, 0.5, 0.05),
    steel: mat(COL.steel, 0.35, 0.6)
  };

  const pickables = { thruster: [], leg: [], sampler: [], camera: [] };

  /* ---------- procedural massing model ---------- */
  function hullShape(w, l, bow) {
    // plan view: pointed bow, flat transom
    const s = new THREE.Shape();
    const hw = w / 2, hl = l / 2;
    s.moveTo(-hw, -hl);
    s.lineTo(hw, -hl);
    s.lineTo(hw, hl * 0.45);
    s.quadraticCurveTo(hw * 0.72, hl * 0.85, 0, hl);
    s.quadraticCurveTo(-hw * 0.72, hl * 0.85, -hw, hl * 0.45);
    s.lineTo(-hw, -hl);
    return s;
  }

  function slab(shape, height, bevel, material) {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: height, bevelEnabled: !!bevel, bevelSize: bevel || 0,
      bevelThickness: bevel || 0, bevelSegments: 3, curveSegments: 24
    });
    g.rotateX(-Math.PI / 2);
    return new THREE.Mesh(g, material);
  }

  function buildProcedural() {
    const W = 3.0, L = 5.4;

    // hull: big slab + a shallower bottom slab to fake a chine
    const hullTop = slab(hullShape(W, L, 1), 0.52, 0.1, materials.hull);
    procedural.add(hullTop);
    const bottom = slab(hullShape(W * 0.86, L * 0.94, 1), 0.34, 0.06, materials.hullShade);
    bottom.position.y = -0.40;
    procedural.add(bottom);

    // deck plate
    const deck = slab(hullShape(W * 0.9, L * 0.9, 1), 0.06, 0, materials.hull);
    deck.position.y = 0.52;
    procedural.add(deck);

    // electronics bay
    const bay = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 1.5), materials.deck);
    bay.position.set(-0.1, 0.86, -0.2);
    procedural.add(bay);

    const pi = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 1.0), materials.green);
    pi.position.set(0.34, 1.1, -0.1);
    procedural.add(pi);

    const batt = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.34, 0.9), materials.blue);
    batt.position.set(-0.62, 1.06, -0.15);
    procedural.add(batt);

    // twin thrusters at the stern
    [-0.95, 0.95].forEach((x) => {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.15, 18), materials.dark);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(x, -0.12, -L * 0.42);
      procedural.add(pod);
      pickables.thruster.push(pod);
      const prop = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 6, 16), materials.orange);
      prop.position.set(x, -0.12, -L * 0.42 - 0.62);
      procedural.add(prop);
      pickables.thruster.push(prop);
    });

    // six legs: three a side, curved
    [-1, 1].forEach((side) => {
      for (let i = 0; i < 3; i++) {
        const leg = new THREE.Group();
        const servo = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.3), materials.green);
        servo.position.set(0, 0, 0);
        leg.add(servo);

        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, -0.05, 0),
          new THREE.Vector3(0.16 * side, -0.42, 0.12),
          new THREE.Vector3(0.2 * side, -0.72, 0.42)
        ]);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.075, 8, false), materials.hullShade);
        leg.add(tube);
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), materials.dark);
        foot.position.set(0.2 * side, -0.72, 0.42);
        leg.add(foot);

        leg.position.set(side * (W * 0.34), 0.2, -1.5 + i * 1.5);
        procedural.add(leg);
        pickables.leg.push(servo, tube, foot);
      }
    });

    // sampler: gear + rack + syringe on the port side
    const gear = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 18), materials.steel);
    gear.position.set(-1.05, 0.74, 0.55);
    procedural.add(gear);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.09), materials.steel);
    rack.position.set(-0.55, 0.74, 0.78);
    procedural.add(rack);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.8, 16), materials.hull);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(-0.05, 0.72, 0.95);
    procedural.add(barrel);
    const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 10), materials.orange);
    plunger.rotation.z = Math.PI / 2;
    plunger.position.set(-0.5, 0.72, 0.95);
    procedural.add(plunger);
    pickables.sampler.push(gear, rack, barrel, plunger);

    // bow camera
    const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.34), materials.dark);
    camBody.position.set(0, 1.0, 2.0);
    procedural.add(camBody);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 16), materials.steel);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 1.0, 2.2);
    procedural.add(lens);
    pickables.camera.push(camBody, lens);

    // guide wings
    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 1.5), materials.hullShade);
      wing.position.set(side * 0.75, 0.66, 2.15);
      wing.rotation.y = side * 0.28;
      procedural.add(wing);
    });

    group.position.y = -0.1;
    procedural.position.y = 0;
    focusCamera();
  }

  /* ---------- optional real model (OBJ) ---------- */
  /* ---------- real mesh (embedded as base64, so file:// works) ---------- */
  function decodeEmbedded() {
    const M = window.TIDETRACE_MODEL;
    const b64 = window.TIDETRACE_MESH;
    if (!M || !b64) return null;

    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    const qpos = new Int16Array(bytes.buffer, 0, M.posBytes / 2);
    const idx = M.idxBits === 32
      ? new Uint32Array(bytes.buffer, M.posBytes, M.idxBytes / 4)
      : new Uint16Array(bytes.buffer, M.posBytes, M.idxBytes / 2);

    const pos = new Float32Array(M.v * 3);
    for (let i = 0; i < pos.length; i++) {
      pos[i] = qpos[i] / M.q + M.min[i % 3];
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const solid = mat(0xdfe7e4, 0.62, 0.06);
    const mesh = new THREE.Mesh(geo, solid);
    const s = 3.4 / geo.boundingSphere.radius;
    mesh.scale.setScalar(s);
    return mesh;
  }

  /* ---------- camera / interaction ---------- */
  const state = { theta: -0.62, phi: 0.92, radius: 9.4, targetY: 0.35, auto: true };
  let dragging = false, lastX = 0, lastY = 0, idle = 0;

  function focusCamera() {
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    state.radius = Math.max(size.x, size.z) * 1.85;
    state.targetY = (box.min.y + box.max.y) / 2;
  }

  function applyCamera() {
    const r = state.radius;
    camera.position.set(
      r * Math.cos(state.phi) * Math.sin(state.theta),
      state.targetY + r * Math.sin(state.phi),
      r * Math.cos(state.phi) * Math.cos(state.theta)
    );
    camera.lookAt(0, state.targetY, 0);
  }

  canvas.addEventListener("pointerdown", (e) => {
    dragging = true; state.auto = false; idle = 0;
    lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    state.theta -= (e.clientX - lastX) * 0.007;
    state.phi = Math.max(0.18, Math.min(1.35, state.phi + (e.clientY - lastY) * 0.005));
    lastX = e.clientX; lastY = e.clientY;
    applyCamera();
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach((ev) =>
    canvas.addEventListener(ev, () => { dragging = false; idle = 0; })
  );
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    state.radius = Math.max(4.2, Math.min(18, state.radius + e.deltaY * 0.004));
    state.auto = false; idle = 0;
    applyCamera();
  }, { passive: false });

  /* ---------- part buttons / highlighting ---------- */
  let realMesh = false;
  const list = document.getElementById("viewer-parts");
  let active = null;

  function clearHighlight() {
    Object.values(pickables).flat().forEach((m) => {
      if (m.userData.baseEmissive === undefined) m.userData.baseEmissive = m.material.emissive ? m.material.emissive.getHex() : 0;
      if (m.material && m.material.emissive) m.material.emissive.setHex(m.userData.baseEmissive);
    });
    active = null;
    list.querySelectorAll("button").forEach((b) => b.classList.remove("on"));
  }

  function highlight(id) {
    clearHighlight();
    active = id;
    (pickables[id] || []).forEach((m) => {
      if (m.material && m.material.emissive !== undefined) m.material.emissive.setHex(0x2a6f7a);
    });
    const btn = list.querySelector('[data-part="' + id + '"]');
    if (btn) btn.classList.add("on");
  }

  if (list) {
    PARTS.forEach((p) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.part = p.id;
      b.innerHTML = '<span class="k"></span><strong></strong><small></small>';
      b.querySelector(".k").textContent = String(PARTS.indexOf(p) + 1).padStart(2, "0");
      b.querySelector("strong").textContent = p.label;
      b.querySelector("small").textContent = p.note;
      b.addEventListener("click", () => {
        state.auto = false; idle = 0;
        if (realMesh && p.view) {
          list.querySelectorAll("button").forEach((x) => x.classList.remove("on"));
          b.classList.add("on");
          state.goal = { theta: p.view[0], phi: p.view[1] };
          return;
        }
        if (active === p.id) { clearHighlight(); return; }
        highlight(p.id);
      });
      list.appendChild(b);
    });
  }

  /* ---------- loop ---------- */
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);

  // real assembly if the packed mesh is on the page, massing model otherwise
  let real = null;
  try {
    real = decodeEmbedded();
  } catch (err) {
    real = null;
  }
  if (real) {
    realMesh = true;
    group.remove(procedural);
    group.add(real);
    host.classList.add("real-model");
    focusCamera();
  } else {
    try {
      buildProcedural();
    } catch (err) {
      /* nothing to show */
    }
  }

  resize();
  applyCamera();

  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) state.auto = false;

  let t0 = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
    if (state.goal) {
      state.theta += (state.goal.theta - state.theta) * Math.min(1, dt * 3.2);
      state.phi += (state.goal.phi - state.phi) * Math.min(1, dt * 3.2);
      if (Math.abs(state.goal.theta - state.theta) < 0.002 && Math.abs(state.goal.phi - state.phi) < 0.002) {
        state.goal = null;
      }
    }
    if (state.auto) state.theta += dt * 0.12;
    if (!dragging) idle += dt;
    if (idle > 12 && !reduce) state.auto = true;
    applyCamera();
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  host.classList.add("ready");
})();
