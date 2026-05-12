const mongoose = require('mongoose');

/**
 * Medicine Model - Pharmacy inventory management
 * Complete medicine information including regulatory and safety data
 */
const medicineSchema = new mongoose.Schema({
    user_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: [true, 'Pharmacy ID is required']
    },

    // Basic Information
    medicine_name: {
        type: String,
        required: [true, 'Medicine name is required'],
        trim: true,
        maxlength: [200, 'Medicine name cannot exceed 200 characters']
    },
    generic_name: {
        type: String,
        required: [true, 'Generic name is required'],
        trim: true,
        maxlength: [200, 'Generic name cannot exceed 200 characters']
    },

    // Classification
    category: {
        type: String,
        required: [true, 'Category is required'],
        enum: [
            'Analgesics',
            'Antibiotics',
            'Antivirals',
            'Antifungals',
            'Antihistamines',
            'Antipyretics',
            'Antiseptics',
            'Cardiovascular',
            'Dermatology',
            'Diabetes',
            'Gastrointestinal',
            'Hormones',
            'Immunosuppressants',
            'Neurological',
            'Respiratory',
            'Vitamins & Supplements',
            'Ayurvedic',
            'Homeopathic',
            'First Aid',
            'Baby Care',
            'Women Care',
            'Other'
        ],
        trim: true
    },

    // Manufacturer Details
    manufacturer: {
        type: String,
        required: [true, 'Manufacturer name is required'],
        trim: true,
        maxlength: [150, 'Manufacturer name cannot exceed 150 characters']
    },
    batch_number: {
        type: String,
        required: [true, 'Batch number is required'],
        trim: true,
        maxlength: [50, 'Batch number cannot exceed 50 characters']
    },

    // Dates
    manufacturing_date: {
        type: Date,
        required: [true, 'Manufacturing date is required']
    },
    expiry_date: {
        type: Date,
        required: [true, 'Expiry date is required'],
        validate: {
            validator: function (value) {
                return value > this.manufacturing_date;
            },
            message: 'Expiry date must be after manufacturing date'
        }
    },

    // Pricing & Stock
    cost_price: {
        type: Number,
        required: [true, 'Cost price is required'],
        min: [0, 'Cost price cannot be negative']
    },
    selling_price: {
        type: Number,
        required: [true, 'Selling price is required'],
        min: [0, 'Selling price cannot be negative'],
        validate: {
            validator: function (value) {
                return value >= this.cost_price;
            },
            message: 'Selling price must be equal to or higher than cost price'
        }
    },
    mrp: {
        type: Number,
        required: [true, 'MRP is required'],
        min: [0, 'MRP cannot be negative']
    },
    quantity_available: {
        type: Number,
        required: [true, 'Quantity is required'],
        min: [0, 'Quantity cannot be negative'],
        default: 0
    },
    min_stock_level: {
        type: Number,
        min: [0, 'Minimum stock level cannot be negative'],
        default: 10
    },
    unit: {
        type: String,
        enum: ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Cream', 'Ointment', 'Drops', 'Inhaler', 'Powder', 'Gel', 'Spray', 'Lotion', 'Strip', 'Bottle', 'Vial', 'Sachet', 'Tube', 'Box', 'Piece'],
        default: 'Tablet',
        required: [true, 'Unit is required']
    },

    // Medical Information
    dosage_information: {
        type: String,
        required: [true, 'Dosage information is required'],
        trim: true,
        maxlength: [500, 'Dosage information cannot exceed 500 characters']
    },
    usage_instructions: {
        type: String,
        required: [true, 'Usage instructions are required'],
        trim: true,
        maxlength: [1000, 'Usage instructions cannot exceed 1000 characters']
    },
    side_effects: {
        type: String,
        required: [true, 'Side effects information is required'],
        trim: true,
        maxlength: [1000, 'Side effects cannot exceed 1000 characters']
    },

    // Regulatory & Safety
    prescription_required: {
        type: Boolean,
        required: [true, 'Prescription requirement must be specified'],
        default: false
    },
    storage_instructions: {
        type: String,
        required: [true, 'Storage instructions are required'],
        trim: true,
        maxlength: [500, 'Storage instructions cannot exceed 500 characters'],
        default: 'Store in a cool, dry place away from direct sunlight'
    },

    // Additional Information
    description: {
        type: String,
        trim: true,
        maxlength: [1000, 'Description cannot exceed 1000 characters']
    },
    composition: {
        type: String,
        trim: true,
        maxlength: [500, 'Composition cannot exceed 500 characters']
    },
    drug_interactions: {
        type: String,
        trim: true,
        maxlength: [1000, 'Drug interactions cannot exceed 1000 characters']
    },
    contraindications: {
        type: String,
        trim: true,
        maxlength: [1000, 'Contraindications cannot exceed 1000 characters']
    },

    // Tracking
    barcode: {
        type: String,
        trim: true,
        maxlength: [50, 'Barcode cannot exceed 50 characters']
    },
    rack_number: {
        type: String,
        trim: true,
        maxlength: [20, 'Rack number cannot exceed 20 characters']
    },

    // Discount & Offers
    active_discount: {
        type: Number,
        min: 0,
        max: 100,
        default: 0
    },
    discounted_price: {
        type: Number,
        min: 0,
        default: null
    },

    // Analytics
    sales_velocity: {
        type: Number,
        default: 0
    },
    last_velocity_update: {
        type: Date,
        default: null
    },

    // Status flags
    is_active: {
        type: Boolean,
        default: true
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Indexes for efficient queries
medicineSchema.index({ user_id: 1, medicine_name: 1 });
medicineSchema.index({ user_id: 1, generic_name: 1 });
medicineSchema.index({ user_id: 1, category: 1 });
medicineSchema.index({ user_id: 1, expiry_date: 1 });
medicineSchema.index({ user_id: 1, quantity_available: 1 });
medicineSchema.index({ barcode: 1 });

// Virtual for profit margin
medicineSchema.virtual('profit_margin').get(function () {
    if (this.selling_price === 0) return 0;
    return ((this.selling_price - this.cost_price) / this.selling_price * 100).toFixed(2);
});

// Virtual for low stock check
medicineSchema.virtual('is_low_stock').get(function () {
    return this.quantity_available <= this.min_stock_level;
});

// Virtual for out of stock check
medicineSchema.virtual('is_out_of_stock').get(function () {
    return this.quantity_available === 0;
});

// Virtual for expiry status
medicineSchema.virtual('expiry_status').get(function () {
    if (!this.expiry_date) return null;

    const now = new Date();
    const expiryDate = new Date(this.expiry_date);
    const daysUntilExpiry = Math.ceil((expiryDate - now) / (1000 * 60 * 60 * 24));

    if (daysUntilExpiry < 0) {
        return { status: 'expired', days: Math.abs(daysUntilExpiry), severity: 'critical', message: 'EXPIRED - Do not sell' };
    } else if (daysUntilExpiry <= 30) {
        return { status: 'expiring_soon', days: daysUntilExpiry, severity: 'high', message: `Expires in ${daysUntilExpiry} days` };
    } else if (daysUntilExpiry <= 90) {
        return { status: 'expiring_this_quarter', days: daysUntilExpiry, severity: 'medium', message: `Expires in ${daysUntilExpiry} days` };
    } else {
        return { status: 'fresh', days: daysUntilExpiry, severity: 'low', message: 'Fresh stock' };
    }
});

// Virtual for checking if medicine is expired
medicineSchema.virtual('is_expired').get(function () {
    if (!this.expiry_date) return false;
    return new Date(this.expiry_date) < new Date();
});

// Virtual for final selling price (with discount)
medicineSchema.virtual('final_price').get(function () {
    if (this.active_discount > 0 && this.discounted_price) {
        return this.discounted_price;
    }
    return this.selling_price;
});

// Virtual for total inventory value
medicineSchema.virtual('total_value').get(function () {
    return this.quantity_available * this.cost_price;
});

// Virtual for potential profit
medicineSchema.virtual('potential_profit').get(function () {
    return this.quantity_available * (this.selling_price - this.cost_price);
});

// Pre-save middleware to calculate discounted price
medicineSchema.pre('save', function (next) {
    if (this.active_discount > 0) {
        this.discounted_price = this.selling_price * (1 - this.active_discount / 100);
    } else {
        this.discounted_price = null;
    }
    next();
});

// Static method to find medicines expiring soon
medicineSchema.statics.findExpiringSoon = function (userId, days = 30) {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + days);

    return this.find({
        user_id: userId,
        expiry_date: { $lte: futureDate, $gte: new Date() },
        is_active: true
    }).sort({ expiry_date: 1 });
};

// Static method to find expired medicines
medicineSchema.statics.findExpired = function (userId) {
    return this.find({
        user_id: userId,
        expiry_date: { $lt: new Date() },
        is_active: true
    }).sort({ expiry_date: 1 });
};

// Static method to find low stock medicines
medicineSchema.statics.findLowStock = function (userId) {
    return this.find({
        user_id: userId,
        $expr: { $lte: ['$quantity_available', '$min_stock_level'] },
        is_active: true
    }).sort({ quantity_available: 1 });
};

// Static method to find out of stock medicines
medicineSchema.statics.findOutOfStock = function (userId) {
    return this.find({
        user_id: userId,
        quantity_available: 0,
        is_active: true
    });
};

module.exports = mongoose.model('Medicine', medicineSchema);
