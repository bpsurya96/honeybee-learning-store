/* ═══════════════════════════════════════════════════════════════════════════
   HoneyBee Learning — Modular Shipping & Courier Integration Layer
   Provider-independent interface supporting Manual mode today and server-side
   aggregator APIs (Shiprocket, NimbusPost, Shippo) via Supabase Edge Functions.

   SECURITY NOTE:
   - Never store provider API tokens, passwords, or secret keys in this file.
   - Live API calls must be proxied through an authenticated backend endpoint
     (e.g., Supabase Edge Function `shipping-proxy`) with secrets stored in
     server environment variables.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var SHIPPING_STATUSES = [
    'Not Shipped',
    'Ready to Ship',
    'Shipped',
    'In Transit',
    'Out for Delivery',
    'Delivered',
    'Delivery Failed',
    'Returned'
  ];

  var COURIER_PRESETS = [
    { name: 'India Post', trackingTemplate: 'https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx' },
    { name: 'DTDC', trackingTemplate: 'https://www.dtdc.in/tracking.asp' },
    { name: 'Delhivery', trackingTemplate: 'https://www.delhivery.com/track/package/{tracking}' },
    { name: 'Blue Dart', trackingTemplate: 'https://www.bluedart.com/tracking' },
    { name: 'Professional Couriers', trackingTemplate: 'https://www.tpcindia.com/' },
    { name: 'Xpressbees', trackingTemplate: 'https://www.xpressbees.com/track?awb={tracking}' },
    { name: 'ST Courier', trackingTemplate: 'https://stcourier.com/track/shipment' },
    { name: 'Shiprocket', trackingTemplate: 'https://shiprocket.co/tracking/{tracking}' },
    { name: 'NimbusPost', trackingTemplate: 'https://ship.nimbuspost.com/shipping/tracking/{tracking}' },
    { name: 'Local / Hand Delivery', trackingTemplate: '' },
    { name: 'Other', trackingTemplate: '' }
  ];

  /**
   * Provider registry.
   * `mode: 'manual'` is active by default on static GitHub Pages hosting.
   * Future API providers check `edgeFunctionUrl` configured via backend/runtime,
   * never embedding secret credentials in client JavaScript.
   */
  var PROVIDERS = {
    manual: {
      code: 'manual',
      label: 'Manual Entry (Active)',
      supportsLiveApi: false,
      isConfigured: function () { return true; },
      createShipment: async function (orderData, shippingData) {
        return {
          ok: true,
          mode: 'manual',
          provider_code: 'manual',
          provider_shipment_id: null,
          courier_company: shippingData.courier_company || '',
          tracking_number: shippingData.tracking_number || '',
          tracking_url: shippingData.tracking_url || '',
          shipping_status: shippingData.shipping_status || 'Not Shipped',
          message: 'Saved in manual shipping mode.'
        };
      },
      fetchTrackingStatus: async function (shippingRecord) {
        return {
          ok: false,
          mode: 'manual',
          live: false,
          shipping_status: (shippingRecord && shippingRecord.shipping_status) || 'Not Shipped',
          message: 'Manual mode active — live courier tracking requires configuring a backend shipping provider.'
        };
      }
    },

    shiprocket: createApiProviderAdapter('shiprocket', 'Shiprocket (API Ready — Backend Required)'),
    nimbuspost: createApiProviderAdapter('nimbuspost', 'NimbusPost (API Ready — Backend Required)'),
    shippo: createApiProviderAdapter('shippo', 'Shippo (API Ready — Backend Required)')
  };

  function createApiProviderAdapter(code, label) {
    return {
      code: code,
      label: label,
      supportsLiveApi: true,
      isConfigured: function () {
        var cfg = global.HBL_CONFIG || {};
        return Boolean(cfg.SHIPPING_PROXY_URL && Array.isArray(cfg.ENABLED_SHIPPING_PROVIDERS) && cfg.ENABLED_SHIPPING_PROVIDERS.indexOf(code) !== -1);
      },
      createShipment: async function (_orderData, _shippingData) {
        var cfg = global.HBL_CONFIG || {};
        if (!this.isConfigured()) {
          return {
            ok: false,
            mode: 'unconfigured',
            provider_code: code,
            message: label + ': Configure a backend Supabase Edge Function (SHIPPING_PROXY_URL) and server-side API credentials before creating live shipments.'
          };
        }
        return invokeShippingProxy(cfg.SHIPPING_PROXY_URL, {
          action: 'create_shipment',
          provider: code,
          order: _orderData,
          shipping: _shippingData
        });
      },
      fetchTrackingStatus: async function (shippingRecord) {
        var cfg = global.HBL_CONFIG || {};
        if (!this.isConfigured()) {
          return {
            ok: false,
            mode: 'unconfigured',
            live: false,
            provider_code: code,
            shipping_status: (shippingRecord && shippingRecord.shipping_status) || 'Not Shipped',
            message: label + ': Live tracking is not enabled. Set up server-side credentials in Supabase Edge Functions first.'
          };
        }
        return invokeShippingProxy(cfg.SHIPPING_PROXY_URL, {
          action: 'track_shipment',
          provider: code,
          tracking_number: shippingRecord && shippingRecord.tracking_number,
          provider_shipment_id: shippingRecord && shippingRecord.provider_shipment_id
        });
      }
    };
  }

  async function invokeShippingProxy(proxyUrl, body) {
    var headers = { 'Content-Type': 'application/json' };
    if (typeof global.HBLAdminAccessToken === 'string' && global.HBLAdminAccessToken) {
      headers.Authorization = 'Bearer ' + global.HBLAdminAccessToken;
    }
    var res = await global.fetch(proxyUrl, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      throw new Error('Shipping proxy request failed (' + res.status + ')');
    }
    return res.json();
  }

  function getProvider(code) {
    return PROVIDERS[code] || PROVIDERS.manual;
  }

  function getProviders() {
    return Object.keys(PROVIDERS).map(function (k) {
      var p = PROVIDERS[k];
      return {
        code: p.code,
        label: p.label,
        supportsLiveApi: p.supportsLiveApi,
        configured: p.isConfigured()
      };
    });
  }

  function validateTrackingUrl(url) {
    var trimmed = String(url || '').trim();
    if (!trimmed) return { valid: true, url: '' };
    try {
      var parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { valid: false, error: 'Tracking URL must start with http:// or https://' };
      }
      return { valid: true, url: parsed.toString() };
    } catch (_) {
      return { valid: false, error: 'Enter a valid Tracking URL (e.g. https://...)' };
    }
  }

  function suggestTrackingUrl(courierCompany, trackingNumber) {
    var tn = String(trackingNumber || '').trim();
    var preset = COURIER_PRESETS.find(function (c) {
      return c.name.toLowerCase() === String(courierCompany || '').trim().toLowerCase();
    });
    if (!preset || !preset.trackingTemplate) return '';
    if (preset.trackingTemplate.indexOf('{tracking}') !== -1) {
      return tn ? preset.trackingTemplate.replace('{tracking}', encodeURIComponent(tn)) : '';
    }
    return preset.trackingTemplate;
  }

  global.HBLShipping = {
    SHIPPING_STATUSES: SHIPPING_STATUSES,
    COURIER_PRESETS: COURIER_PRESETS,
    getProvider: getProvider,
    getProviders: getProviders,
    validateTrackingUrl: validateTrackingUrl,
    suggestTrackingUrl: suggestTrackingUrl
  };
})(window);
