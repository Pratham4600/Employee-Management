import { restoreSession } from './auth.js';
import { navigate } from './router.js';
import {
  applyMotionPreference,
  hideSplashLoader,
  initParallax,
  rippleEffect,
  initAvatarPopovers,
} from './animations.js';
import { initCommandPalette } from './components/command_palette.js';

function initTheme() {
  const saved = localStorage.getItem('ems_theme');
  const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = saved || (sysDark ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', theme);
}

async function boot() {
  initTheme();
  applyMotionPreference();
  rippleEffect();
  initParallax();
  initAvatarPopovers();
  initCommandPalette();

  try {
    await restoreSession();
    await navigate();
  } finally {
    hideSplashLoader();
  }

  window.addEventListener('hashchange', () => {
    navigate();
  });
}

boot();
