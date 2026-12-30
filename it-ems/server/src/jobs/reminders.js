const cron = require('node-cron');
const { getDb } = require('../../db/database');
const logger = require('../utils/logger');

function runDailyChecks() {
  try {
    const db = getDb();
    const expWarranties = db.prepare("SELECT COUNT(*) AS c FROM assets WHERE warranty_end IS NOT NULL AND date(warranty_end) BETWEEN date('now') AND date('now', '+30 days') AND deleted_at IS NULL").get().c;
    const unreturned = db.prepare("SELECT COUNT(*) AS c FROM assets a JOIN employees e ON e.id = a.current_employee_id WHERE a.status = 'Assigned' AND e.status IN ('Resigned','Terminated')").get().c;
    const expLicenses = db.prepare("SELECT COUNT(*) AS c FROM software_licenses WHERE renewal_date IS NOT NULL AND date(renewal_date) BETWEEN date('now') AND date('now', '+30 days')").get().c;
    logger.info(`[CRON] Daily EMS check: ${expWarranties} warranties expiring <=30d, ${unreturned} unreturned ex-emp assets, ${expLicenses} licenses due renewal.`);
  } catch (err) {
    logger.warn(`[CRON] Daily check skipped: ${err.message}`);
  }
}

function startReminderJobs() {
  if (process.env.NODE_ENV === 'test') return;
  cron.schedule('0 9 * * *', runDailyChecks, { timezone: 'Asia/Kolkata' });
  logger.info('Scheduled daily HR/IT reminder cron job (09:00 Asia/Kolkata)');
}

module.exports = { startReminderJobs, runDailyChecks };
