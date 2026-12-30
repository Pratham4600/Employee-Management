import { api } from '../api.js';
import { login } from '../auth.js';
import { hydratePageMotion } from '../animations.js';
import { showToast } from '../components/toast.js';
import { openModal } from '../components/modal.js';
import { navigate } from '../router.js';

export function renderLoginPage(root) {
  root.innerHTML = `
    <div class="login-page">
      <div class="login-grid-lines"></div>
      <div class="aurora-blob blob-1" data-parallax="0.12"></div>
      <div class="aurora-blob blob-2" data-parallax="-0.1"></div>

      <section class="login-hero-3d" data-reveal="fade-up">
        <span class="badge badge-info" style="background:rgba(255,255,255,.14);color:#fff;margin-bottom:14px;">
          <i class="bi bi-stars"></i> TechNova Solutions Pvt. Ltd. • Vadodara HQ
        </span>
        <h1 style="font-size:clamp(28px, 4vw, 46px);line-height:1.12;margin-bottom:14px;" id="login-headline">
          Enterprise <span style="background:linear-gradient(90deg,#60a5fa,#2dd4bf);-webkit-background-clip:text;-webkit-text-fill-color:transparent;">People, Payroll &amp; IT Assets</span> in One Command Center
        </h1>
        <p style="color:rgba(255,255,255,.78);max-width:560px;font-size:15.5px;">
          Pre-loaded with 55 Indian IT professionals, 109+ tracked laptops &amp; peripherals, 6 months of processed payroll, 90 days of attendance, and role-based access control.
        </p>

        <div class="floating-stack" id="hero-3d-stack">
          <div class="glass-stat-card" data-tilt>
            <div class="text-xs" style="opacity:.75">WORKFORCE</div>
            <div style="font-size:24px;font-weight:800;margin:4px 0" data-count="55">55</div>
            <div class="text-xs" style="color:#5eead4">8 Engineering &amp; Delivery Depts</div>
          </div>
          <div class="glass-stat-card" data-tilt>
            <div class="text-xs" style="opacity:.75">IT ASSET INVENTORY</div>
            <div style="font-size:24px;font-weight:800;margin:4px 0" data-count="109">109</div>
            <div class="text-xs" style="color:#93c5fd">Laptops, Monitors, Kits &amp; QR</div>
          </div>
          <div class="glass-stat-card" data-tilt>
            <div class="text-xs" style="opacity:.75">PAYROLL &amp; PDF</div>
            <div style="font-size:24px;font-weight:800;margin:4px 0">6 Months</div>
            <div class="text-xs" style="color:#fcd34d">Payslip &amp; Handover PDFs</div>
          </div>
          <div class="glass-stat-card" data-tilt>
            <div class="text-xs" style="opacity:.75">SHOWCASE PROFILE</div>
            <div style="font-size:18px;font-weight:700;margin:6px 0">EMP-0007 • Riya Patel</div>
            <div class="text-xs" style="color:#f9a8d4">AST-00112 Dell Latitude 5440</div>
          </div>
        </div>
      </section>

      <section class="login-card" data-reveal="zoom-in">
        <div class="flex-between mb-2">
          <div class="flex-center">
            <div class="brand-mark"><i class="bi bi-cpu-fill"></i></div>
            <div>
              <h2 style="margin:0;font-size:20px;">Sign in to IT-EMS</h2>
              <div class="text-xs muted">Enter your work email and password</div>
            </div>
          </div>
        </div>

        <form id="login-form" novalidate class="mt-2" autocomplete="off">
          <div class="field-float">
            <input type="email" id="login-email" placeholder=" " required value="" autocomplete="off" />
            <label for="login-email">Work Email</label>
          </div>
          <div class="field-float">
            <input type="password" id="login-password" placeholder=" " required value="" autocomplete="new-password" />
            <label for="login-password">Password</label>
          </div>
          <div class="flex-between mb-2">
            <label class="flex-center text-sm" style="cursor:pointer;white-space:nowrap;">
              <input type="checkbox" id="login-remember" /> Remember me
            </label>
            <button type="button" class="btn btn-sm" id="forgot-pw-btn" style="background:none;color:var(--primary);padding:2px 4px;white-space:nowrap;">
              Forgot password?
            </button>
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;padding:12px;" id="login-submit-btn">
            <i class="bi bi-box-arrow-in-right"></i> Sign In
          </button>
        </form>
      </section>
    </div>
  `;

  hydratePageMotion(root);

  const stack = root.querySelector('#hero-3d-stack');
  if (stack) {
    root.querySelector('.login-page').addEventListener('mousemove', (e) => {
      const rx = ((e.clientY / window.innerHeight) - 0.5) * -8;
      const ry = ((e.clientX / window.innerWidth) - 0.5) * 10;
      stack.style.transform = `rotateX(${4 + rx}deg) rotateY(${-5 + ry}deg)`;
    });
  }

  const form = root.querySelector('#login-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = root.querySelector('#login-submit-btn');
    const email = root.querySelector('#login-email').value.trim();
    const pw = root.querySelector('#login-password').value;
    const rem = root.querySelector('#login-remember').checked;
    if (!email || !pw) {
      form.classList.add('shake');
      setTimeout(() => form.classList.remove('shake'), 400);
      return showToast('Please enter email and password', 'warning');
    }
    btn.disabled = true;
    btn.innerHTML = '<i class="bi bi-arrow-repeat"></i> Signing in...';
    try {
      await login(email, pw, rem);
      if (window.location.hash === '#/dashboard') await navigate();
      else window.location.hash = '#/dashboard';
    } catch {
      form.classList.add('shake');
      setTimeout(() => form.classList.remove('shake'), 400);
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-box-arrow-in-right"></i> Sign In';
    }
  });

  root.querySelector('#forgot-pw-btn').addEventListener('click', () => {
    openModal({
      title: 'Reset Password',
      bodyHtml: `
        <p class="text-sm muted">Enter your work email. In development mode, the reset token link is printed in server logs and shown in a toast.</p>
        <div class="form-group">
          <label class="form-label">Work Email</label>
          <input type="email" id="fp-email" class="form-control" placeholder="name@technova.com" value="" />
        </div>
      `,
      footerHtml: `<button class="btn btn-primary" id="fp-send">Generate Reset Link</button>`,
      onOpen: ({ bodyEl, footerEl, close }) => {
        footerEl.querySelector('#fp-send').onclick = async () => {
          const email = bodyEl.querySelector('#fp-email').value.trim();
          const res = await api.post('/api/auth/forgot-password', { email });
          close();
          showToast(res.data?.devResetLink ? `Dev Reset Link: ${res.data.devResetLink}` : res.message, 'info', 'Password Reset');
        };
      },
    });
  });
}
