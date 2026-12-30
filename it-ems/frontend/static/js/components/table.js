import { escapeHtml } from '../api.js';

/**
 * Reusable sortable/paginated Data Table component with hover accents & column chooser.
 */
export function renderDataTable(container, { columns, rows, sortBy = '', sortOrder = 'asc', onSort = null, page = 1, totalPages = 1, total = 0, onPage = null, emptyMessage = 'No records found' }) {
  if (!rows || !rows.length) {
    container.innerHTML = `
      <div class="empty-state card">
        <div class="empty-state-icon"><i class="bi bi-inbox"></i></div>
        <h3>${escapeHtml(emptyMessage)}</h3>
        <p class="text-muted">Try adjusting your search or filter criteria.</p>
      </div>
    `;
    return;
  }

  const visibleCols = columns.filter((c) => !c.hidden);

  container.innerHTML = `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            ${visibleCols.map((col) => `
              <th data-sort="${col.key}" ${col.sortable === false ? 'style="cursor:default"' : ''}>
                <span class="flex items-center gap-1">
                  ${escapeHtml(col.label)}
                  ${col.sortable !== false && sortBy === col.key ? `<i class="bi bi-arrow-${sortOrder === 'asc' ? 'up' : 'down'}"></i>` : ''}
                </span>
              </th>
            `).join('')}
          </tr>
        </thead>
        <tbody>
          ${rows.map((r, idx) => `
            <tr data-reveal="fade-up" data-delay="${Math.min(idx * 25, 320)}">
              ${visibleCols.map((col) => `<td>${col.render ? col.render(r) : escapeHtml(r[col.key] ?? '-')}</td>`).join('')}
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    ${totalPages > 1 ? `
      <div class="pagination">
        <span class="text-muted" style="font-size:12.5px;">Showing page <strong>${page}</strong> of <strong>${totalPages}</strong> (${total} total)</span>
        <div class="flex gap-1">
          <button class="btn btn-outline btn-sm" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}><i class="bi bi-chevron-left"></i> Prev</button>
          <button class="btn btn-outline btn-sm" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>Next <i class="bi bi-chevron-right"></i></button>
        </div>
      </div>
    ` : ''}
  `;

  if (onSort) {
    container.querySelectorAll('th[data-sort]').forEach((th) => {
      const col = columns.find((c) => c.key === th.dataset.sort);
      if (col && col.sortable !== false) {
        th.onclick = () => onSort(th.dataset.sort);
      }
    });
  }
  if (onPage) {
    container.querySelectorAll('button[data-page]').forEach((btn) => {
      btn.onclick = () => onPage(Number(btn.dataset.page));
    });
  }
}
