/**
 * IT-EMS Reusable Motion & Animation Layer (Section 8.1)
 * Honors @media (prefers-reduced-motion: reduce) and manual Settings toggle.
 */

export function isReducedMotion() {
  const manual = localStorage.getItem('ems_reduce_motion') === 'true' || localStorage.getItem('ems_reduced_motion') === 'true';
  const sys = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return manual || sys;
}

export function setReducedMotion(enabled) {
  localStorage.setItem('ems_reduce_motion', enabled ? 'true' : 'false');
  localStorage.setItem('ems_reduced_motion', enabled ? 'true' : 'false');
  document.documentElement.setAttribute('data-reduced-motion', enabled ? 'true' : 'false');
  document.body.classList.toggle('reduce-motion', !!enabled);
}

export function applyMotionPreference() {
  const enabled = localStorage.getItem('ems_reduce_motion') === 'true' || localStorage.getItem('ems_reduced_motion') === 'true';
  document.documentElement.setAttribute('data-reduced-motion', enabled ? 'true' : 'false');
  document.body.classList.toggle('reduce-motion', enabled);
}

const bootStart = performance.now();
export function hideSplashLoader() {
  const splash = document.getElementById('app-splash') || document.getElementById('splash-loader');
  if (!splash) return;
  const elapsed = performance.now() - bootStart;
  const wait = Math.max(0, 620 - elapsed);
  setTimeout(() => {
    splash.classList.add('hidden');
    splash.classList.add('hide');
  }, isReducedMotion() ? 0 : wait);
}

setTimeout(() => {
  const splash = document.getElementById('app-splash') || document.getElementById('splash-loader');
  if (splash) {
    splash.classList.add('hidden');
    splash.classList.add('hide');
  }
}, 2800);

let loaderTimer = null;
export function startTopLoader() {
  const el = document.getElementById('top-loader') || document.getElementById('route-progress');
  if (!el) return;
  clearTimeout(loaderTimer);
  el.classList.add('active');
  el.style.width = '28%';
  loaderTimer = setTimeout(() => { el.style.width = '72%'; }, 120);
}

export function finishTopLoader() {
  const el = document.getElementById('top-loader') || document.getElementById('route-progress');
  if (!el) return;
  clearTimeout(loaderTimer);
  el.style.width = '100%';
  setTimeout(() => {
    el.classList.remove('active');
    el.style.width = '0%';
  }, 220);
}

export const startRouteProgress = startTopLoader;
export const doneRouteProgress = finishTopLoader;

export function revealOnScroll(root = document) {
  const els = root.querySelectorAll('[data-reveal]');
  if (!els.length) return;
  if (isReducedMotion() || !('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('revealed'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const delay = Number(entry.target.dataset.delay || 0);
          setTimeout(() => entry.target.classList.add('revealed'), delay);
          io.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08 }
  );
  els.forEach((el, idx) => {
    if (!el.dataset.delay && el.dataset.stagger !== undefined) {
      el.dataset.delay = String(Math.min(idx * 55, 450));
    }
    io.observe(el);
  });
}

export function initTilt(root = document) {
  if (isReducedMotion()) return;
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (isTouch || window.innerWidth < 768) return;
  const targets = root.querySelectorAll('[data-tilt]');
  if (!targets.length) return;
  if (window.VanillaTilt) {
    window.VanillaTilt.init(Array.from(targets), {
      max: 7,
      speed: 450,
      glare: true,
      'max-glare': 0.14,
      scale: 1.015,
    });
  }
}

let parallaxBound = false;
export function initParallax() {
  if (parallaxBound) return;
  parallaxBound = true;
  let rafId = null;

  const update = (scrollY, mouseX, mouseY) => {
    if (isReducedMotion() || window.innerWidth < 768) return;
    document.querySelectorAll('[data-parallax]').forEach((el) => {
      const speed = parseFloat(el.dataset.parallax || '0.2');
      const y = -(scrollY * speed * 0.25) + mouseY * speed * 25;
      const x = mouseX * speed * 25;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    });
  };

  let lastX = 0;
  let lastY = 0;
  window.addEventListener('scroll', () => {
    const topbar = document.querySelector('.topbar');
    if (topbar) topbar.classList.toggle('scrolled', window.scrollY > 10);
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      update(window.scrollY, lastX, lastY);
      rafId = null;
    });
  }, { passive: true });

  window.addEventListener('mousemove', (e) => {
    lastX = (e.clientX / window.innerWidth) - 0.5;
    lastY = (e.clientY / window.innerHeight) - 0.5;
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      update(window.scrollY, lastX, lastY);
      rafId = null;
    });
  }, { passive: true });
}

export function countUp(root = document) {
  const els = root.querySelectorAll('[data-count]');
  els.forEach((el) => {
    const target = Number(el.dataset.count || 0);
    const prefix = el.dataset.prefix || '';
    const suffix = el.dataset.suffix || '';
    const format = (val) => `${prefix}${Math.round(val).toLocaleString('en-IN')}${suffix}`;

    if (isReducedMotion() || target === 0) {
      el.textContent = format(target);
      return;
    }

    const duration = 650;
    const start = performance.now();
    const step = (now) => {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = format(target * eased);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

export function rippleEffect() {
  document.addEventListener('click', (e) => {
    if (isReducedMotion()) return;
    const btn = e.target.closest('.btn, .kpi-card');
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const circle = document.createElement('span');
    const diameter = Math.max(rect.width, rect.height);
    circle.style.width = circle.style.height = `${diameter}px`;
    circle.style.left = `${e.clientX - rect.left - diameter / 2}px`;
    circle.style.top = `${e.clientY - rect.top - diameter / 2}px`;
    circle.className = 'ripple-wave';
    btn.appendChild(circle);
    setTimeout(() => circle.remove(), 580);
  });
}

export function celebrateBurst(anchorEl) {
  if (isReducedMotion()) return;
  if (!anchorEl || typeof anchorEl === 'string') {
    const msg = typeof anchorEl === 'string' ? anchorEl : 'Completed!';
    const burst = document.createElement('div');
    burst.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:99999;pointer-events:none;background:var(--surface);border:2px solid var(--success);padding:16px 28px;border-radius:18px;box-shadow:var(--shadow-lg);display:flex;align-items:center;gap:12px;font-weight:700;font-size:16px;';
    burst.innerHTML = `<i class="bi bi-patch-check-fill text-success" style="font-size:28px;"></i><span>${msg}</span>`;
    document.body.appendChild(burst);
    setTimeout(() => burst.remove(), 1400);
    return;
  }
  const rect = anchorEl.getBoundingClientRect();
  const colors = ['#4f46e5', '#0d9488', '#10b981', '#f59e0b', '#ec4899'];
  for (let i = 0; i < 16; i++) {
    const dot = document.createElement('span');
    dot.style.cssText = `position:fixed;left:${rect.left + rect.width / 2}px;top:${rect.top + rect.height / 2}px;width:8px;height:8px;border-radius:50%;background:${colors[i % colors.length]};pointer-events:none;z-index:9999;`;
    document.body.appendChild(dot);
    const angle = (Math.PI * 2 * i) / 16;
    const dist = 36 + Math.random() * 44;
    dot.animate(
      [
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px) scale(0)`, opacity: 0 },
      ],
      { duration: 650, easing: 'cubic-bezier(.22,1,.36,1)' }
    ).onfinish = () => dot.remove();
  }
}

export const celebrateSuccess = celebrateBurst;

export function setButtonLoading(btn, isLoading, successText = null) {
  if (!btn) return;
  if (isLoading) {
    btn.dataset.origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span style="display:inline-block;width:14px;height:14px;border:2px solid rgba(255,255,255,.4);border-top-color:#fff;border-radius:50%;animation:spin .7s linear infinite;"></span> Working...`;
  } else {
    btn.disabled = false;
    if (successText) {
      btn.innerHTML = `<i class="bi bi-check-circle-fill"></i> ${successText}`;
      setTimeout(() => {
        if (btn.dataset.origHtml) btn.innerHTML = btn.dataset.origHtml;
      }, 1100);
    } else if (btn.dataset.origHtml) {
      btn.innerHTML = btn.dataset.origHtml;
    }
  }
}

export function initAvatarPopovers() {
  const pop = document.getElementById('avatar-popover');
  if (!pop) return;
  document.addEventListener('mouseover', (e) => {
    const av = e.target.closest('.avatar[data-pop-name]');
    if (!av) return;
    const rect = av.getBoundingClientRect();
    pop.innerHTML = `
      <div class="fw-bold">${av.dataset.popName}</div>
      <div class="text-xs muted">${av.dataset.popRole || ''}</div>
      <div class="text-xs mt-1"><i class="bi bi-building"></i> ${av.dataset.popDept || ''}</div>
      ${av.dataset.popLaptop ? `<div class="text-xs mt-1"><i class="bi bi-laptop"></i> ${av.dataset.popLaptop}</div>` : ''}
    `;
    pop.hidden = false;
    pop.style.left = `${Math.min(window.innerWidth - 265, rect.left)}px`;
    pop.style.top = `${rect.bottom + 8}px`;
  });
  document.addEventListener('mouseout', (e) => {
    if (e.target.closest('.avatar[data-pop-name]')) {
      pop.hidden = true;
    }
  });
}

export function hydratePageMotion(root = document) {
  revealOnScroll(root);
  initTilt(root);
  countUp(root);
}

export const initPageEffects = hydratePageMotion;
