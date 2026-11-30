/**
 * MONNI — GTM / Google Ads deferred custom pixel (Customer Events → "GTM deferred")
 *
 * Replaces the Google & YouTube app pixel in Shopify's sandbox so gtag.js never
 * blocks storefront first paint, while firing the exact Google Ads Purchase
 * conversion (AW-16826543864/a_yzCOfF7bkdEPjdwtc-) on checkout_completed so
 * PMax and Search receive live purchase values.
 *
 * INSTALL
 * 1. Shopify Admin → Settings → Customer events → GTM deferred
 *    https://admin.shopify.com/store/tea-tonic-matakana/settings/customer_events
 * 2. Replace contents with this entire file → Save
 */
(function () {
  var loaded = false;
  var loading = false;
  var waiters = [];
  var ids = ['AW-16826543864', 'GT-5RFWJ4S9'];
  var ADS_PURCHASE_SEND_TO = 'AW-16826543864/a_yzCOfF7bkdEPjdwtc-';

  function runGtag(fn) {
    if (loaded && window.gtag) fn();
    else waiters.push(fn);
  }

  function flush() {
    waiters.splice(0).forEach(function (fn) {
      try { fn(); } catch (e) {}
    });
  }

  function loadGtag() {
    if (loaded || loading) return;
    loading = true;
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = gtag;
    gtag('js', new Date());
    ids.forEach(function (id) {
      gtag('config', id, { send_page_view: false });
    });

    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ids[0];
    s.onload = function () {
      loaded = true;
      flush();
    };
    document.head.appendChild(s);
  }

  function ensureGtag() { loadGtag(); }

  ['scroll', 'click', 'keydown', 'touchstart'].forEach(function (evt) {
    document.addEventListener(evt, loadGtag, { once: true, passive: true });
  });
  if ('requestIdleCallback' in window) {
    requestIdleCallback(loadGtag, { timeout: 4000 });
  } else {
    setTimeout(loadGtag, 2500);
  }

  analytics.subscribe('page_viewed', function (event) {
    ensureGtag();
    runGtag(function () {
      gtag('event', 'page_view', {
        page_location: event.context.document.location.href,
        page_title: event.context.document.title
      });
    });
  });

  analytics.subscribe('product_viewed', function (event) {
    ensureGtag();
    var v = event.data && event.data.productVariant;
    if (!v) return;
    runGtag(function () {
      gtag('event', 'view_item', {
        currency: v.price.currencyCode,
        value: v.price.amount,
        items: [{
          item_id: v.sku || v.id,
          item_name: v.product.title,
          price: v.price.amount,
          quantity: 1
        }]
      });
    });
  });

  analytics.subscribe('product_added_to_cart', function (event) {
    ensureGtag();
    var line = event.data && event.data.cartLine;
    if (!line || !line.merchandise) return;
    var v = line.merchandise;
    runGtag(function () {
      gtag('event', 'add_to_cart', {
        currency: v.price.currencyCode,
        value: v.price.amount * line.quantity,
        items: [{
          item_id: v.sku || v.id,
          item_name: v.product.title,
          price: v.price.amount,
          quantity: line.quantity
        }]
      });
    });
  });

  analytics.subscribe('checkout_completed', function (event) {
    ensureGtag();
    var checkout = event.data && event.data.checkout;
    if (!checkout) return;
    var orderId = (checkout.order && checkout.order.id) || checkout.token || '';
    var totalVal = checkout.totalPrice ? parseFloat(checkout.totalPrice.amount) : 0;
    var currency = checkout.currencyCode || (checkout.totalPrice && checkout.totalPrice.currencyCode) || 'NZD';

    runGtag(function () {
      // 1. Google Ads primary Purchase conversion (feeds PMax & Search bidding)
      gtag('event', 'conversion', {
        send_to: ADS_PURCHASE_SEND_TO,
        value: isNaN(totalVal) ? 0 : totalVal,
        currency: currency,
        transaction_id: orderId
      });

      // 2. GA4 purchase event
      gtag('event', 'purchase', {
        transaction_id: orderId,
        currency: currency,
        value: isNaN(totalVal) ? 0 : totalVal,
        tax: checkout.totalTax && checkout.totalTax.amount,
        shipping: checkout.shippingLine && checkout.shippingLine.price && checkout.shippingLine.price.amount
      });
    });
  });
})();
