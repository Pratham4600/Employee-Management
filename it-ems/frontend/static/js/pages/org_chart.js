import { api, getInitials, escapeHtml } from '../api.js';
import { initPageEffects } from '../animations.js';

export async function renderOrgChartPage(container) {
  container.innerHTML = `<div class="skeleton skeleton-card" style="height:260px;"></div>`;
  const res = await api('/org-chart');
  const roots = res.data;

  function renderNode(node) {
    const hasKids = node.children && node.children.length > 0;
    return `
      <li>
        <div class="org-node" data-emp="${node.emp_code}">
          <div class="flex items-center gap-2 justify-center">
            <div class="avatar" style="width:32px;height:32px;font-size:11px;background:${node.avatar_color};">${getInitials(node.display_name)}</div>
            <div style="text-align:left;">
              <strong style="font-size:12.5px;display:block;">${escapeHtml(node.display_name)}</strong>
              <small class="text-subtle" style="font-size:11px;">${escapeHtml(node.designation_title || '')}</small>
            </div>
          </div>
          <div class="mt-2 flex items-center justify-between" style="font-size:10.5px;">
            <span class="badge badge-neutral">${escapeHtml(node.department_name || '')}</span>
            ${hasKids ? `<button class="btn btn-outline btn-sm toggle-branch" style="padding:1px 6px;font-size:10px;">${node.children.length} <i class="bi bi-chevron-down"></i></button>` : ''}
          </div>
        </div>
        ${hasKids ? `<ul class="branch-children">${node.children.map(renderNode).join('')}</ul>` : ''}
      </li>
    `;
  }

  container.innerHTML = `
    <div class="flex items-center justify-between mb-3" data-reveal="fade-up">
      <div>
        <h1 style="font-size:24px;">Organization Chart</h1>
        <p class="text-muted">Interactive reporting hierarchy — click branch badges to collapse/expand or click a person to view profile</p>
      </div>
    </div>
    <div class="card" style="overflow-x:auto;padding:28px;" data-reveal="fade-up">
      <div class="org-tree">
        <ul>${roots.map(renderNode).join('')}</ul>
      </div>
    </div>
  `;

  container.querySelectorAll('.toggle-branch').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const li = btn.closest('li');
      const ul = li.querySelector(':scope > ul.branch-children');
      if (ul) {
        const hidden = ul.style.display === 'none';
        ul.style.display = hidden ? 'flex' : 'none';
        btn.querySelector('i').className = hidden ? 'bi bi-chevron-down' : 'bi bi-chevron-right';
      }
    };
  });

  container.querySelectorAll('.org-node').forEach((node) => {
    node.onclick = () => {
      window.location.hash = `#/employees/${node.dataset.emp}`;
    };
  });

  initPageEffects(container);
}
