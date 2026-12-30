import { isReducedMotion } from '../animations.js';

const chartRegistry = new WeakMap();

export function renderChart(canvas, config) {
  if (!canvas || !window.Chart) return null;
  const existing = chartRegistry.get(canvas);
  if (existing) existing.destroy();

  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const textColor = isDark ? '#94a3b8' : '#64748b';
  const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.06)';

  const merged = {
    ...config,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: isReducedMotion() ? false : { duration: 850, easing: 'easeOutQuart' },
      plugins: {
        legend: { labels: { color: textColor, boxWidth: 12, padding: 14 } },
        ...(config.options?.plugins || {}),
      },
      scales: config.options?.scales
        ? Object.fromEntries(
            Object.entries(config.options.scales).map(([k, v]) => [
              k,
              {
                ...v,
                ticks: { color: textColor, ...(v.ticks || {}) },
                grid: { color: gridColor, ...(v.grid || {}) },
              },
            ])
          )
        : undefined,
      ...config.options,
    },
  };

  const create = () => {
    const inst = new window.Chart(canvas.getContext('2d'), merged);
    chartRegistry.set(canvas, inst);
  };

  if ('IntersectionObserver' in window && !isReducedMotion()) {
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        create();
        io.disconnect();
      }
    }, { threshold: 0.15 });
    io.observe(canvas);
  } else {
    create();
  }
}
