const express = require('express');

function normalizeSearchPayload(body = {}) {
  const firstSlice =
    Array.isArray(body.slices) && body.slices.length > 0
      ? body.slices[0]
      : null;

  const origin = String(
    body.origin || firstSlice?.origin || ''
  )
    .trim()
    .toUpperCase();

  const destination = String(
    body.destination || firstSlice?.destination || ''
  )
    .trim()
    .toUpperCase();

  const departureDate = String(
    body.departureDate ||
      body.departure_date ||
      firstSlice?.departureDate ||
      firstSlice?.departure_date ||
      ''
  ).trim();

  const returnDate = body.returnDate || body.return_date || null;

  let adults = Number(body.adults ?? 1);
  let children = Number(body.children ?? 0);
  let infants = Number(body.infants ?? 0);

  if (Array.isArray(body.passengers) && body.passengers.length > 0) {
    adults =
      body.passengers.filter((p) => p?.type === 'adult').length || 1;
    children =
      body.passengers.filter((p) => p?.type === 'child').length || 0;
    infants =
      body.passengers.filter(
        (p) => p?.type === 'infant_without_seat' || p?.type === 'infant'
      ).length || 0;
  }

  return {
    origin,
    destination,
    departureDate,
    returnDate,
    adults: Number.isFinite(adults) && adults > 0 ? adults : 1,
    children: Number.isFinite(children) && children >= 0 ? children : 0,
    infants: Number.isFinite(infants) && infants >= 0 ? infants : 0,
    cabinClass: body.cabinClass || body.cabin_class || 'economy',
    currency: body.currency || 'IQD',
  };
}

function createFlightsRouter(aggregator, trackerProvider = null) {
  const router = express.Router();

  router.post('/search', async (req, res) => {
    try {
      const payload = normalizeSearchPayload(req.body || {});

      if (!payload.origin || !payload.destination || !payload.departureDate) {
        return res.status(400).json({
          ok: false,
          message: 'origin, destination, and departureDate are required',
        });
      }

      if (!aggregator || typeof aggregator.search !== 'function') {
        return res.status(500).json({
          ok: false,
          message: 'Flight aggregator is not configured properly',
        });
      }

      const result = await aggregator.search(payload);
      const firstErrorStatus = Array.isArray(result?.errors)
        ? Number(result.errors.find((e) => e?.statusCode)?.statusCode)
        : null;

      const statusCode = result?.ok
        ? 200
        : Number(result?.statusCode || firstErrorStatus) || 502;

      return res.status(statusCode).json(result);
    } catch (err) {
      const statusCode = Number(err?.statusCode || err?.status) || 500;
      return res.status(statusCode).json({
        ok: false,
        message: err?.message || 'Internal flight search error',
      });
    }
  });

  router.get('/status', async (req, res) => {
    try {
      const flightIata = String(
        req.query.flightNumber || req.query.flight_iata || ''
      ).trim();

      if (!flightIata) {
        return res.status(400).json({
          ok: false,
          message: 'flightNumber query parameter is required (e.g. IR651)',
        });
      }

      if (
        !trackerProvider ||
        typeof trackerProvider.getFlightStatus !== 'function'
      ) {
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
      const statusCode = Number(err?.statusCode || err?.status) || 502;
      return res.status(statusCode).json({
        ok: false,
        message: err?.message || 'Failed to fetch flight status',
      });
    }
  });

  return router;
}

module.exports = createFlightsRouter;
