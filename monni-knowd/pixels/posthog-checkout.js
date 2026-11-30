/**
 * MONNI — PostHog checkout / purchase pixel (Customer Events → Custom pixel)
 *
 * Theme PostHog covers browse → Product Viewed → Added to Cart → Checkout Started.
 * Shopify checkout / thank-you cannot run theme JS, so Purchase must come from here.
 *
 * Uses direct HTTP capture (/i/v0/e/) instead of injecting array.js — Shopify's
 * strict Customer Events sandbox iframe has no <script> tags, which caused the
 * previous snippet's getElementsByTagName('script')[0].parentNode call to throw.
 *
 * INSTALL
 * 1. Shopify Admin → Settings → Customer events → PostHog Checkout
 *    https://admin.shopify.com/store/tea-tonic-matakana/settings/customer_events
 * 2. Replace contents with this entire file → Save
 */
(function () {
  var API_KEY = 'phc_AAJHNqhULC9nsSjFNwWcXb2YBoPBHAEymLofatPXJogg';
  var CAPTURE_URL = 'https://eu.i.posthog.com/i/v0/e/';

  function attrMap(checkout) {
    var out = {};
    var attrs = (checkout && checkout.attributes) || [];
    for (var i = 0; i < attrs.length; i++) {
      var a = attrs[i];
      if (!a) continue;
      var key = a.key || a.name;
      if (key && a.value) out[key] = a.value;
    }
    var isPaidGoogle = !!(out.gclid || out.gbraid || out.wbraid || out.gad_source === '1');
    if (isPaidGoogle && (!out.utm_medium || out.utm_medium === 'product_sync' || out.utm_campaign === 'sag_organic')) {
      out.utm_source = 'google';
      out.utm_medium = 'pmax_shopping';
      out.utm_campaign = out.gad_campaignid || 'pmax_shopping';
    }
    return out;
  }

  function money(amountObj) {
    if (!amountObj) return 0;
    var n = parseFloat(amountObj.amount);
    return isNaN(n) ? 0 : n;
  }

  function mapLineItems(checkout) {
    var items = (checkout && checkout.lineItems) || [];
    return items.map(function (item) {
      var variant = item.variant || {};
      var product = variant.product || {};
      var price = variant.price || {};
      return {
        product_id: product.id || item.id || '',
        title: product.title || item.title || '',
        quantity: item.quantity || 0,
        price: money(price),
        currency: price.currencyCode || (checkout.totalPrice && checkout.totalPrice.currencyCode) || 'NZD',
        sku: variant.sku || '',
        variant_id: variant.id || '',
        variant_title: variant.title || '',
      };
    });
  }

  function sendEvent(eventName, distinctId, properties, timestamp) {
    try {
      var payload = JSON.stringify({
        api_key: API_KEY,
        event: eventName,
        distinct_id: distinctId,
        properties: Object.assign(
          {
            distinct_id: distinctId,
            $lib: 'monni-checkout-pixel',
            $lib_version: '2.0.0',
          },
          properties || {}
        ),
        timestamp: timestamp || new Date().toISOString(),
      });
      fetch(CAPTURE_URL, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      }).catch(function () {});
    } catch (e) {}
  }

  function resolveDistinctId(checkout, attrs, event) {
    return (
      (checkout && checkout.email) ||
      attrs.ph_distinct_id ||
      (event && event.clientId) ||
      'anon_' + Date.now()
    );
  }

  function identifyIfEmail(checkout, attrs, timestamp) {
    var email = checkout && checkout.email;
    if (!email) return;
    var setProps = {
      email: email,
      shopify_customer_id: (checkout.order && checkout.order.customer && checkout.order.customer.id) || '',
    };
    var props = { $set: setProps };
    if (attrs.ph_distinct_id && attrs.ph_distinct_id !== email) {
      props.$anon_distinct_id = attrs.ph_distinct_id;
    }
    sendEvent('$identify', email, props, timestamp);
  }

  analytics.subscribe('checkout_completed', function (event) {
    var checkout = event.data && event.data.checkout;
    if (!checkout) return;
    var attrs = attrMap(checkout);
    var order = checkout.order || {};
    var total = checkout.totalPrice || {};
    var distinctId = resolveDistinctId(checkout, attrs, event);

    identifyIfEmail(checkout, attrs, event.timestamp);

    sendEvent(
      'Purchase',
      distinctId,
      {
        value: money(total),
        revenue: money(total),
        currency: total.currencyCode || 'NZD',
        order_id: order.id || checkout.token || '',
        order_number: order.name || order.id || '',
        email: checkout.email || '',
        item_count: (checkout.lineItems || []).reduce(function (n, i) {
          return n + (i.quantity || 0);
        }, 0),
        products: mapLineItems(checkout),
        utm_source: attrs.utm_source || '',
        utm_medium: attrs.utm_medium || '',
        utm_campaign: attrs.utm_campaign || '',
        utm_content: attrs.utm_content || '',
        utm_term: attrs.utm_term || '',
        gclid: attrs.gclid || '',
        gbraid: attrs.gbraid || '',
        gad_source: attrs.gad_source || '',
        landing_page: attrs.landing_page || '',
        source: 'shopify_customer_events',
        shopify_client_id: event.clientId || '',
      },
      event.timestamp
    );
  });

  analytics.subscribe('checkout_started', function (event) {
    var checkout = event.data && event.data.checkout;
    if (!checkout) return;
    var attrs = attrMap(checkout);
    var total = checkout.totalPrice || {};
    var distinctId = resolveDistinctId(checkout, attrs, event);

    identifyIfEmail(checkout, attrs, event.timestamp);

    sendEvent(
      'Checkout Started',
      distinctId,
      {
        value: money(total),
        currency: total.currencyCode || 'NZD',
        item_count: (checkout.lineItems || []).reduce(function (n, i) {
          return n + (i.quantity || 0);
        }, 0),
        products: mapLineItems(checkout),
        utm_source: attrs.utm_source || '',
        utm_medium: attrs.utm_medium || '',
        utm_campaign: attrs.utm_campaign || '',
        gclid: attrs.gclid || '',
        source: 'shopify_customer_events',
        shopify_client_id: event.clientId || '',
      },
      event.timestamp
    );
  });
})();
