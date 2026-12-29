const Product = require('../models/Product');
const { uploadToCloudinary } = require('../middleware/uploadMiddleware');

// @route   GET /api/products
// @access  Public
const getAllProducts = async (req, res) => {
  try {
    const products = await Product.find().select('-pdfFile -createdBy').sort('-createdAt').lean();
    res.status(200).json({ success: true, products });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// @route   GET /api/products/:id
// @access  Public
const getProductById = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id).select('-pdfFile');
    if (!product) return res.status(404).json({ success: false, message: 'Product not found.' });
    res.status(200).json({ success: true, product });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// @route   POST /api/admin/products
// @access  Admin
const createProduct = async (req, res) => {
  try {
    const { title, description, price, isFree } = req.body;

    if (!title || !description || price === undefined) {
      return res.status(400).json({ success: false, message: 'Title, description, and price are required.' });
    }
    if (!req.files || !req.files.pdfFile) {
      return res.status(400).json({ success: false, message: 'PDF file is required.' });
    }

    const amount = Number(price);
    if (!Number.isFinite(amount) || amount < 0 || Math.round(amount * 100) / 100 !== amount ||
        !req.files.pdfFile[0].buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
      return res.status(400).json({ success: false, message: 'Check the PDF and price.' });
    }

    // Only the server receives the signed delivery URL.
    const pdfResult = await uploadToCloudinary(req.files.pdfFile[0].buffer, {
      folder: 'helpdost/pdfs',
      resource_type: 'image',
      type: 'authenticated',
      public_id: require('crypto').randomUUID(),
    });

    // Upload cover image to Cloudinary (if provided)
    let coverUrl = '';
    if (req.files.coverImage) {
      const coverResult = await uploadToCloudinary(req.files.coverImage[0].buffer, {
        folder: 'helpdost/covers',
        resource_type: 'image',
      });
      coverUrl = coverResult.secure_url;
    }

    const product = await Product.create({
      title,
      description,
      price: Number(price),
      isFree: isFree === 'true' || Number(price) === 0,
      coverImage: coverUrl,
      pdfFile: require('../config/cloudinary').url(pdfResult.public_id, {
        type: 'authenticated', format: 'pdf', secure: true, sign_url: true, version: pdfResult.version,
      }),
      createdBy: req.user._id,
    });

    const { pdfFile, ...summary } = product.toObject();
    res.status(201).json({ success: true, product: summary });
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// @route   DELETE /api/admin/products/:id
// @access  Admin
const deleteProduct = async (req, res) => {
  try {
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found.' });
    res.status(200).json({ success: true, message: 'Product deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// @route   GET /api/admin/products
// @access  Admin
const getAllProductsAdmin = async (req, res) => {
  try {
    const products = await Product.find().select("-pdfFile").sort('-createdAt');
    res.status(200).json({ success: true, products });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { getAllProducts, getProductById, createProduct, deleteProduct, getAllProductsAdmin };
