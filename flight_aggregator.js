class FlightAggregator {
  constructor(providers = [], options = {}) {
    this.providers = providers
      .filter((p) => p && p.enabled)
      .sort((a, b) => a.priority - b.priority);
    this.mode = options.mode || 'fallback'; // 'fallback' | 'merge'
    this.defaultMarkupIqd = Number(options.defaultMarkupIqd || 0);
  }

  applyPricing(offer) {
    if (!offer.bookable || !offer.pricing) {
      return offer;
    }
    const baseFare = Number(offer.pricing.baseFare || 0);
    const markup =
      offer.pricing.markup !== undefined
        ? Number(offer.pricing.markup)
        : this.defaultMarkupIqd;
    const totalPrice = baseFare + markup;

    return {
      ...offer,
      pricing: {
        currency: offer.pricing.currency || 'IQD',
        baseFare,
        markup,
        totalPrice,
      },
    };
  }

  async search(query) {
    const errors = [];
    const results = [];

    for (const provider of this.providers) {
      try {
        const items = await provider.searchFlights(query);
        const normalized = (Array.isArray(items) ? items : []).map((item) =>
          this.applyPricing({
            ...item,
            provider: provider.name,
            providerType: provider.type,
          })
        );

        if (this.mode === 'fallback') {
          if (normalized.length > 0) {
            return {
              ok: true,
              providerUsed: provider.name,
              flights: normalized,
              errors,
            };
          }
        } else {
          results.push(...normalized);
        }
      } catch (err) {
        errors.push({
          provider: provider.name,
          message: err.message || 'Provider error',
        });
      }
    }

    if (this.mode === 'merge') {
      results.sort(
        (a, b) =>
          (a.pricing?.totalPrice ?? Number.MAX_SAFE_INTEGER) -
          (b.pricing?.totalPrice ?? Number.MAX_SAFE_INTEGER)
      );
      return {
        ok: results.length > 0 || errors.length === 0,
        providerUsed: 'merged',
        flights: results,
        errors,
      };
    }

    return {
      ok: false,
      providerUsed: null,
      flights: [],
      errors,
    };
  }
}

module.exports = FlightAggregator;