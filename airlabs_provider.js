const BaseFlightProvider = require('./base_provider');

class AirLabsFlightProvider extends BaseFlightProvider {
  constructor(options = {}) {
    super(options.name || 'airlabs', {
      type: 'tracker',
      enabled: options.enabled !== false,
      priority: options.priority ?? 50,
    });

    this.baseUrl = String(
      options.baseUrl || process.env.AIRLABS_BASE_URL || 'https://airlabs.co/api/v9'
    ).replace(/\/+$/, '');
    this.apiKey = String(options.apiKey || process.env.AIRLABS_API_KEY || '').trim();
    this.timeoutMs = Number(options.timeoutMs || 12000);
  }

  isConfigured() {
    return Boolean(this.baseUrl && this.apiKey);
  }

  async getFlightStatus({ flightIata } = {}) {
    const cleanIata = String(flightIata || '').trim().toUpperCase();
    if (!this.apiKey || !cleanIata) {
      throw new Error(`${this.name}: missing apiKey or flightIata`);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const url = new URL(`${this.baseUrl}/flight`);
      url.searchParams.set('api_key', this.apiKey);
      url.searchParams.set('flight_iata', cleanIata);

      const response = await fetch(url.toString(), { signal: controller.signal });
      const rawText = await response.text();
      let data = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        throw new Error(`${this.name}: invalid JSON response (HTTP ${response.status})`);
      }

      if (!response.ok || data.error) {
        throw new Error(data.error?.message || `AirLabs error (${response.status})`);
      }

      const r = data.response || {};
      return {
        provider: this.name,
        providerType: this.type,
        bookable: false,
        flightNumber: r.flight_iata || cleanIata,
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
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new Error(`${this.name}: request timeout after ${this.timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

module.exports = AirLabsFlightProvider;
