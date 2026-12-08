// Paid access settings. Leave a link empty to hide that button.
window.BOOK_PAY = {
  stripe: "https://buy.stripe.com/test_aFa8wQgBN8jd6CF16Dgfu00",  // Stripe Payment Link (card payments)
  price: "£14",                                                   // price shown on the Stripe button
  chapa: "",      // "https://niegtrixoaqsiozzbtne.supabase.co/functions/v1/chapa" once Chapa is set up
  priceEtb: ""    // e.g. "1,500 ብር"
};
// Back from Chapa: confirm the payment, then reload so the chapters unlock.
(function () {
  var q = new URLSearchParams(location.search), tx = q.get('tx');
  if (q.get('paid') !== 'chapa' || !tx || !window.BOOK_PAY.chapa) return;
  fetch(window.BOOK_PAY.chapa, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tx_ref: tx }) })
    .catch(function () {})
    .then(function () { location.replace(location.pathname + location.hash) });
})();
