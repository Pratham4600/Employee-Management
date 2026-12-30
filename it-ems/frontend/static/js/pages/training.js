import { api, statusBadge } from '../api.js';
import { authState } from '../auth.js';
import { hydratePageMotion, celebrateBurst } from '../animations.js';
import { showToast } from '../components/toast.js';

export async function renderTrainingPage(container) {
  const res = await api.get('/api/trainings');
  const { courses = [], enrollments = [] } = res.data || {};

  container.innerHTML = `
    <div class="mb-2">
      <h2 style="margin:0">Learning &amp; Training</h2>
      <div class="text-sm muted">Technical, cloud, security &amp; compliance training programs</div>
    </div>

    <div class="grid-3 mb-3">
      ${courses.map((c) => `
        <div class="card card-hover" data-tilt data-reveal="fade-up" data-stagger>
          <div class="flex-between">
            <span class="badge badge-primary">${c.category}</span>
            ${c.is_mandatory ? '<span class="badge badge-danger">Mandatory</span>' : '<span class="badge badge-muted">Optional</span>'}
          </div>
          <h4 class="mt-1">${c.title}</h4>
          <div class="text-xs muted">Instructor: ${c.instructor || 'Internal'} • ${c.duration_hours} hrs</div>
          <div class="flex-between mt-2 text-xs">
            <span>Enrolled: <strong>${c.enrolled_count}</strong> • Completed: <strong>${c.completed_count}</strong></span>
            ${authState.user.employee_id ? `<button class="btn btn-outline btn-sm btn-enroll" data-id="${c.id}">Enroll</button>` : ''}
          </div>
        </div>
      `).join('')}
    </div>

    <div class="card" data-reveal="fade-up">
      <h4>Enrollments (${enrollments.length})</h4>
      <div class="table-wrap mt-1" style="max-height:380px">
        <table class="ems-table">
          <thead><tr><th>Course</th><th>Employee</th><th>Due Date</th><th>Score</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${enrollments.slice(0, 50).map((e) => `
              <tr>
                <td class="fw-semi">${e.course_title}</td>
                <td>${e.display_name} <span class="text-xs muted">(${e.emp_code})</span></td>
                <td class="text-xs">${e.due_date || '-'}</td>
                <td class="num fw-bold">${e.score ? e.score + '%' : '-'}</td>
                <td>${statusBadge(e.status)}</td>
                <td>${e.status !== 'Completed' ? `<button class="btn btn-success btn-sm btn-tr-done" data-id="${e.id}">Mark Completed</button>` : '-'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelectorAll('.btn-enroll').forEach((b) => {
    b.onclick = async () => {
      await api.post('/api/trainings/enroll', { training_id: Number(b.dataset.id) });
      showToast('Enrolled in training course', 'success');
      renderTrainingPage(container);
    };
  });
  container.querySelectorAll('.btn-tr-done').forEach((b) => {
    b.onclick = async () => {
      await api.patch(`/api/trainings/enrollments/${b.dataset.id}`, { status: 'Completed', score: 94 });
      celebrateBurst(b);
      showToast('Training completed!', 'success');
      renderTrainingPage(container);
    };
  });

  hydratePageMotion(container);
}
