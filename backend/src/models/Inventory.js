const mongoose = require('mongoose');

/**
 * Inventory Model - Medicine inventory management for pharmacy
 * Fields: user_id, medicine_name, expiry_date, quantity, cost_price, selling_price, cause, how_to_use, side_effects, disclaimer, prescription_required
 * Used for tracking medicine inventory levels and stock management
 */
const inventorySchema = new mongoose.Schema({
  user_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'User ID is required']
  },
  // Medicine Name (previously item_name)
  item_name: {
    type: String,
    required: [true, 'Medicine name is required'],
    trim: true,
    maxlength: [200, 'Medicine name cannot exceed 200 characters']
  },
  medicine_name: {
    type: String,
    trim: true,
    maxlength: [200, 'Medicine name cannot exceed 200 characters']
  },
  // Quantity (previously stock_qty)
  stock_qty: {
    type: Number,
    required: [true, 'Quantity is required'],
    min: [0, 'Quantity cannot be negative'],
    default: 0
  },
  quantity: {
    type: Number,
    min: [0, 'Quantity cannot be negative']
  },
  unit: {
    type: String,
    enum: ['tablet', 'capsule', 'bottle', 'strip', 'piece', 'ml', 'mg', 'kg', 'litre'],
    default: 'piece',
    trim: true
  },
  // Pricing
  price_per_unit: {
    type: Number,
    required: [true, 'Price per unit is required'],
    min: [0, 'Price cannot be negative']
  },
  cost_price: {
    type: Number,
    required: [true, 'Cost price is required'],
    min: [0, 'Cost price cannot be negative']
  },
  selling_price: {
    type: Number,
    required: [true, 'Selling price is required'],
    min: [0, 'Selling price cannot be negative']
  },
  // Medicine-specific fields
  expiry_date: {
    type: Date,
    required: [true, 'Expiry date is required']
  },
  cause: {
    type: String,
    required: [true, 'Cause/Usage is required'],
    trim: true,
    maxlength: [500, 'Cause cannot exceed 500 characters']
  },
  how_to_use: {
    type: String,
    required: [true, 'How to use is required'],
    trim: true,
    maxlength: [1000, 'How to use cannot exceed 1000 characters']
  },
  side_effects: {
    type: String,
    required: [true, 'Side effects are required'],
    trim: true,
    maxlength: [1000, 'Side effects cannot exceed 1000 characters']
  },
  disclaimer: {
    type: String,
    required: [true, 'Disclaimer is required'],
    trim: true,
    maxlength: [500, 'Disclaimer cannot exceed 500 characters'],
    default: 'Consult a doctor before prolonged use'
  },
  prescription_required: {
    type: Boolean,
    required: [true, 'Prescription requirement must be specified'],
    default: false
  },
  min_stock_level: {
    type: Number,
    min: [0, 'Minimum stock level cannot be negative'],
    default: 5
  },
  category: {
    type: String,
    enum: [
      'Analgesics',
      'Antibiotics',
      'Antivirals',
      'Antifungals',
      'Antihistamines',
      'Antipyretics',
      'Cardiovascular',
      'Dermatology',
      'Diabetes',
      'Gastrointestinal',
      'Respiratory',
      'Vitamins & Supplements',
      'First Aid',
      'Baby Care',
      'Other'
    ],
    default: 'Other',
    trim: true
  },
  description: {
    type: String,
    trim: true,
    maxlength: [500, 'Description cannot exceed 500 characters']
  },
  expected_usage_days: {
    type: Number,
    min: [0, 'Expected usage days cannot be negative'],
    default: null
  },
  barcode: {
    type: String,
    trim: true,
    maxlength: [50, 'Barcode cannot exceed 50 characters'],
    default: null
  },
  // Discount & Campaign fields
  active_discount: {
    type: Number,
    min: 0,
    max: 100,
    default: 0 // Percentage discount currently active
  },
  discounted_price: {
    type: Number,
    min: 0,
    default: null // Calculated selling price after discount
  },
  sales_velocity: {
    type: Number,
    default: 0 // Units sold per week (calculated from sales data)
  },
  last_velocity_update: {
    type: Date,
    default: null
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Index for efficient queries
inventorySchema.index({ user_id: 1, item_name: 1 }, { unique: true });
inventorySchema.index({ user_id: 1, stock_qty: 1 });

// Pre-save middleware to sync medicine fields
inventorySchema.pre('save', function (next) {
  // Sync medicine_name with item_name
  if (this.medicine_name && !this.item_name) {
    this.item_name = this.medicine_name;
  } else if (this.item_name && !this.medicine_name) {
    this.medicine_name = this.item_name;
  }

  // Sync quantity with stock_qty
  if (this.quantity && !this.stock_qty) {
    this.stock_qty = this.quantity;
  } else if (this.stock_qty && !this.quantity) {
    this.quantity = this.stock_qty;
  }

  // Ensure price_per_unit matches selling_price
  if (this.selling_price) {
    this.price_per_unit = this.selling_price;
  }

  next();
});

// Virtual for inventory summary
inventorySchema.virtual('summary').get(function () {
  return {
    id: this._id,
    item_name: this.item_name,
    stock_qty: this.stock_qty,
    cost_price: this.cost_price,
    selling_price: this.selling_price,
    price_per_unit: this.selling_price, // For backward compatibility
    total_cost_value: this.stock_qty * this.cost_price,
    total_selling_value: this.stock_qty * this.selling_price,
    profit_per_unit: this.selling_price - this.cost_price,
    total_potential_profit: this.stock_qty * (this.selling_price - this.cost_price),
    createdAt: this.createdAt
  };
});

// Virtual for profit margin calculation
inventorySchema.virtual('profitMargin').get(function () {
  if (this.selling_price === 0) return 0;
  return ((this.selling_price - this.cost_price) / this.selling_price * 100).toFixed(2);
});

// Virtual for low stock check
inventorySchema.virtual('isLowStock').get(function () {
  return this.stock_qty <= this.min_stock_level; // Compare against user-defined minimum stock level
});

// Virtual for expiry status
inventorySchema.virtual('expiryStatus').get(function () {
  if (!this.expiry_date) return null;

  const now = new Date();
  const expiryDate = new Date(this.expiry_date);
  const daysUntilExpiry = Math.ceil((expiryDate - now) / (1000 * 60 * 60 * 24));

  if (daysUntilExpiry < 0) {
    return { status: 'expired', daysUntilExpiry, severity: 'critical' };
  } else if (daysUntilExpiry <= 7) {
    return { status: 'expiring_soon', daysUntilExpiry, severity: 'high' };
  } else if (daysUntilExpiry <= 30) {
    return { status: 'expiring_this_month', daysUntilExpiry, severity: 'medium' };
  } else {
    return { status: 'fresh', daysUntilExpiry, severity: 'low' };
  }
});

// Virtual for checking if item is expiring soon (within 7 days)
inventorySchema.virtual('isExpiringSoon').get(function () {
  if (!this.expiry_date) return false;
  const expiryStatus = this.expiryStatus;
  return expiryStatus && (expiryStatus.status === 'expiring_soon' || expiryStatus.status === 'expired');
});

// Virtual for slow velocity check (less than 1 unit per week)
inventorySchema.virtual('isSlowMoving').get(function () {
  return this.sales_velocity < 1;
});

// Virtual for final selling price (with discount applied)
inventorySchema.virtual('finalPrice').get(function () {
  if (this.active_discount > 0 && this.discounted_price) {
    return this.discounted_price;
  }
  return this.selling_price;
});

module.exports = mongoose.model('Inventory', inventorySchema);
