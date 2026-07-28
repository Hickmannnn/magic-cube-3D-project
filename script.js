import * as T from 'https://unpkg.com/three@0.180.0/build/three.module.js';

const c = document.querySelector('#scene'),
  count = document.querySelector('#move-count'),
  shuffle = document.querySelector('#shuffle'),
  undo = document.querySelector('#undo'),
  r = new T.WebGLRenderer({
    canvas: c,
    antialias: true,
    alpha: true
  }),
  s = new T.Scene(),
  cam = new T.PerspectiveCamera(35, 1, .1, 100),
  orbit = new T.Group(),
  root = new T.Group(),
  ray = new T.Raycaster(),
  pt = new T.Vector2(),
  pieces = [],
  clickable = [];

r.setPixelRatio(Math.min(devicePixelRatio, 2));
r.outputColorSpace = T.SRGBColorSpace;
r.toneMapping = T.ACESFilmicToneMapping;
r.toneMappingExposure = 1.12;

s.add(orbit);
orbit.add(root);
root.scale.setScalar(.68);

s.add(new T.HemisphereLight(0xffffff, 0x9aa0aa, 2.5));

let key = new T.DirectionalLight(0xffffff, 3.1);
key.position.set(5, 7, 6);
s.add(key);

let fill = new T.DirectionalLight(0xdde8ff, 1.2);
fill.position.set(-5, 1, -4);
s.add(fill);

let spacing = 1.28,
  bodyGeo = new T.BoxGeometry(1.19, 1.19, 1.19, 5, 5, 5),
  stickerGeo = new T.BoxGeometry(.94, .94, .055, 5, 5, 1),
  black = new T.MeshPhysicalMaterial({
    color: 0x101116,
    roughness: .23,
    metalness: .06,
    clearcoat: .35
  }),
  colors = {
    px: 0x009b48,
    nx: 0x0051ba,
    py: 0xffe500,
    ny: 0xffffff,
    pz: 0xee1b24,
    nz: 0xff6d00
  },
  mats = Object.fromEntries(
    Object.entries(colors).map(([k, v]) => [
      k,
      new T.MeshPhysicalMaterial({
        color: v,
        roughness: .35,
        clearcoat: .22
      })
    ])
  ),
  faces = [
    ['px', new T.Vector3(1, 0, 0), new T.Euler(0, Math.PI / 2, 0)],
    ['nx', new T.Vector3(-1, 0, 0), new T.Euler(0, -Math.PI / 2, 0)],
    ['py', new T.Vector3(0, 1, 0), new T.Euler(-Math.PI / 2, 0, 0)],
    ['ny', new T.Vector3(0, -1, 0), new T.Euler(Math.PI / 2, 0, 0)],
    ['pz', new T.Vector3(0, 0, 1), new T.Euler()],
    ['nz', new T.Vector3(0, 0, -1), new T.Euler(0, Math.PI, 0)]
  ];

for (let x = -1; x < 2; x++)
  for (let y = -1; y < 2; y++)
    for (let z = -1; z < 2; z++) {
      let p = new T.Group();

      p.position.set(x * spacing, y * spacing, z * spacing);
      p.userData.grid = new T.Vector3(x, y, z);
      p.add(new T.Mesh(bodyGeo, black));

      for (let [n, norm, rot] of faces) {
        let show =
          n === 'px' && x === 1 ||
          n === 'nx' && x === -1 ||
          n === 'py' && y === 1 ||
          n === 'ny' && y === -1 ||
          n === 'pz' && z === 1 ||
          n === 'nz' && z === -1;

        if (!show) continue;

        let q = new T.Mesh(stickerGeo, mats[n]);

        q.rotation.copy(rot);
        q.position.copy(norm).multiplyScalar(.61);
        q.userData = {
          faceNormal: norm.clone(),
          piece: p
        };

        p.add(q);
        clickable.push(q);
      }

      root.add(p);
      pieces.push(p);
    }

let dist = 8.5,
  az = .72,
  el = .52,
  state = {
    turning: false,
    start: null,
    last: null,
    hit: null,
    orbit: false,
    history: [],
    moves: 0
  };

function camera() {
  cam.position.set(
    dist * Math.cos(el) * Math.sin(az),
    dist * Math.sin(el),
    dist * Math.cos(el) * Math.cos(az)
  );

  cam.lookAt(0, 0, 0);
}

camera();

function controls() {
  count.textContent = String(state.moves).padStart(2, '0');
  undo.disabled = state.turning || !state.history.length;
  shuffle.disabled = state.turning;
}

function axis(hit) {
  let n = hit.object.userData.faceNormal.clone();

  return n
    .applyQuaternion(hit.object.getWorldQuaternion(new T.Quaternion()))
    .round();
}

function turn(a, layer, dir, opt = {}) {
  if (state.turning) return;

  state.turning = true;
  controls();

  let pivot = new T.Group(),
    sel = pieces.filter(
      p => Math.round(p.userData.grid.dot(a)) === layer
    );

  root.add(pivot);
  sel.forEach(p => pivot.attach(p));

  let start = performance.now(),
    target = dir * Math.PI / 2;

  function anim(now) {
    let t = Math.min(1, (now - start) / 180),
      e = 1 - (1 - t) ** 4;

    pivot.quaternion.setFromAxisAngle(a, target * e);

    if (t < 1) return requestAnimationFrame(anim);

    try {
      pivot.updateMatrixWorld(true);

      sel.forEach(p => {
        root.attach(p);

        p.position
          .divideScalar(spacing)
          .round()
          .multiplyScalar(spacing);

        p.userData.grid
          .copy(p.position)
          .divideScalar(spacing)
          .round();

        let m = new T.Matrix4().makeRotationFromQuaternion(p.quaternion),
          me = m.elements;

        for (let i of [0, 1, 2, 4, 5, 6, 8, 9, 10])
          me[i] = Math.round(me[i]);

        p.quaternion.setFromRotationMatrix(m);
      });

      root.remove(pivot);

      if (opt.record !== false) {
        state.history.push({
          a: a.clone(),
          layer,
          dir
        });

        state.moves++;
      }
    } catch (err) {
      console.error('turn() failed, resetting state', err);
    } finally {
      state.turning = false;
      controls();
      opt.done?.();
    }
  }

  requestAnimationFrame(anim);
}

function hit(e) {
  let b = c.getBoundingClientRect();

  pt.set(
    (e.clientX - b.left) / b.width * 2 - 1,
    -(e.clientY - b.top) / b.height * 2 + 1
  );

  ray.setFromCamera(pt, cam);

  return ray.intersectObjects(clickable)[0];
}

c.addEventListener('pointerdown', e => {
  if (state.turning) return;

  c.setPointerCapture?.(e.pointerId);

  state.hit = hit(e);
  state.start = state.last = {
    x: e.clientX,
    y: e.clientY
  };

  state.orbit = !state.hit || e.button === 2 || e.altKey;
});

c.addEventListener('pointermove', e => {
  if (!state.start || state.turning) return;

  let dx = e.clientX - state.last.x,
    dy = e.clientY - state.last.y,
    d = Math.hypot(
      e.clientX - state.start.x,
      e.clientY - state.start.y
    );

  if (state.orbit) {
    az -= dx * .009;
    el = T.MathUtils.clamp(el + dy * .009, -.95, 1.1);

    camera();

    state.last = {
      x: e.clientX,
      y: e.clientY
    };
  } else if (state.hit && d > 28) {
    let a = axis(state.hit);

    if (Math.abs(a.lengthSq() - 1) > .001) {
      state.start = null;
    } else {
      let layer = Math.round(
          state.hit.object.userData.piece.userData.grid.dot(a)
        ),
        dir =
          (Math.abs(e.clientX - state.start.x) >
          Math.abs(e.clientY - state.start.y)
            ? 1
            : -1) *
          (a.dot(cam.position.clone().normalize()) >= 0 ? -1 : 1);

      turn(a, layer, dir);
      state.start = null;
    }
  }
});

['pointerup', 'pointercancel'].forEach(n =>
  c.addEventListener(n, () => (state.start = null))
);

c.addEventListener('contextmenu', e => e.preventDefault());

function sequence(ms, done) {
  let m = ms.shift();

  if (!m) return done?.();

  turn(m.a, m.layer, m.dir, {
    record: false,
    done: () => sequence(ms, done)
  });
}

shuffle.onclick = () => {
  if (state.turning) return;

  let axes = [
      new T.Vector3(1, 0, 0),
      new T.Vector3(0, 1, 0),
      new T.Vector3(0, 0, 1)
    ],
    ms = [],
    last = '';

  while (ms.length < 24) {
    let i = Math.floor(Math.random() * 3),
      layer = Math.random() < .5 ? -1 : 1,
      k = i + ':' + layer;

    if (k === last) continue;

    last = k;

    ms.push({
      a: axes[i],
      layer,
      dir: Math.random() < .5 ? -1 : 1
    });
  }

  state.history = [];
  state.moves = 0;

  sequence(ms, controls);
  controls();
};

undo.onclick = () => {
  let m = state.history.pop();

  if (!m || state.turning) return;

  state.moves--;

  turn(m.a, m.layer, -m.dir, {
    record: false
  });

  controls();
};

function resize() {
  let b = c.getBoundingClientRect();

  r.setSize(b.width, b.height, false);

  cam.aspect = b.width / b.height;
  cam.updateProjectionMatrix();
}

new ResizeObserver(resize).observe(c);

resize();
controls();

(function frame() {
  r.render(s, cam);
  requestAnimationFrame(frame);
})();