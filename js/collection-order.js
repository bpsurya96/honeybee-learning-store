/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Collection Item (Divine Stories, Ocean Kits,
   Return Gifts) → Add to Unified Cart
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var form = document.getElementById('colCartForm');
  if (!form) return;

  var itemId = form.getAttribute('data-item-id') || '';
  var itemKind = form.getAttribute('data-item-kind') || '';
  var itemTitle = form.getAttribute('data-item-title') || '';
  var itemImage = form.getAttribute('data-item-image') || '';
  var itemEmoji = form.getAttribute('data-item-emoji') || '🎁';
  var minQty = parseInt(form.getAttribute('data-min-qty') || '1', 10) || 1;
  var unitPrice = Number(form.getAttribute('data-unit-price') || '0');

  function fmtINR(v) {
    return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function refresh() {
    var qty = Math.max(minQty, parseInt(document.getElementById('colQty').value, 10) || minQty);
    document.getElementById('cpUnit').textContent = fmtINR(unitPrice);
    document.getElementById('cpQty').textContent = String(qty);
    document.getElementById('cpTotal').textContent = fmtINR(unitPrice * qty);
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var err = document.getElementById('colFormError');
    err.style.display = 'none';
    var qty = parseInt(document.getElementById('colQty').value, 10);
    if (!Number.isInteger(qty) || qty < minQty || qty > 500) {
      err.textContent = itemKind === 'return_gift'
        ? 'Minimum 10 sets required for Birthday Return Gifts.'
        : 'Quantity must be between 1 and 500.';
      err.style.display = 'block';
      return;
    }
    var childEl = document.getElementById('colChildName');
    var partyEl = document.getElementById('colPartyDate');
    var custom = {};
    if (partyEl && partyEl.value) custom.party_date = partyEl.value;

    global.HBLCart.addItem({
      item_kind: itemKind,
      legacy_item_id: itemId,
      title: itemTitle,
      unit_price: unitPrice,
      quantity: qty,
      min_qty: minQty,
      image_url: itemImage,
      emoji: itemEmoji,
      child_name: (childEl && childEl.value.trim()) || null,
      product_type: (childEl && childEl.value.trim()) ? 'customized' : 'standard',
      customization_details: custom,
      needs_photo: false
    });
  });

  document.getElementById('colQty').addEventListener('input', refresh);
  refresh();

  if (global.HBLAuth && global.HBLAuth.getClient()) {
    global.HBLAuth.getClient().from('legacy_catalog_items').select('price_inr').eq('id', itemId).maybeSingle().then(function (r) {
      if (!r.error && r.data && r.data.price_inr) { unitPrice = Number(r.data.price_inr); refresh(); }
    });
  }
})(window);
