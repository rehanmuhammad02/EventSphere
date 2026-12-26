const express = require('express');
const ctrl = require('../Controllers/paymentController');

const authed = express.Router();
authed.post('/start/:id', ctrl.start);
authed.get('/receipt/:orderId', ctrl.receipt);
authed.get('/resume/:orderId', ctrl.resume);

const callback = express.Router();
callback.all('/return/:order', ctrl.safepayReturn);
callback.get('/cancel/:order', ctrl.safepayCancel);
callback.all('/return', ctrl.safepayReturn);     
callback.get('/cancel', ctrl.safepayCancel);
callback.post('/webhook', ctrl.webhook);

module.exports = { authed: authed, callback: callback };