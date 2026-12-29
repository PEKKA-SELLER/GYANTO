const crypto = require('crypto');
const Razorpay = require('razorpay');
const Product = require('../models/Product');
const Purchase = require('../models/Purchase');

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// @route   POST /api/payment/create-order
// @access  Public (guest or logged-in)
const createOrder = async (req, res) => {
  try {
    const { productId, guestEmail, guestName } = req.body;
    const isGuest = !req.user;

    if (typeof productId !== 'string' || !/^[a-f0-9]{24}$/.test(productId) ||
        (isGuest && (typeof guestEmail !== 'string' || guestEmail.length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail) ||
          typeof guestName !== 'string' || !guestName.trim() || guestName.length > 100))) {
      return res.status(400).json({ success: false, message: 'Check the product, name and email address.' });
    }

    const product = await Product.findById(productId);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found.' });

    // Check duplicate for logged-in users
    if (!isGuest) {
      const alreadyPurchased = await Purchase.findOne({ user: req.user._id, product: productId });
      if (alreadyPurchased) {
        return res.status(400).json({ success: false, message: 'Already purchased.' });
      }
    }

    // Free product
    if (product.isFree || product.price === 0) {
      const downloadToken = crypto.randomBytes(32).toString('hex');
      const purchaseData = {
        product: productId,
        amount: 0,
        status: 'completed',
        downloadToken,
        ...(isGuest ? { guestEmail, guestName } : { user: req.user._id }),
      };
      const purchase = await Purchase.create(purchaseData);
      return res.status(200).json({ success: true, free: true, downloadToken: purchase.downloadToken });
    }

    const order = await razorpay.orders.create({
      amount: Math.round(product.price * 100),
      currency: 'INR',
      receipt: crypto.randomUUID(),
      notes: {
        productId: productId.toString(),
        guestEmail: isGuest ? guestEmail : '',
        guestName: isGuest ? guestName : '',
        userId: req.user ? req.user._id.toString() : '',
      },
    });

    res.status(200).json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
      productName: product.title,
    });
  } catch (error) {
    console.error('Create order error:', error.statusCode || error.name);
    res.status(500).json({ success: false, message: 'Could not create payment order.' });
  }
};

// @route   POST /api/payment/verify
// @access  Public (guest or logged-in)
const verifyPayment = async (req, res) => {
  try {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId,
      razorpay_signature: signature, productId } = req.body;
    if (![orderId, paymentId, signature, productId].every(value => typeof value === 'string') ||
        !/^order_[a-zA-Z0-9]+$/.test(orderId) || !/^pay_[a-zA-Z0-9]+$/.test(paymentId) ||
        !/^[a-f0-9]{64}$/.test(signature) || !/^[a-f0-9]{24}$/.test(productId)) {
      return res.status(400).json({ success: false, message: 'Invalid payment fields.' });
    }

    const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(orderId + '|' + paymentId).digest();
    if (!crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'))) {
      return res.status(400).json({ success: false, message: 'Invalid payment signature.' });
    }

    // The order records the price and buyer at checkout, even if the catalog changes.
    const [order, payment] = await Promise.all([
      razorpay.orders.fetch(orderId), razorpay.payments.fetch(paymentId),
    ]);
    const notes = order.notes || {};
    if (order.id !== orderId || notes.productId !== productId ||
        (notes.userId || '') !== (req.user?._id.toString() || '') ||
        payment.id !== paymentId || payment.order_id !== orderId ||
        order.currency !== 'INR' || payment.currency !== 'INR' ||
        !(Number(order.amount) > 0) || Number(payment.amount) !== Number(order.amount)) {
      return res.status(400).json({ success: false, message: 'Payment details do not match the order.' });
    }
    if (payment.status !== 'captured') {
      return res.status(409).json({ success: false, message: 'Payment not confirmed yet.' });
    }

    const purchase = await Purchase.findOneAndUpdate(
      { razorpayOrderId: orderId },
      { $setOnInsert: {
        product: productId, razorpayPaymentId: paymentId,
        amount: Number(order.amount) / 100, status: 'completed',
        downloadToken: crypto.randomBytes(32).toString('hex'),
        ...(req.user ? { user: req.user._id } : { guestEmail: notes.guestEmail, guestName: notes.guestName }),
      } },
      { upsert: true, new: true }
    );
    if (purchase.status !== 'completed' || purchase.product.toString() !== productId ||
        purchase.razorpayPaymentId !== paymentId) {
      return res.status(409).json({ success: false, message: 'Order already processed.' });
    }

    res.status(200).json({
      success: true,
      message: 'Payment verified! Product unlocked.',
      downloadToken: purchase.downloadToken,
    });
  } catch (error) {
    console.error('Verify payment error:', error.statusCode || error.name);
    res.status(500).json({ success: false, message: 'Server error during verification.' });
  }
};

module.exports = { createOrder, verifyPayment };
