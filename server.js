const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

function safeRequire(modulePath) {
  try {
    return require(modulePath);
  } catch (err) {
    console.warn(`[Warning] Could not load ${modulePath}: ${err.message}`);
    return null;
  }
}

const flightAggregator = safeRequire('./flight_aggregator');
const flightsRoutes = safeRequire('./flights_routes');
const ittProvider = safeRequire('./itt_provider');
const airlabsProvider = safeRequire('./airlabs_provider');
const baseProvider = safeRequire('./base_provider');
const duffelServer = safeRequire('./duffel_server');
const passportProxy = safeRequire('./passport_proxy.mjs');

function buildAggregator() {
  if (!flightAggregator) return null;

  if (typeof flightAggregator === 'function') {
    try {
      return new flightAggregator({
        duffelToken: process.env.DUFFEL_ACCESS_TOKEN,
        ittProvider,
        airlabsProvider,
        baseProvider,
        duffelServer,
      });
    } catch (_) {
      try {
        return flightAggregator({
          duffelToken: process.env.DUFFEL_ACCESS_TOKEN,
          ittProvider,
          airlabsProvider,
          baseProvider,
          duffelServer,
        });
      } catch (err) {
        console.warn(`[Warning] Could not initialize flightAggregator: ${err.message}`);
        return null;
      }
    }
  }

  return flightAggregator;
}

const aggregatorInstance = buildAggregator();

app.get('/', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'rahal-server',
    duffelConfigured: Boolean(process.env.DUFFEL_ACCESS_TOKEN),
    ittConfigured: Boolean(
      process.env.ITT_BASE_URL &&
        process.env.ITT_API_KEY &&
        process.env.ITT_SECRET_CODE
    ),
    ittBaseUrl:
      process.env.ITT_BASE_URL || 'https://serviceapi.b2b.innovatedemo.com',
    loadedModules: {
      flightAggregator: Boolean(flightAggregator),
      flightsRoutes: Boolean(flightsRoutes),
      ittProvider: Boolean(ittProvider),
      airlabsProvider: Boolean(airlabsProvider),
      baseProvider: Boolean(baseProvider),
      duffelServer: Boolean(duffelServer),
      passportProxy: Boolean(passportProxy),
    },
  });
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'healthy', timestamp: new Date().toISOString() });
});

app.post('/api/itt/flight/search', async (req, res) => {
  const baseUrl =
    process.env.ITT_BASE_URL || 'https://serviceapi.b2b.innovatedemo.com';
  const apiKey = process.env.ITT_API_KEY;
  const secretCode = process.env.ITT_SECRET_CODE;

  if (!apiKey || !secretCode) {
    return res.status(400).json({
      success: false,
      message:
        'Missing ITT_API_KEY or ITT_SECRET_CODE in Render Environment Variables.',
    });
  }

  try {
    const response = await fetch(`${baseUrl}/flight/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: apiKey,
        secretecode: secretCode,
      },
      body: JSON.stringify(req.body || {}),
    });

    const data = await response.json().catch(() => null);
    return res.status(response.status).json({
      success: response.ok,
      data,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err.message || 'Failed to connect to ITT API',
    });
  }
});

if (flightsRoutes) {
  if (typeof flightsRoutes === 'function') {
    const router =
      flightsRoutes.length >= 1
        ? flightsRoutes(aggregatorInstance, airlabsProvider || null)
        : flightsRoutes;
    app.use('/api/flights', router);
  } else if (flightsRoutes.router) {
    app.use('/api/flights', flightsRoutes.router);
  }
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Rahal server is running on port ${PORT}`);
});
