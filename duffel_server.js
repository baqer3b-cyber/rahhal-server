require('dotenv').config({ path: './.env.duffel' });
const express = require('express');
const axios = require('axios');
const cors = require('cors');

const DUFFEL_BASE_URL = 'https://api.duffel.com';
const SUPPORTED_CABINS = ['economy', 'business', 'first'];

function getDuffelHeaders() {
  const token = String(process.env.DUFFEL_ACCESS_TOKEN || '').trim();
  return {
    Authorization: `Bearer ${token}`,
    'Duffel-Version': 'v2',
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

function mapOffer(offer, fallbackCabin = 'economy') {
  const firstSlice = offer?.slices?.[0] || {};
  const segments = Array.isArray(firstSlice.segments) ? firstSlice.segments : [];
  const firstSegment = segments[0] || {};
  const lastSegment = segments[segments.length - 1] || firstSegment;
  const baseFare = Number(offer?.total_amount || 0);
  const cabinClass =
    firstSegment?.cabin_class ||
    offer?.cabin_class ||
    fallbackCabin ||
    'economy';

  return {
    id: offer?.id,
    offer_id: offer?.id,
    airline_name: offer?.owner?.name || 'Unknown Airline',
    airline_logo: offer?.owner?.logo_symbol_url || null,
    origin_code: firstSegment?.origin?.iata_code || '',
    origin_city: firstSegment?.origin?.city_name || '',
    destination_code: lastSegment?.destination?.iata_code || '',
    destination_city: lastSegment?.destination?.city_name || '',
    departure_time: firstSegment?.departing_at || null,
    arrival_time: lastSegment?.arriving_at || null,
    duration: firstSlice?.duration || null,
    stops: Math.max(0, segments.length - 1),
    cabin_class: cabinClass,
    total_amount: offer?.total_amount,
    currency: offer?.total_currency || 'USD',
    bookable: true,
    pricing: {
      currency: offer?.total_currency || 'USD',
      baseFare,
    },
  };
}

async function fetchOffersForCabin({
  slices,
  passengersList,
  cabinClass,
  headers,
}) {
  const response = await axios.post(
    `${DUFFEL_BASE_URL}/air/offer_requests`,
    {
      data: {
        slices,
        passengers: passengersList,
        cabin_class: cabinClass,
      },
    },
    { headers }
  );

  const offers = response?.data?.data?.offers || [];
  return offers.slice(0, 15).map((offer) => mapOffer(offer, cabinClass));
}

async function searchFlights(query = {}) {
  const token = String(process.env.DUFFEL_ACCESS_TOKEN || '').trim();
  if (!token) {
    const err = new Error('DUFFEL_ACCESS_TOKEN is missing in environment variables');
    err.statusCode = 401;
    throw err;
  }

  const origin = String(query.origin || query.from || '').trim().toUpperCase();
  const destination = String(query.destination || query.to || '').trim().toUpperCase();
  const departureDate = String(
    query.departureDate || query.departure_date || query.date || ''
  ).trim();

  if (!origin || !destination || !departureDate) {
    const err = new Error('origin, destination, and departureDate are required');
    err.statusCode = 400;
    throw err;
  }

  const adults = Number(query.adults ?? query.passengers ?? 1) || 1;
  const children = Number(query.children ?? 0) || 0;
  const infants = Number(query.infants ?? 0) || 0;

  const requestedCabin = String(
    query.cabinClass || query.cabin_class || query.cabin || 'all'
  )
    .trim()
    .toLowerCase();

  const cabinsToQuery =
    requestedCabin === 'all' || requestedCabin === ''
      ? SUPPORTED_CABINS
      : [requestedCabin];

  const passengersList = [
    ...Array.from({ length: adults }, () => ({ type: 'adult' })),
    ...Array.from({ length: children }, () => ({ type: 'child' })),
    ...Array.from({ length: infants }, () => ({ type: 'infant_without_seat' })),
  ];

  const slices = [
    {
      origin,
      destination,
      departure_date: departureDate,
    },
  ];

  const returnDate = query.returnDate || query.return_date;
  if (returnDate) {
    slices.push({
      origin: destination,
      destination: origin,
      departure_date: String(returnDate).trim(),
    });
  }

  try {
    const headers = getDuffelHeaders();
    const results = await Promise.allSettled(
      cabinsToQuery.map((cabin) =>
        fetchOffersForCabin({
          slices,
          passengersList,
          cabinClass: cabin,
          headers,
        })
      )
    );

    const merged = [];
    const seenOfferIds = new Set();
    let lastError = null;

    for (const res of results) {
      if (res.status === 'fulfilled') {
        for (const item of res.value) {
          const key = item.offer_id || `${item.airline_name}_${item.cabin_class}_${item.departure_time}_${item.total_amount}`;
          if (!seenOfferIds.has(key)) {
            seenOfferIds.add(key);
            merged.push(item);
          }
        }
      } else {
        lastError = res.reason;
      }
    }

    if (merged.length === 0 && lastError) {
      throw lastError;
    }

    return merged.slice(0, 30);
  } catch (error) {
    const statusCode = error?.response?.status || error?.statusCode || 502;
    const duffelMsg =
      error?.response?.data?.errors?.[0]?.message ||
      error?.response?.data?.message ||
      error?.message ||
      'Duffel search failed';

    const err = new Error(duffelMsg);
    err.statusCode = statusCode;
    err.details = error?.response?.data?.errors || error?.details || null;
    throw err;
  }
}

const duffelProvider = {
  name: 'duffel',
  type: 'flights',
  enabled: true,
  priority: 1,
  searchFlights,
};

const standaloneApp = express();
standaloneApp.use(cors());
standaloneApp.use(express.json());

standaloneApp.get('/api/flights/search', async (req, res) => {
  try {
    const flights = await searchFlights({
      from: req.query.from,
      to: req.query.to,
      date: req.query.date,
      passengers: req.query.passengers,
      cabin: req.query.cabin,
    });

    res.json({
      success: true,
      count: flights.length,
      flights,
    });
  } catch (error) {
    console.error('Duffel Error:', error.details || error.message);
    res.status(error.statusCode || 500).json({
      success: false,
      message: 'حدث خطأ أثناء جلب الرحلات',
      details: error.details || error.message,
    });
  }
});

if (require.main === module) {
  const PORT = process.env.DUFFEL_PORT || 3001;
  standaloneApp.listen(PORT, () => {
    console.log(`Duffel Server running on http://localhost:${PORT}`);
  });
}

module.exports = duffelProvider;
module.exports.searchFlights = searchFlights;
module.exports.duffelProvider = duffelProvider;
