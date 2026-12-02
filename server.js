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

const FlightAggregator = safeRequire('./flight_aggregator');
const createFlightsRouter = safeRequire('./flights_routes');
const IttFlightProvider = safeRequire('./itt_provider');
const AirLabsFlightProvider = safeRequire('./airlabs_provider');
const duffelMod = safeRequire('./duffel_server');
const passportProxy = safeRequire('./passport_proxy.mjs');

function buildProviders() {
  const providers = [];

  const duffelSearchFn =
    typeof duffelMod?.searchFlights === 'function'
      ? duffelMod.searchFlights
      : typeof duffelMod?.duffelProvider?.searchFlights === 'function'
      ? duffelMod.duffelProvider.searchFlights
      : typeof duffelMod?.searchFlights === 'function'
      ? duffelMod.searchFlights
      : null;

  if (duffelSearchFn) {
    providers.push({
      name: 'duffel',
      type: 'flights',
      enabled: Boolean(process.env.DUFFEL_ACCESS_TOKEN),
      priority: 1,
      searchFlights: duffelSearchFn,
    });
  }

  if (typeof IttFlightProvider === 'function') {
    const itt = new IttFlightProvider({ priority: 10 });
    if (itt.isConfigured()) {
      providers.push(itt);
    }
  }

  return providers;
}

const providersList = buildProviders();
const aggregatorInstance =
  typeof FlightAggregator === 'function'
    ? new FlightAggregator(providersList, { mode: 'fallback' })
    : null;

const trackerInstance =
  typeof AirLabsFlightProvider === 'function'
    ? new AirLabsFlightProvider({ priority: 50 })
    : null;

app.get('/', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'rahal-server',
    duffelConfigured: Boolean(process.env.DUFFEL_ACCESS_TOKEN),
    ittConfigured: Boolean(
      process.env.ITT_BASE_URL &&
        process.env.ITT_API_KEY &&
        (process.env.ITT_SECRET_KEY || process.env.ITT_SECRET_CODE)
    ),
    airlabsConfigured: Boolean(process.env.AIRLABS_API_KEY),
    activeSearchProviders: providersList.map((p) => p.name),
    ittBaseUrl:
      process.env.ITT_BASE_URL || 'https://serviceapi.b2b.innovatedemo.com',
    loadedModules: {
      FlightAggregator: Boolean(FlightAggregator),
      createFlightsRouter: Boolean(createFlightsRouter),
      IttFlightProvider: Boolean(IttFlightProvider),
      AirLabsFlightProvider: Boolean(AirLabsFlightProvider),
      duffelMod: Boolean(duffelMod),
      passportProxy: Boolean(passportProxy),
    },
  });
});

app.get('/health', (req, res) => {
  res
    .status(200)
    .json({ status: 'healthy', timestamp: new Date().toISOString() });
});

app.post('/api/itt/flight/search', async (req, res) => {
  const baseUrl =
    process.env.ITT_BASE_URL || 'https://serviceapi.b2b.innovatedemo.com';
  const apiKey = process.env.ITT_API_KEY;
  const secretCode = process.env.ITT_SECRET_CODE || process.env.ITT_SECRET_KEY;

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

if (typeof createFlightsRouter === 'function') {
  app.use('/api/flights', createFlightsRouter(aggregatorInstance, trackerInstance));
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Rahal server is running on port ${PORT}`);
});
