class BaseFlightProvider {
  constructor(name, options = {}) {
    this.name = name;
    this.type = options.type || 'ticketing'; // 'ticketing' | 'tracker'
    this.enabled = options.enabled !== false;
    this.priority = options.priority ?? 100;
  }

  async searchFlights(_query) {
    throw new Error(`${this.name}: searchFlights() not implemented`);
  }

  async getFlightStatus(_params) {
    return null;
  }
}

module.exports = BaseFlightProvider;
