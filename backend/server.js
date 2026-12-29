require('dotenv').config();
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const path = require('path');

const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const downloadRoutes = require('./routes/downloadRoutes');
const adminRoutes = require('./routes/adminRoutes');

// Connect to MongoDB
connectDB().then(async () => {
  if (process.env.SEED_ON_START === 'true') {
    const bcrypt = require('bcryptjs')
    const User = require('./models/User')
    const existing = await User.findOne({ email: process.env.ADMIN_EMAIL })
    if (!existing) {
      const hashed = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12)
      await User.create({ name: process.env.ADMIN_NAME, email: process.env.ADMIN_EMAIL, password: hashed, role: 'admin' })
      console.log('✅ Admin created:', process.env.ADMIN_EMAIL)
    }
  }
})

const app = express();
app.disable('x-powered-by');
app.set('query parser', 'simple');
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
});

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(
  cors({
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// ─── Static: Cover images only (PDFs are NOT served statically) ────────────────
app.use('/uploads/covers', express.static(path.join(__dirname, 'uploads/covers')));

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/download', downloadRoutes);
app.use('/api/admin', adminRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'HelpDost API is running 🚀' });
});

// ─── 404 handler ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found.' });
});

// ─── Global error handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Global error:', err);
  res.status(err.status || 500).json({
    success: false,
    message: 'Request could not be processed.',
  });
});

// ─── Start Server ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 HelpDost backend running on http://localhost:${PORT}`);
});
