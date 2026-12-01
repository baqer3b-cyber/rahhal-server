require('dotenv').config({ path: './.env.duffel' });
const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const DUFFEL_BASE_URL = 'https://api.duffel.com';
const duffelHeaders = {
  Authorization: `Bearer ${process.env.DUFFEL_ACCESS_TOKEN}`,
  'Duffel-Version': 'v2',
  'Content-Type': 'application/json',
  Accept: 'application/json',
};

app.get('/api/flights/search', async (req, res) => {
  try {
    const { from, to, date, passengers = 1, cabin = 'economy' } = req.query;

    if (!from || !to || !date) {
      return res.status(400).json({
        success: false,
        message: 'يرجى تحديد مطار المغادرة (from)، الوجهة (to)، والتاريخ (date)',
      });
    }

    const passengersList = Array.from({ length: Number(passengers) }, () => ({
      type: 'adult',
    }));

    const response = await axios.post(
      `${DUFFEL_BASE_URL}/air/offer_requests`,
      {
        data: {
          slices: [
            {
              origin: from.toUpperCase(),
              destination: to.toUpperCase(),
              departure_date: date,
            },
          ],
          passengers: passengersList,
          cabin_class: cabin,
        },
      },
      { headers: duffelHeaders }
    );

    const offers = response.data.data.offers || [];

    const formattedOffers = offers.slice(0, 20).map((offer) => {
      const firstSlice = offer.slices[0];
      const firstSegment = firstSlice.segments[0];
      const lastSegment = firstSlice.segments[firstSlice.segments.length - 1];

      return {
        offer_id: offer.id,
        airline_name: offer.owner.name,
        airline_logo: offer.owner.logo_symbol_url,
        origin_code: firstSegment.origin.iata_code,
        origin_city: firstSegment.origin.city_name,
        destination_code: lastSegment.destination.iata_code,
        destination_city: lastSegment.destination.city_name,
        departure_time: firstSegment.departing_at,
        arrival_time: lastSegment.arriving_at,
        duration: firstSlice.duration,
        stops: firstSlice.segments.length - 1,
        total_amount: offer.total_amount,
        currency: offer.total_currency,
      };
    });

    res.json({
      success: true,
      count: formattedOffers.length,
      flights: formattedOffers,
    });
  } catch (error) {
    console.error('Duffel Error:', error.response?.data || error.message);
    res.status(500).json({
      success: false,
      message: 'حدث خطأ أثناء جلب الرحلات',
      details: error.response?.data?.errors || error.message,
    });
  }
});

const PORT = process.env.DUFFEL_PORT || 3001;
app.listen(PORT, () => {
  console.log(`Duffel Server running on http://localhost:${PORT}`);
});