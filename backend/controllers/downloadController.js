const fs = require('fs');
const path = require('path');
const Product = require('../models/Product');
const Purchase = require('../models/Purchase');

// @route   GET /api/download/:productId?token=xxx  (guest)  OR with JWT (logged-in)
// @access  Public with valid token OR Private
const downloadPdf = async (req, res) => {
  try {
    const { productId } = req.params;
    const token = req.get('X-Download-Token') || req.query.token;
    if (token !== undefined && (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))) {
      return res.status(403).json({ success: false, message: 'Invalid download token.' });
    }
    res.set('Cache-Control', 'private, no-store');

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found.' });
    }

    let hasPurchased = false;

    if (product.isFree || product.price === 0) {
      hasPurchased = true;
    } else if (token) {
      // Guest download via token
      const purchase = await Purchase.findOne({ product: productId, downloadToken: token, status: 'completed' });
      hasPurchased = !!purchase;
    } else if (req.user) {
      const purchase = await Purchase.findOne({ user: req.user._id, product: productId, status: 'completed' });
      hasPurchased = !!purchase;
    }

    if (!hasPurchased) {
      return res.status(403).json({ success: false, message: 'Access denied. Please purchase this product first.' });
    }

    if (!product.pdfFile) {
      return res.status(404).json({ success: false, message: 'PDF file not found.' });
    }

    const filename = (product.title || 'ebook') + '.pdf';
    if (/^\/uploads\/pdfs\/[\w.-]+\.pdf$/.test(product.pdfFile)) {
      const file = path.join(__dirname, '..', product.pdfFile);
      if (fs.existsSync(file)) return res.download(file, filename);
    }
    const failed = () => {
      if (res.headersSent) return res.destroy();
      res.status(502).json({ success: false, message: 'PDF unavailable. Please retry.' });
    };
    if (!product.pdfFile.startsWith('https://res.cloudinary.com/')) return failed();
    const request = require('https').get(product.pdfFile, upstream => {
      if (upstream.statusCode !== 200) {
        upstream.resume();
        return failed();
      }
      res.attachment(filename);
      require('stream').pipeline(upstream, res, () => {});
    });
    request.setTimeout(30000, () => request.destroy(new Error('Timeout')));
    request.on('error', failed);
  } catch (error) {
    console.error('Download error:', error);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: 'Server error.' });
    }
  }
};

// @route   GET /api/purchases/my
// @access  Private
const getMyPurchases = async (req, res) => {
  try {
    const purchases = await Purchase.find({
      user: req.user._id,
      status: 'completed',
    })
      .populate('product', '-pdfFile')
      .sort('-createdAt');

    res.status(200).json({ success: true, purchases });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// @route   GET /api/purchases/check/:productId
// @access  Private
const checkPurchase = async (req, res) => {
  try {
    const { productId } = req.params;

    const product = await Product.findById(productId).select('price isFree');
    if (!product) {
      return res.status(404).json({ success: false, message: 'Product not found.' });
    }

    if (product.isFree || product.price === 0) {
      return res.status(200).json({ success: true, purchased: true, free: true });
    }

    const purchase = await Purchase.findOne({
      user: req.user._id,
      product: productId,
      status: 'completed',
    });

    res.status(200).json({ success: true, purchased: !!purchase });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { downloadPdf, getMyPurchases, checkPurchase };
