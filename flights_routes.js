const express = require('express');

function createFlightsRouter(aggregator, trackerProvider = null) {
  const router = express.Router();

  router.post('/search', async (req, res) => {
    try {
      const {
        origin,
        destination,
        departureDate,
        returnDate,
        adults = 1,
        children = 0,
        infants = 0,
        cabinClass = 'economy',
        currency = 'IQD',
      } = req.body || {};

      if (!origin || !destination || !departureDate) {
        return res.status(400).json({
          ok: false,
          message: 'origin, destination, and departureDate are required',
        });
      }

      const result = await aggregator.search({
        origin,
        destination,
        departureDate,
        returnDate,
        adults,
        children,
        infants,
        cabinClass,
        currency,
      });

      return res.status(result.ok ? 200 : 502).json(result);
    } catch (err) {
      return res.status(500).json({
        ok: false,
        message: err.message || 'Internal flight search error',
      });
    }
  });

  router.get('/status', async (req, res) => {
    try {
      const flightIata = String(req.query.flightNumber || req.query.flight_iata || '').trim();
      if (!flightIata) {
        return res.status(400).json({
          ok: false,
          message: 'flightNumber query parameter is required (e.g. IR651)',
        });
      }

      if (!trackerProvider) {
        return res.status(503).json({
          ok: false,
          message: 'Flight tracker provider is not configured',
        });
      }

      const statusData = await trackerProvider.getFlightStatus({ flightIata });
      return res.status(200).json({
        ok: true,
        flight: statusData,
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        message: err.message || 'Failed to fetch flight status',
      });
    }
  });

  return router;
}

module.exports = createFlightsRouter;