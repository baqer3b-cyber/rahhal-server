class BaseFlightProvider {
  constructor(name, options = {}) {
    this.name = name || 'provider';
    this.type = options.type || 'general';
    this.enabled = options.enabled !== false;
    this.priority = options.priority ?? 100;
  }

  async searchFlights(_query) {
    throw new Error(`${this.name}: searchFlights() is not supported`);
  }

  async getFlightStatus(_params) {
    throw new Error(`${this.name}: getFlightStatus() is not supported`);
  }
}

module.exports = BaseFlightProvider;
