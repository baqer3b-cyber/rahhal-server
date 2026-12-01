require('dotenv').config();
const express = require('express');
const cors = require('cors');

const FlightAggregator = require('./services/flight_aggregator');
const IttFlightProvider = require('./services/providers/itt_provider');
const AirLabsFlightProvider = require('./services/providers/airlabs_provider');
const createFlightsRouter = require('./routes/flights_routes');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json());

// فحص جاهزية السيرفر
app.get('/health', (_req, res) => {
  res.status(200).json({ ok: true, service: 'rahhal-server' });
});

// مزود الحجز والتذاكر (يُفعَّل تلقائياً عند توفر متغيرات البيئة الخاصة به)
const ittProvider = new IttFlightProvider({
  name: 'itt',
  baseUrl: process.env.ITT_BASE_URL,
  apiKey: process.env.ITT_API_KEY,
  secretKey: process.env.ITT_SECRET_KEY,
  enabled: Boolean(
    process.env.ITT_BASE_URL && process.env.ITT_API_KEY && process.env.ITT_SECRET_KEY
  ),
  priority: 10,
});

// مزود تتبع الرحلات وحالتها (AirLabs)
const airLabsProvider = new AirLabsFlightProvider({
  name: 'airlabs',
  apiKey: process.env.AIRLABS_API_KEY,
  enabled: Boolean(process.env.AIRLABS_API_KEY),
  priority: 50,
});

// مجمع الرحلات وحساب هامش الربح الموحد
const flightAggregator = new FlightAggregator([ittProvider], {
  mode: process.env.FLIGHT_AGGREGATOR_MODE || 'fallback',
  defaultMarkupIqd: Number(process.env.FLIGHT_DEFAULT_MARKUP_IQD || 0),
});

// ربط مسارات الطيران
app.use(
  '/api/flights',
  createFlightsRouter(
    flightAggregator,
    process.env.AIRLABS_API_KEY ? airLabsProvider : null
  )
);

// معالجة المسارات غير الموجودة
app.use((_req, res) => {
  res.status(404).json({ ok: false, message: 'Route not found' });
});

// معالجة الأخطاء العامة
app.use((err, _req, res, _next) => {
  console.error('Server error:', err);
  res.status(500).json({
    ok: false,
    message: err.message || 'Internal server error',
  });
});

app.listen(PORT, () => {
  console.log(`rahhal-server running on port ${PORT}`);
});
