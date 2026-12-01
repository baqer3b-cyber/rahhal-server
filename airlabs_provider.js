const BaseFlightProvider = require('./base_provider');

class AirLabsFlightProvider extends BaseFlightProvider {
  constructor(options = {}) {
    super(options.name || 'airlabs', {
      type: 'tracker',
      enabled: options.enabled !== false,
      priority: options.priority ?? 50,
    });

    this.baseUrl = (options.baseUrl || 'https://airlabs.co/api/v9').replace(/\/+$/, '');
    this.apiKey = options.apiKey || process.env.AIRLABS_API_KEY || '';
    this.timeoutMs = Number(options.timeoutMs || 12000);
  }

  async getFlightStatus({ flightIata }) {
    if (!this.apiKey || !flightIata) {
      throw new Error(`${this.name}: missing apiKey or flightIata`);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const url = new URL(`${this.baseUrl}/flight`);
      url.searchParams.set('api_key', this.apiKey);
      url.searchParams.set('flight_iata', String(flightIata).toUpperCase());

      const response = await fetch(url.toString(), { signal: controller.signal });
      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(data.error?.message || `AirLabs error (${response.status})`);
      }

      const r = data.response || {};
      return {
        provider: this.name,
        providerType: this.type,
        bookable: false,
        flightNumber: r.flight_iata || String(flightIata).toUpperCase(),
        airline: {
          iata: r.airline_iata || '',
          name: r.airline_name || '',
        },
        origin: r.dep_iata || '',
        destination: r.arr_iata || '',
        departureAt: r.dep_time || r.dep_estimated || '',
        arrivalAt: r.arr_time || r.arr_estimated || '',
        status: r.status || 'unknown',
        delayMinutes: Number(r.delayed || 0),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

module.exports = AirLabsFlightProvider;