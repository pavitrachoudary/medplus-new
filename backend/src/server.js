/**
 * MediTrack Backend Server
 * Express.js server with MongoDB connection and API routes
 * Medical Store Management System
 */

const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const dotenv = require('dotenv');
const connectDB = require('./config/db');

// Load environment variables
dotenv.config();

// Import routes
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const salesRoutes = require('./routes/salesRoutes');
const inventoryRoutes = require('./routes/inventoryRoutes');
const aiRoutes = require('./routes/aiRoutes');
const aiRoutesAdvanced = require('./routes/aiRoutesAdvanced');
const chatbotRoutes = require('./routes/chatbotRoutes');
const dataSyncRoutes = require('./routes/dataSyncRoutes');
const conversationalActionRoutes = require('./routes/conversationalActionRoutes');
const messagesRoutes = require('./routes/messagesRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const nearbyShopsRoutes = require('./routes/nearbyShopsRoutes');
const visionRoutes = require('./routes/visionRoutes');
const medicineRoutes = require('./routes/medicineRoutes');
const prescriptionRoutes = require('./routes/prescriptionRoutes');

// Initialize Express app
const app = express();

// Connect to MongoDB
connectDB();

// CORS configuration to allow multiple origins
const allowedOrigins = [
  process.env.FRONTEND_URL,
  'http://localhost:3000',
  'http://localhost:3001',
  'https://Smart Kirana.onrender.com',
  'https://aiforall-8d15.onrender.com',
  // Add your new frontend URL here
];

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin like Postman or curl
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
}));

// Middleware to parse JSON and urlencoded payloads
app.use(bodyParser.json({ limit: '10mb' }));
app.use(bodyParser.urlencoded({ extended: true, limit: '10mb' }));

// Request logging middleware
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'MediTrack Backend Server is running',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    environment: process.env.NODE_ENV || 'development'
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/sales', salesRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/ai', aiRoutesAdvanced); // Advanced AI with OpenAI, ElevenLabs, Deepgram support
app.use('/api/ai-basic', aiRoutes); // Fallback basic AI routes
app.use('/api/chatbot', chatbotRoutes); // AI Chatbot with multilingual voice support
app.use('/api/sync', dataSyncRoutes); // Data synchronization between stores and customers
app.use('/api/conversational', conversationalActionRoutes); // Phase 7: Conversational DB actions with confirmation
app.use('/api/messages', messagesRoutes);
app.use('/api/notifications', notificationRoutes); // User notifications
app.use('/api/nearby-shops', nearbyShopsRoutes); // Find nearby shops by location
app.use('/api/vision', visionRoutes);    // AI Vision product scanner
app.use('/api/medicines', medicineRoutes); // 🏥 Medical store - Medicine inventory
app.use('/api/prescriptions', prescriptionRoutes); // 🏥 Medical store - Prescription billing

// Root endpoint
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Welcome to MediTrack API',
    version: '1.0.0',
    endpoints: {
      health: '/health',
      auth: '/api/auth',
      users: '/api/users',
      sales: '/api/sales',
      expenses: '/api/expenses',
      inventory: '/api/inventory',
      customers: '/api/customers',
      ai: '/api/ai',
      messages: '/api/messages'
    },
    note: 'All endpoints are ready for Phase 2 implementation'
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'API endpoint not found',
    path: req.originalUrl,
    method: req.method
  });
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Server Error:', error);
  res.status(500).json({
    success: false,
    message: 'Internal server error',
    error: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong'
  });
});

// Start server
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log('🚀 MediTrack Backend Server Started');
  console.log(`📡 Server running on port ${PORT}`);
  console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`📊 Database: ${process.env.MONGODB_URI || 'mongodb://localhost:27017/smartkirana'}`);
  console.log('✅ Ready for Phase 2-6 development');
  console.log('🔗 API Documentation: http://localhost:' + PORT);
});
