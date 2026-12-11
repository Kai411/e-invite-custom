/* Flower cursor: on a mouse or trackpad, hovering anything you can click swaps the arrow for one of the
   doodle-flower patches (#df-daisy, which the page already has), turning slowly. Touch screens never see it.
   Cheap on purpose: one fixed element, transform-only moves batched into requestAnimationFrame, nothing runs
   while the pointer is over plain content, and prefers-reduced-motion keeps the flower still.
   assets/* is cached as immutable, so bump the ?v= on the <script> tag after changing this file. */
(() => {
  if (!matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  if (!document.getElementById('df-daisy')) return;

  const HOT = 'a[href],button:not(:disabled),[role=button],summary,select,'
    + 'input:is([type=radio],[type=checkbox],[type=submit],[type=button],[type=range]),'
    + 'label:has(input:is([type=radio],[type=checkbox])),.ready .gatewrap,[data-flower-cursor]';
  const NOT = '.show.calm,[data-no-flower-cursor]';

  const css = document.createElement('style');
  css.textContent = '.fcur{position:fixed;left:0;top:0;z-index:2147483647;width:30px;height:30px;margin:-15px 0 0 -15px;'
    + 'pointer-events:none;opacity:0;transition:opacity .16s;will-change:transform,opacity;contain:layout style size}'
    + '.fcur.on{opacity:1}'
    + '.fcur svg{display:block;width:100%;height:100%;overflow:visible;animation:fcur-turn 7s linear infinite paused}'
    + '.fcur.on svg{animation-play-state:running}'
    + '@keyframes fcur-turn{to{rotate:360deg}}'
    + '.fcur-hot,.fcur-hot *{cursor:none!important}'
    + '@media (prefers-reduced-motion:reduce){.fcur svg{animation:none}}';
  document.head.append(css);

  const el = document.createElement('div');
  el.className = 'fcur';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<svg viewBox="0 0 40 40"><use href="#df-daisy"/></svg>';
  document.body.append(el);

  let x = -99, y = -99, hot = null, frame = 0;
  const place = () => { frame = 0; el.style.transform = `translate3d(${x}px,${y}px,0)`; };
  const off = () => {
    if (!hot) return;
    hot.classList.remove('fcur-hot'); hot = null; el.classList.remove('on');
  };
  const on = t => {
    if (hot === t) return;
    off(); hot = t; t.classList.add('fcur-hot');
    // A modal <dialog> (the photo lightbox) sits in the top layer, above any z-index: ride inside it while it's open.
    const host = t.closest('dialog[open]') || document.body;
    if (el.parentNode !== host) host.append(el);
    place(); el.classList.add('on');
  };
  const check = e => {
    if (e.pointerType && e.pointerType !== 'mouse') return off();
    const t = e.target instanceof Element ? e.target.closest(HOT) : null;
    t && !t.closest(NOT) ? on(t) : off();
  };

  addEventListener('pointermove', e => {
    x = e.clientX; y = e.clientY;
    if (!hot) return;
    if (hot.closest(NOT)) return off();
    if (!frame) frame = requestAnimationFrame(place);
  }, { passive: true });
  addEventListener('pointerover', e => { x = e.clientX; y = e.clientY; check(e); }, { passive: true });
  document.addEventListener('pointerleave', off);
  addEventListener('blur', off);
  // Things that change under a still pointer: a click that opens/closes the lightbox, the gate opening, scrolling.
  addEventListener('click', () => requestAnimationFrame(() => {
    const t = document.elementFromPoint(x, y); if (t) check({ target: t });
  }));
  addEventListener('scroll', () => { if (hot) off(); }, { passive: true });
})();
