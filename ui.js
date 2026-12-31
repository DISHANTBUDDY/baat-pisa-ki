// Looks only: the moving hero, scroll drift and touch feedback. The app works without it.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wrap = document.querySelector('.hero-wrap');
  const canvas = document.getElementById('flow');

  // ---------- WebGL hero: slow orange ribbons ----------
  const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
  if (gl) {
    const vertex = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
    const fragment = `
      precision mediump float;
      uniform vec2 size; uniform float time; uniform float scroll;
      void main() {
        vec2 uv = gl_FragCoord.xy / size;
        vec3 ink = vec3(0.043);
        vec3 accent = vec3(0.941, 0.392, 0.137);
        vec3 colour = ink;
        for (float i = 0.0; i < 3.0; i++) {
          float y = 0.45 + 0.17 * i
            + 0.13 * sin(uv.x * (3.0 + i) + time * (0.35 + 0.12 * i) + i * 2.0 + scroll * 3.0)
            + 0.05 * sin(uv.x * 9.0 - time * 0.5 + i);
          float d = abs(uv.y - y);
          colour += accent * (0.55 - 0.13 * i) * exp(-d * (9.0 + 4.0 * i));
          colour += accent * 0.5 * smoothstep(0.006, 0.0, d);
        }
        gl_FragColor = vec4(colour, 1.0);
      }`;
    const shader = (type, source) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const p = gl.getAttribLocation(program, 'p');
      gl.enableVertexAttribArray(p);
      gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
      const uniform = (name) => gl.getUniformLocation(program, name);
      const uSize = uniform('size'), uTime = uniform('time'), uScroll = uniform('scroll');
      let visible = true;
      let frame = 0;
      let last = 0;
      const draw = (ms) => {
        frame = 0;
        if (ms - last > 33 || still) { // about 30 frames a second, to save battery
          last = ms;
          const w = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 1.5));
          const h = Math.round(canvas.clientHeight * Math.min(devicePixelRatio, 1.5));
          if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
          gl.uniform2f(uSize, w, h);
          gl.uniform1f(uTime, ms / 1000);
          gl.uniform1f(uScroll, scrollY / 600);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        run();
      };
      // Draw only while the hero is on screen and the app is open.
      const run = () => { if (!still && visible && !document.hidden && !frame) frame = requestAnimationFrame(draw); };
      new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); }).observe(wrap);
      document.addEventListener('visibilitychange', run);
      if (still) requestAnimationFrame(draw);
      run();
    }
  }

  // ---------- scroll drift ----------
  if (!still) addEventListener('scroll', () => wrap.style.setProperty('--drift', Math.min(scrollY * 0.18, 40) + 'px'), { passive: true });

  // Each screen opens from the top.
  document.querySelector('.bar nav').addEventListener('click', () => scrollTo({ top: 0, behavior: 'instant' }));

  // ---------- touch feedback ----------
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
  const amount = document.getElementById('amount');
  amount.addEventListener('input', () => {
    amount.classList.remove('bump');
    void amount.offsetWidth;
    amount.classList.add('bump');
  });
  // A short buzz confirms a save.
  new MutationObserver(() => {
    if (/^Saved/.test(document.getElementById('toast').textContent)) navigator.vibrate?.(30);
  }).observe(document.getElementById('toast'), { childList: true });
})();
