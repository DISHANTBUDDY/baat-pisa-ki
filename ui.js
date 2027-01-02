// Looks only: touch feedback and the save animation. The app works without it.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $$ = (s) => document.querySelector(s);
  const amount = $$('#amount');
  amount.addEventListener('input', () => { amount.classList.remove('bump'); void amount.offsetWidth; amount.classList.add('bump'); });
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
  // Button to progress: the main button fills, then says Saved.
  new MutationObserver(() => {
    if (!/^Saved( ₹|$)/.test($$('#toast').textContent)) return;
    navigator.vibrate?.([20, 40, 30]);
    const pay = $$('#pay-open');
    const label = $$('#pay-label');
    pay.classList.add('busy');
    label.textContent = 'Saving';
    setTimeout(() => (label.textContent = 'Saved ✓'), still ? 0 : 800);
    setTimeout(() => { pay.classList.remove('busy'); updatePayButton(); }, 1900);
  }).observe($$('#toast'), { childList: true });
})();
