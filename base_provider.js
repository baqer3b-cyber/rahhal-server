class BaseFlightProvider {
  constructor(name, options = {}) {
    this.name = name || 'provider';
    this.type = options.type || 'general';
    this.enabled = options.enabled !== false;
    this.priority = options.priority ?? 100;
  }

  normalizeQuery(query = {}) {
    const firstSlice =
      Array.isArray(query.slices) && query.slices.length > 0
        ? query.slices[0]
        : null;

    const origin = String(
      query.origin || query.from || firstSlice?.origin || ''
    )
      .trim()
      .toUpperCase();

    const destination = String(
      query.destination || query.to || firstSlice?.destination || ''
    )
      .trim()
      .toUpperCase();

    const departureDate = String(
      query.departureDate ||
        query.departure_date ||
        query.date ||
        firstSlice?.departureDate ||
        firstSlice?.departure_date ||
        ''
    ).trim();

    const returnDate =
      query.returnDate || query.return_date || null;

    let adults = Number(query.adults ?? query.passengers ?? 1);
    let children = Number(query.children ?? 0);
    let infants = Number(query.infants ?? 0);

    if (Array.isArray(query.passengers) && query.passengers.length > 0) {
      adults =
        query.passengers.filter((p) => p?.type === 'adult').length || 1;
      children =
        query.passengers.filter((p) => p?.type === 'child').length || 0;
      infants =
        query.passengers.filter(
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
      cabinClass:
        query.cabinClass || query.cabin_class || query.cabin || 'economy',
      currency: query.currency || 'IQD',
    };
  }

  async searchFlights(_query) {
    throw new Error(`${this.name}: searchFlights() is not supported`);
  }

  async getFlightStatus(_params) {
    throw new Error(`${this.name}: getFlightStatus() is not supported`);
  }
}

module.exports = BaseFlightProvider;
