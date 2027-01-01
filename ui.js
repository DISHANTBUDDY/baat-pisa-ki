// Looks only: the 3D coin, motion and touch feedback. The app works without it.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $$ = (s) => document.querySelector(s);
  const wrap = $$('.hero-wrap');
  const box = $$('.coin-box');
  const canvas = $$('#coin');

  // ---------- wordmark: letters rise one by one ----------
  const mark = $$('.wordmark');
  mark.setAttribute('aria-label', mark.textContent);
  mark.replaceChildren(...[...mark.textContent].map((ch, i) => {
    const s = document.createElement('span');
    s.textContent = ch === ' ' ? '\u00a0' : ch;
    s.style.animationDelay = i * 45 + 'ms';
    s.setAttribute('aria-hidden', 'true');
    return s;
  }));

  // ---------- the coin ----------
  let kick = () => {};
  const gl = canvas.getContext('webgl', { antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (gl) startCoin();
  else wrap.classList.add('flat');

  function startCoin() {
    // The face is a height picture: white is raised, black is flat.
    const art = document.createElement('canvas');
    art.width = art.height = 512;
    const paint = () => {
      const c = art.getContext('2d');
      c.fillStyle = '#000'; c.fillRect(0, 0, 512, 512);
      c.strokeStyle = c.fillStyle = '#fff';
      c.filter = 'blur(1.5px)';
      c.lineWidth = 16; c.beginPath(); c.arc(256, 256, 238, 0, 7); c.stroke();
      c.lineWidth = 5; c.beginPath(); c.arc(256, 256, 172, 0, 7); c.stroke();
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '600 250px "Anek Latin", sans-serif';
      c.fillText('₹', 256, 266);
      c.font = '700 40px "Anek Latin", sans-serif';
      const words = 'BAAT PISA KI  ●  BAAT PISA KI  ●  ';
      [...words].forEach((ch, i) => {
        c.save(); c.translate(256, 256); c.rotate((i / words.length) * Math.PI * 2); c.fillText(ch, 0, -204); c.restore();
      });
    };

    const vs = `
      attribute vec3 pos; attribute vec3 nor; attribute vec2 uv;
      uniform float yaw, pitch, aspect, size;
      varying vec3 vN, vT, vB, vP; varying vec2 vUv;
      vec3 turn(vec3 v) {
        float c = cos(yaw), s = sin(yaw); v = vec3(c*v.x + s*v.z, v.y, -s*v.x + c*v.z);
        float d = cos(pitch), e = sin(pitch); v = vec3(v.x, d*v.y - e*v.z, e*v.y + d*v.z);
        float r = -0.16; return vec3(cos(r)*v.x - sin(r)*v.y, sin(r)*v.x + cos(r)*v.y, v.z);
      }
      void main() {
        vec3 p = turn(pos);
        vN = turn(nor);
        vT = turn(vec3(nor.z < 0.0 ? -1.0 : 1.0, 0.0, 0.0));
        vB = turn(vec3(0.0, 1.0, 0.0));
        vP = p; vUv = uv;
        float w = 3.6 - p.z;
        gl_Position = vec4(p.x * 3.6 * size / aspect, p.y * 3.6 * size, -p.z * 0.4 * w, w);
      }`;
    const fs = `
      precision mediump float;
      uniform sampler2D art; uniform float face;
      varying vec3 vN, vT, vB, vP; varying vec2 vUv;
      void main() {
        vec3 n = normalize(vN);
        float h = 0.0;
        if (face > 0.5) {
          float e = 1.0 / 256.0;
          h = texture2D(art, vUv).r;
          float dx = texture2D(art, vUv + vec2(e, 0.0)).r - texture2D(art, vUv - vec2(e, 0.0)).r;
          float dy = texture2D(art, vUv + vec2(0.0, e)).r - texture2D(art, vUv - vec2(0.0, e)).r;
          n = normalize(n - 1.3 * (dx * normalize(vT) + dy * normalize(vB)));
        }
        vec3 eye = normalize(vec3(0.0, 0.0, 3.6) - vP);
        vec3 r = reflect(-eye, n);
        float key = max(dot(n, normalize(vec3(-0.5, 0.7, 0.8))), 0.0);
        float gloss = pow(max(dot(r, normalize(vec3(-0.4, 0.6, 0.7))), 0.0), 24.0);
        float strip = smoothstep(0.25, 0.0, abs(r.x + r.y * 0.5 - 0.35));
        float edge = pow(1.0 - max(dot(n, eye), 0.0), 2.0);
        vec3 maroon = vec3(0.475, 0.043, 0.075);
        vec3 cream = vec3(1.0, 0.941, 0.863);
        vec3 field = cream * (0.7 + 0.34 * key) - vec3(0.08, 0.12, 0.14) * edge - vec3(0.05, 0.09, 0.12) * strip;
        vec3 raised = maroon * (0.75 + 0.55 * key);
        gl_FragColor = vec4(mix(field, raised, smoothstep(0.25, 0.75, h)) + gloss * 0.35, 1.0);
      }`;

    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return wrap.classList.add('flat');
    gl.useProgram(program);

    // Build the coin: front, back and a ridged edge. Each point is x y z, normal, texture spot.
    const N = 180, T = 0.09;
    const front = [], back = [], rim = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      for (const [list, z, flip] of [[front, T, 1], [back, -T, -1]]) {
        for (const [x, y] of [[0, 0], [ca, sa], [cb, sb]]) list.push(x, y, z, 0, 0, flip, 0.5 + 0.5 * x * flip, 0.5 + 0.5 * y);
      }
      const ridge = i % 2 ? 0.5 : -0.5;
      const at = (x, y, z) => [x, y, z, x - y * ridge, y + x * ridge, 0, 0, 0];
      rim.push(...at(ca, sa, T), ...at(ca, sa, -T), ...at(cb, sb, T), ...at(cb, sb, T), ...at(ca, sa, -T), ...at(cb, sb, -T));
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...front, ...back, ...rim]), gl.STATIC_DRAW);
    [['pos', 3, 0], ['nor', 3, 12], ['uv', 2, 24]].forEach(([name, count, offset]) => {
      const l = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, count, gl.FLOAT, false, 32, offset);
    });

    const texture = gl.createTexture();
    const upload = () => {
      paint();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
      gl.generateMipmap(gl.TEXTURE_2D);
    };
    upload();
    const fontsReady = document.fonts.load('600 250px "Anek Latin"', '₹A').then(() => { upload(); kick(0); }).catch(() => {});

    gl.enable(gl.DEPTH_TEST);
    const u = (name) => gl.getUniformLocation(program, name);
    const uYaw = u('yaw'), uPitch = u('pitch'), uAspect = u('aspect'), uSize = u('size'), uFace = u('face');

    let spin = still ? 0 : -Math.PI * 2; // one turn as the app opens
    let speed = 0, held = null, visible = true, frame = 0;

    const draw = (ms) => {
      frame = 0;
      if (held === null) {
        const home = Math.round(spin / (Math.PI * 2)) * Math.PI * 2;
        if (Math.abs(speed) > 0.05) { spin += speed; speed *= 0.95; }
        else spin += (home - spin) * 0.045; // settle with the ₹ facing you
      }
      const ratio = Math.min(devicePixelRatio, 2);
      const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
      if (!w || !h) return run();
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      const scroll = Math.min(scrollY / 500, 1.2);
      gl.uniform1f(uYaw, spin + (still ? 0.3 : Math.sin(ms / 1400) * 0.42) + scroll * 2.4);
      gl.uniform1f(uPitch, (still ? 0.08 : Math.sin(ms / 1900) * 0.12) + scroll * 0.5);
      gl.uniform1f(uAspect, w / h);
      gl.uniform1f(uSize, 0.9);
      gl.uniform1f(uFace, 1); gl.drawArrays(gl.TRIANGLES, 0, N * 6);
      gl.uniform1f(uFace, 0); gl.drawArrays(gl.TRIANGLES, N * 6, N * 6);
      box.classList.add('ready');
      run();
    };
    const run = () => { if (!still && visible && !document.hidden && !frame) frame = requestAnimationFrame(draw); };
    kick = (push) => { if (still) requestAnimationFrame(draw); else { speed += push; run(); } };

    // Swipe sideways on the coin to spin it. Up and down still scrolls the page.
    canvas.addEventListener('pointerdown', (e) => { held = e.clientX; speed = 0; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (held === null) return;
      speed = (e.clientX - held) * 0.012; spin += speed; held = e.clientX;
    });
    const drop = (e) => { if (held !== null && e.type === 'pointerup' && Math.abs(speed) < 0.02) speed = 0.55; held = null; };
    canvas.addEventListener('pointerup', drop);
    canvas.addEventListener('pointercancel', drop);

    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); }).observe(canvas);
    document.addEventListener('visibilitychange', run);
    fontsReady.finally(() => kick(0));
    run();
  }

  // ---------- month total counts up ----------
  const homeBox = $$('#home');
  let shown = 0;
  new MutationObserver(() => {
    const total = homeBox.querySelector('.total');
    if (!total) return;
    const final = total.textContent;
    const target = Number(final.replace(/[^\d.]/g, ''));
    const from = shown;
    shown = target;
    total.style.setProperty('--len', Math.max(final.length, 5));
    if (still || from === target) return;
    const start = performance.now();
    const step = (now) => {
      const k = Math.min((now - start) / 900, 1);
      total.textContent = k < 1 ? '₹' + Math.round(from + (target - from) * (1 - (1 - k) ** 4)).toLocaleString('en-IN') : final;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }).observe(homeBox, { childList: true });

  // ---------- scroll ----------
  if (!still) {
    addEventListener('scroll', () => {
      wrap.style.setProperty('--y', Math.min(scrollY, 600) + 'px');
    }, { passive: true });
  }
  // Each screen opens from the top.
  $$('.bar nav').addEventListener('click', () => scrollTo({ top: 0, behavior: 'instant' }));

  // ---------- touch ----------
  const amount = $$('#amount');
  const bump = () => { amount.classList.remove('bump'); void amount.offsetWidth; amount.classList.add('bump'); };
  amount.addEventListener('input', bump);
  $$('.quick').addEventListener('click', (e) => {
    const add = Number(e.target.dataset.add);
    if (!add) return;
    amount.value = Math.round(((Number(amount.value) || 0) + add) * 100) / 100;
    amount.dispatchEvent(new Event('input', { bubbles: true }));
    navigator.vibrate?.(10);
  });
  document.addEventListener('pointerdown', (e) => {
    const button = e.target.closest('.btn');
    if (!button || still) return;
    const box = button.getBoundingClientRect();
    const size = Math.max(box.width, box.height) * 2;
    const dot = document.createElement('span');
    dot.className = 'ripple';
    dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - box.left - size / 2}px;top:${e.clientY - box.top - size / 2}px`;
    button.append(dot);
    setTimeout(() => dot.remove(), 600);
  });
  // ---------- menus grow from the button that opened them ----------
  function closeMenus(except) {
    document.querySelectorAll('.menu.open').forEach((m) => {
      if (m === except) return;
      m.classList.remove('open');
      document.querySelector(`[data-menu="${m.id}"]`)?.setAttribute('aria-expanded', 'false');
    });
  }
  document.addEventListener('click', (e) => {
    const opener = e.target.closest('[data-menu], .more');
    if (opener) {
      const menu = opener.dataset.menu ? document.getElementById(opener.dataset.menu) : opener.parentElement.querySelector('.menu');
      closeMenus(menu);
      // A row near the bottom opens its menu upwards.
      if (menu.classList.contains('actions')) menu.classList.toggle('up', opener.getBoundingClientRect().bottom > innerHeight - 270);
      opener.setAttribute('aria-expanded', String(menu.classList.toggle('open')));
    } else if (!e.target.closest('.menu') || e.target.closest('.menu button:not(#f-clear)')) {
      closeMenus();
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenus(); });

  // ---------- search that expands ----------
  const search = $$('#search');
  const who = $$('#f-who');
  const openSearch = (open) => { search.classList.toggle('open', open); who.tabIndex = open ? 0 : -1; };
  $$('#search-btn').addEventListener('click', () => {
    const open = !search.classList.contains('open');
    openSearch(open);
    if (open) who.focus();
    else if (who.value) { who.value = ''; who.dispatchEvent(new Event('input')); }
  });
  // The Filter button stays filled while a filter is on.
  new MutationObserver(() => $$('#filter-btn').classList.toggle('on', Boolean($$('#f-day').value || $$('#f-need').value)))
    .observe($$('#f-total'), { childList: true });

  // ---------- magnetic buttons ----------
  if (!still) {
    document.querySelectorAll('.magnet').forEach((b) => {
      const pull = (e) => {
        const r = b.getBoundingClientRect();
        b.style.setProperty('--mx', ((e.clientX - r.left - r.width / 2) * 0.08).toFixed(1) + 'px');
        b.style.setProperty('--my', ((e.clientY - r.top - r.height / 2) * 0.28).toFixed(1) + 'px');
      };
      const release = () => { b.style.removeProperty('--mx'); b.style.removeProperty('--my'); };
      b.addEventListener('pointermove', pull);
      b.addEventListener('pointerdown', pull);
      for (const type of ['pointerleave', 'pointerup', 'pointercancel']) b.addEventListener(type, release);
    });
  }

  // ---------- button to progress: Pay fills up, then says Saved ----------
  new MutationObserver(() => {
    if (!/^Saved( ₹|$)/.test($$('#toast').textContent)) return;
    navigator.vibrate?.([20, 40, 30]);
    const pay = $$('#pay-open');
    pay.classList.add('busy');
    pay.textContent = 'Saving';
    setTimeout(() => { pay.textContent = 'Saved ✓'; kick(1.1); }, still ? 0 : 850);
    setTimeout(() => {
      pay.classList.remove('busy');
      pay.textContent = 'Pay';
      if (!$$('#tab-pay').hidden) scrollTo({ top: 0, behavior: still ? 'instant' : 'smooth' });
    }, 1900);
  }).observe($$('#toast'), { childList: true });
})();
