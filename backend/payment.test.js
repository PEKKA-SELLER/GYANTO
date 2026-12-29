const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

process.env.RAZORPAY_KEY_SECRET = 'test-secret';
const productId = 'a'.repeat(24);
const order = { id: 'order_test', amount: 9900, currency: 'INR', notes: { productId, guestEmail: 'buyer@example.org' } };
const payment = { id: 'pay_test', order_id: order.id, amount: 9900, currency: 'INR', status: 'captured' };
const body = {
  productId, razorpay_order_id: order.id, razorpay_payment_id: payment.id,
  razorpay_signature: crypto.createHmac('sha256', 'test-secret').update('order_test|pay_test').digest('hex'),
};
require('razorpay');
require.cache[require.resolve('razorpay')].exports = class {
  orders = { fetch: async () => order };
  payments = { fetch: async () => payment };
};
const Purchase = require('./models/Purchase');
const { verifyPayment } = require('./controllers/paymentController');
const { downloadPdf } = require('./controllers/downloadController');
function response() {
  return {
    set() {},
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; },
  };
}

test('verification rejects invalid fields, signatures, product and buyer mismatches', async () => {
  for (const req of [
    { body: {} },
    { body: { ...body, razorpay_signature: '0'.repeat(64) } },
    { body: { ...body, productId: 'b'.repeat(24) } },
    { body, user: { _id: 'another-user' } },
  ]) {
    const res = response();
    await verifyPayment(req, res);
    assert.equal(res.code, 400);
  }
});

test('payment must match the order, currency, amount and be captured', async () => {
  for (const [key, value, status] of [
    ['order_id', 'order_other', 400], ['currency', 'USD', 400],
    ['amount', 100, 400], ['status', 'authorized', 409],
  ]) {
    const old = payment[key];
    payment[key] = value;
    const res = response();
    await verifyPayment({ body }, res);
    payment[key] = old;
    assert.equal(res.code, status);
  }
});

test('retries return the original token and use the buyer from the order', async t => {
  let record;
  t.mock.method(Purchase, 'findOneAndUpdate', async (filter, update, options) => {
    assert.deepEqual(filter, { razorpayOrderId: order.id });
    assert.ok(options.upsert && options.new);
    record ||= update.$setOnInsert;
    return record;
  });
  for (let i = 0; i < 2; i++) {
    const res = response();
    await verifyPayment({ body: { ...body, guestEmail: 'other@example.org' } }, res);
    assert.equal(res.code, 200);
    assert.equal(record.guestEmail, order.notes.guestEmail);
    assert.equal(record.amount, 99);
    assert.equal(res.data.downloadToken, record.downloadToken);
  }
});

test('malformed download credentials are rejected before database access', async () => {
  for (const token of [{}, ['invalid'], 'bad']) {
    const res = response();
    await downloadPdf({ params: { productId }, get() {}, query: { token } }, res);
    assert.equal(res.code, 403);
  }
});
