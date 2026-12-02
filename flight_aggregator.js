class FlightAggregator {
  constructor(providers = [], options = {}) {
    const list = Array.isArray(providers)
      ? providers
      : Array.isArray(providers?.providers)
        ? providers.providers
        : [];

    this.providers = list
      .filter((p) => p && p.enabled !== false && typeof p.searchFlights === 'function')
      .sort((a, b) => Number(a.priority ?? 99) - Number(b.priority ?? 99));

    this.mode = options.mode || 'fallback'; // 'fallback' | 'merge'
    this.defaultMarkupIqd = Number(options.defaultMarkupIqd || 0);
  }

  applyPricing(offer) {
    if (!offer || !offer.bookable || !offer.pricing) {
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

    if (this.providers.length === 0) {
      return {
        ok: false,
        providerUsed: null,
        flights: [],
        errors: [
          {
            provider: 'aggregator',
            message: 'No enabled flight providers configured with searchFlights()',
          },
        ],
      };
    }

    for (const provider of this.providers) {
      try {
        const items = await provider.searchFlights(query);
        const normalized = (Array.isArray(items) ? items : []).map((item) =>
          this.applyPricing({
            ...item,
            provider: item?.provider || provider.name || 'unknown',
            providerType: item?.providerType || provider.type || 'flights',
          })
        );

        if (this.mode === 'fallback') {
          if (normalized.length > 0) {
            return {
              ok: true,
              providerUsed: provider.name || 'provider',
              flights: normalized,
              errors,
            };
          }
        } else {
          results.push(...normalized);
        }
      } catch (err) {
        errors.push({
          provider: provider.name || 'provider',
          message: err?.message || 'Provider error',
          statusCode: err?.statusCode || err?.status || null,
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
