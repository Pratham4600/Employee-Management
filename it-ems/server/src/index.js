const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '..', '.env') });

const app = require('./app');
const { seedDatabase } = require('../seed/seed');
const { startReminderJobs } = require('./jobs/reminders');
const logger = require('./utils/logger');

const PORT = Number(process.env.PORT || 5000);

try {
  const seedInfo = seedDatabase({ force: false });
  if (seedInfo.seeded) {
    logger.info(`Auto-seeded database with ${seedInfo.employees} employees, ${seedInfo.assets} assets, ${seedInfo.payslips} payslips.`);
  } else {
    logger.info(`Database ready (${seedInfo.employees} employees loaded).`);
  }
} catch (err) {
  logger.error(`Auto-seed failed: ${err.message}`);
}

startReminderJobs();

app.listen(PORT, () => {
  logger.info(`IT-EMS Node API running on http://localhost:${PORT}`);
  logger.info(`Swagger API Docs available at http://localhost:${PORT}/api/docs`);
  console.log('\n=== TechNova IT-EMS Demo Logins ===');
  console.log('  Super Admin : admin@technova.com    / Admin@123');
  console.log('  HR          : hr@technova.com       / Hr@12345');
  console.log('  IT Admin    : it@technova.com       / It@12345');
  console.log('  Manager     : manager@technova.com  / Manager@123');
  console.log('  Employee    : employee@technova.com / Employee@123 (Riya Patel EMP-0007)');
  console.log('===================================\n');
});
