const BaseFlightProvider = require('./base_provider');

class IttFlightProvider extends BaseFlightProvider {
  constructor(options = {}) {
    super(options.name || 'itt', {
      type: 'ticketing',
      enabled: options.enabled !== false,
      priority: options.priority ?? 10,
    });

    this.baseUrl = String(
      options.baseUrl || process.env.ITT_BASE_URL || ''
    ).replace(/\/+$/, '');
    this.apiKey = String(options.apiKey || process.env.ITT_API_KEY || '').trim();
    this.secretKey = String(
      options.secretKey ||
        process.env.ITT_SECRET_KEY ||
        process.env.ITT_SECRET_CODE ||
        ''
    ).trim();
    this.timeoutMs = Number(options.timeoutMs || 15000);
  }

  isConfigured() {
    return Boolean(this.baseUrl && this.apiKey && this.secretKey);
  }

  buildHeaders(extraHeaders = {}) {
    return {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      apikey: this.apiKey,
      secretkey: this.secretKey,
      ...extraHeaders,
    };
  }

  async postJson(path, payload, extraHeaders = {}) {
    if (!this.isConfigured()) {
      throw new Error(`${this.name}: missing baseUrl, apikey, or secretkey`);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: this.buildHeaders(extraHeaders),
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const rawText = await response.text();
      let data = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        throw new Error(
          `${this.name}: invalid JSON response (HTTP ${response.status})`
        );
      }

      const statusFlag = String(data.status || data.result || '').toLowerCase();
      if (!response.ok || statusFlag === 'failed' || statusFlag === 'error') {
        const message =
          data.message ||
          data.error ||
          `Request failed with status "${data.status || response.status}"`;
        throw new Error(`${this.name}: ${message}`);
      }

      return data;
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new Error(
          `${this.name}: request timeout after ${this.timeoutMs}ms`
        );
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  normalizeFlight(raw = {}, query = {}) {
    const leg = Array.isArray(raw.legs) && raw.legs[0] ? raw.legs[0] : raw;
    const fare = raw.fare || raw.pricing || {};

    return {
      id: String(
        raw.id ||
          raw.offerId ||
          raw.flightId ||
          `itt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      ),
      bookable: true,
      airline: {
        iata: String(
          raw.airlineCode || raw.airline_iata || leg.airlineCode || ''
        ).toUpperCase(),
        name: raw.airlineName || raw.airline_name || leg.airlineName || '',
      },
      flightNumber: String(
        raw.flightNumber || raw.flight_number || leg.flightNumber || ''
      ),
      origin: String(
        raw.origin || leg.origin || query.origin || ''
      ).toUpperCase(),
      destination: String(
        raw.destination || leg.destination || query.destination || ''
      ).toUpperCase(),
      departureAt: raw.departureAt || raw.departure_time || leg.departureAt || '',
      arrivalAt: raw.arrivalAt || raw.arrival_time || leg.arrivalAt || '',
      cabinClass: raw.cabinClass || query.cabinClass || 'economy',
      status: raw.status || 'scheduled',
      delayMinutes: Number(raw.delayMinutes || raw.delay_minutes || 0),
      pricing: {
        currency: fare.currency || query.currency || 'IQD',
        baseFare: Number(fare.baseFare ?? fare.base_fare ?? raw.price ?? 0),
      },
      meta: {
        rawOfferId: raw.id || raw.offerId || null,
      },
    };
  }

  async searchFlights(rawQuery = {}) {
    const query = this.normalizeQuery(rawQuery);

    const payload = {
      origin: query.origin,
      destination: query.destination,
      departureDate: query.departureDate,
      returnDate: query.returnDate,
      adults: query.adults,
      children: query.children,
      infants: query.infants,
      cabinClass: query.cabinClass,
    };

    const data = await this.postJson('/flight/search', payload);
    const list = Array.isArray(data.flights)
      ? data.flights
      : Array.isArray(data.data)
      ? data.data
      : Array.isArray(data.results)
      ? data.results
      : [];

    return list.map((item) => this.normalizeFlight(item, query));
  }
}

module.exports = IttFlightProvider;
