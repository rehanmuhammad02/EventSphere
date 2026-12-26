const ENV = (process.env.SAFEPAY_ENV || 'sandbox').toLowerCase();
const API = ENV === 'production' ? 'https://api.getsafepay.com'
          : ENV === 'development' ? 'https://dev.api.getsafepay.com'
          : 'https://sandbox.api.getsafepay.com';
const CHECKOUT = ENV === 'production' ? 'https://getsafepay.com/embedded/'
               : ENV === 'development' ? 'https://dev.api.getsafepay.com/embedded/'
               : 'https://sandbox.api.getsafepay.com/embedded/';
const ENV_PARAM = ENV === 'production' ? 'production' : ENV === 'development' ? 'development' : 'sandbox';

function need() {
  if (!process.env.SAFEPAY_PUBLIC_KEY || !process.env.SAFEPAY_SECRET_KEY) {
    throw new Error('SAFEPAY_PUBLIC_KEY / SAFEPAY_SECRET_KEY .env mein nahi hain');
  }
}
const headers = function () {
  return { 'X-SFPY-MERCHANT-SECRET': process.env.SAFEPAY_SECRET_KEY, 'Content-Type': 'application/json', 'Accept': 'application/json' };
};

async function createCheckoutSession(o) {
  need();
  const r1 = await fetch(API + '/order/payments/v3/', {
    method: 'POST', headers: headers(),
    body: JSON.stringify({
      merchant_api_key: process.env.SAFEPAY_PUBLIC_KEY,
      intent: 'CYBERSOURCE',
      mode: 'payment',
      currency: o.currency,
      amount: Math.round(Number(o.amount) * 100),
      metadata: { source: 'hosted', order_id: o.orderId }
    })
  });
  const j1 = await r1.json().catch(function () { return {}; });
  const tracker = j1 && j1.data && j1.data.tracker && j1.data.tracker.token;
  if (!r1.ok || !tracker) throw new Error('Safepay tracker create failed (HTTP ' + r1.status + '): ' + JSON.stringify(j1));

  // 2) tbt
  const r2 = await fetch(API + '/client/passport/v1/token', { method: 'POST', headers: headers() });
  const j2 = await r2.json().catch(function () { return {}; });
  const tbt = j2 && j2.data;
  if (!r2.ok || !tbt || typeof tbt !== 'string') throw new Error('Safepay passport token failed (HTTP ' + r2.status + '): ' + JSON.stringify(j2));

  // 3) checkout URL
  const qs = new URLSearchParams({
    environment: ENV_PARAM, tracker: tracker, tbt: tbt, source: 'hosted',
    order_id: o.orderId, redirect_url: o.redirectUrl, cancel_url: o.cancelUrl
  });
  return { token: tracker, checkoutUrl: CHECKOUT + '?' + qs.toString() };
}

async function fetchTracker(token) {
  const r = await fetch(API + '/reporter/api/v1/payments/' + encodeURIComponent(token), { headers: headers() });
  if (!r.ok) throw new Error('Safepay tracker lookup failed: HTTP ' + r.status);
  const j = await r.json();
  const d = (j && j.data) || {};
  const t = d.tracker || d;
  const state = t.state || d.state || '';
  if (!state) console.log('[safepay] raw tracker response:', JSON.stringify(j));
  return { state: state, raw: t };
}

module.exports = { createCheckoutSession: createCheckoutSession, fetchTracker: fetchTracker, ENV: ENV };