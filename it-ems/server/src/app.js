const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '..', '.env') });

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');

const { fail, ok } = require('./utils/response');
const logger = require('./utils/logger');

const authRoutes = require('./routes/authRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const employeeRoutes = require('./routes/employeeRoutes');
const assetRoutes = require('./routes/assetRoutes');
const assetOpsRoutes = require('./routes/assetOpsRoutes');
const attendanceLeaveRoutes = require('./routes/attendanceLeaveRoutes');
const payrollRoutes = require('./routes/payrollRoutes');
const talentOpsRoutes = require('./routes/talentOpsRoutes');
const adminRoutes = require('./routes/adminRoutes');
const changeRequestRoutes = require('./routes/changeRequestRoutes');

const app = express();

app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: false }));
const origins = (process.env.CORS_ORIGIN || 'http://localhost:3000,http://127.0.0.1:3000').split(',').map((s) => s.trim()).filter(Boolean);
const LAN_OR_TUNNEL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[\w-]+\.(devtunnels\.ms|trycloudflare\.com|ngrok-free\.app|loca\.lt))(:\d+)?$/i;

app.use(cors({
  origin(origin, cb) {
    if (!origin || origins.includes(origin) || LAN_OR_TUNNEL_ORIGIN.test(origin)) {
      return cb(null, true);
    }
    return cb(null, false);
  },
  credentials: true,
}));
app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
});

const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'IT-EMS REST API (TechNova Solutions Pvt. Ltd.)',
      version: '1.0.0',
      description: 'Full-Stack Employee Management & IT Asset Tracking API',
    },
    servers: [{ url: 'http://localhost:5000' }],
  },
  apis: [path.join(__dirname, 'routes', '*.js')],
});

app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.get('/api/health', (req, res) => ok(res, { status: 'ok', service: 'it-ems-api' }));

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api', dashboardRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api', assetOpsRoutes);
app.use('/api', attendanceLeaveRoutes);
app.use('/api', payrollRoutes);
app.use('/api', talentOpsRoutes);
app.use('/api', adminRoutes);
app.use('/api', changeRequestRoutes);

app.use('/api', (req, res) => fail(res, `API endpoint not found: ${req.method} ${req.originalUrl}`, 404));

app.use((err, req, res, next) => {
  logger.error(`${req.method} ${req.originalUrl} -> ${err.message}`);
  const status = err.statusCode || 500;
  return fail(res, err.message || 'Internal server error', status);
});

module.exports = app;
