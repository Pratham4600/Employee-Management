const cron = require('node-cron');
const { getDb } = require('../../db/database');
const logger = require('../utils/logger');

function runAutomatedChecks() {
  try {
    const db = getDb();
    const expiringWarranties = db.prepare(`
      SELECT COUNT(*) AS cnt FROM assets
      WHERE deleted_at IS NULL AND warranty_end IS NOT NULL
        AND date(warranty_end) BETWEEN date('now') AND date('now', '+60 days')
    `).get().cnt;

    const expiringCerts = db.prepare(`
      SELECT COUNT(*) AS cnt FROM employee_certifications
      WHERE expiry_date IS NOT NULL AND date(expiry_date) BETWEEN date('now') AND date('now', '+60 days')
    `).get().cnt;

    logger.info(`[CRON DIGEST] Expiring warranties (60d): ${expiringWarranties} | Expiring certifications (60d): ${expiringCerts}`);
  } catch (err) {
    logger.warn(`Cron check skipped: ${err.message}`);
  }
}

function startScheduledJobs() {
  if (process.env.NODE_ENV === 'test') return null;
  // Daily morning digest at 09:00 IST
  const task = cron.schedule('0 9 * * *', runAutomatedChecks, { timezone: 'Asia/Kolkata' });
  logger.info('Scheduled daily HR & IT reminder cron job (09:00 Asia/Kolkata)');
  return task;
}

module.exports = { startScheduledJobs, runAutomatedChecks };
