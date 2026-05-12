const mongoose = require('mongoose');

/**
 * Prescription Model - Medical billing and prescription tracking
 * Replaces Sale model for pharmacy-specific transactions
 */
const prescriptionSchema = new mongoose.Schema({
    user_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: [true, 'Pharmacy ID is required']
    },

    // Bill Information
    bill_number: {
        type: String,
        required: [true, 'Bill number is required'],
        unique: true,
        trim: true
    },
    date: {
        type: Date,
        default: Date.now
    },

    // Customer Information
    customer_name: {
        type: String,
        required: [true, 'Customer name is required'],
        trim: true,
        maxlength: [100, 'Customer name cannot exceed 100 characters']
    },
    customer_phone: {
        type: String,
        trim: true,
        maxlength: [15, 'Phone number cannot exceed 15 characters']
    },
    customer_age: {
        type: Number,
        min: [0, 'Age cannot be negative'],
        max: [150, 'Age cannot exceed 150']
    },
    customer_gender: {
        type: String,
        enum: ['Male', 'Female', 'Other', 'Not Specified'],
        default: 'Not Specified'
    },

    // Doctor Information (Optional)
    doctor_name: {
        type: String,
        trim: true,
        maxlength: [100, 'Doctor name cannot exceed 100 characters']
    },
    doctor_registration: {
        type: String,
        trim: true,
        maxlength: [50, 'Registration number cannot exceed 50 characters']
    },

    // Prescription Details
    prescription_required: {
        type: Boolean,
        default: false
    },
    prescription_image: {
        type: String, // URL or path to uploaded prescription
        trim: true
    },

    // Medicine Items
    items: [{
        medicine_id: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Medicine'
        },
        medicine_name: {
            type: String,
            required: [true, 'Medicine name is required'],
            trim: true
        },
        generic_name: {
            type: String,
            trim: true
        },
        batch_number: {
            type: String,
            trim: true
        },
        quantity: {
            type: Number,
            required: [true, 'Quantity is required'],
            min: [0.001, 'Quantity must be greater than 0']
        },
        unit: {
            type: String,
            default: 'Tablet'
        },
        price_per_unit: {
            type: Number,
            required: [true, 'Price per unit is required'],
            min: [0, 'Price cannot be negative']
        },
        cost_per_unit: {
            type: Number,
            required: [true, 'Cost per unit is required'],
            min: [0, 'Cost cannot be negative']
        },
        discount_percent: {
            type: Number,
            min: 0,
            max: 100,
            default: 0
        },
        discount_amount: {
            type: Number,
            min: 0,
            default: 0
        },
        taxable_amount: {
            type: Number,
            min: 0,
            default: 0
        },
        cgst_percent: {
            type: Number,
            min: 0,
            default: 0
        },
        cgst_amount: {
            type: Number,
            min: 0,
            default: 0
        },
        sgst_percent: {
            type: Number,
            min: 0,
            default: 0
        },
        sgst_amount: {
            type: Number,
            min: 0,
            default: 0
        },
        total_amount: {
            type: Number,
            min: 0,
            default: 0
        }
    }],

    // Financial Summary
    subtotal: {
        type: Number,
        min: [0, 'Subtotal cannot be negative'],
        default: 0
    },
    total_discount: {
        type: Number,
        min: [0, 'Discount cannot be negative'],
        default: 0
    },
    total_cgst: {
        type: Number,
        min: [0, 'CGST cannot be negative'],
        default: 0
    },
    total_sgst: {
        type: Number,
        min: [0, 'SGST cannot be negative'],
        default: 0
    },
    total_tax: {
        type: Number,
        min: [0, 'Tax cannot be negative'],
        default: 0
    },
    total_amount: {
        type: Number,
        min: [0, 'Total amount cannot be negative'],
        default: 0
    },
    total_cogs: {
        type: Number,
        min: [0, 'COGS cannot be negative'],
        default: 0
    },
    gross_profit: {
        type: Number,
        default: 0
    },

    // Payment Information
    payment_method: {
        type: String,
        required: [true, 'Payment method is required'],
        enum: ['Cash', 'Card', 'UPI', 'Bank Transfer', 'Credit', 'Insurance'],
        default: 'Cash'
    },
    payment_status: {
        type: String,
        enum: ['Paid', 'Pending', 'Partial', 'Credit'],
        default: 'Paid'
    },
    amount_paid: {
        type: Number,
        min: 0,
        default: 0
    },
    amount_due: {
        type: Number,
        min: 0,
        default: 0
    },

    // Additional Information
    notes: {
        type: String,
        trim: true,
        maxlength: [500, 'Notes cannot exceed 500 characters']
    },

    // Status
    status: {
        type: String,
        enum: ['Completed', 'Cancelled', 'Returned'],
        default: 'Completed'
    },

    // Return Information
    return_date: {
        type: Date
    },
    return_reason: {
        type: String,
        trim: true
    },
    return_amount: {
        type: Number,
        min: 0,
        default: 0
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Indexes
prescriptionSchema.index({ user_id: 1, date: -1 });
prescriptionSchema.index({ user_id: 1, bill_number: 1 });
prescriptionSchema.index({ user_id: 1, customer_phone: 1 });
prescriptionSchema.index({ user_id: 1, payment_status: 1 });
prescriptionSchema.index({ user_id: 1, createdAt: -1 });

// Virtual for profit margin
prescriptionSchema.virtual('profit_margin').get(function () {
    if (this.total_amount === 0) return 0;
    return ((this.gross_profit / this.total_amount) * 100).toFixed(2);
});

// Virtual for items count
prescriptionSchema.virtual('items_count').get(function () {
    return this.items.length;
});

// Pre-save middleware to calculate totals
prescriptionSchema.pre('save', function (next) {
    if (this.items && this.items.length > 0) {
        let subtotal = 0;
        let totalDiscount = 0;
        let totalCGST = 0;
        let totalSGST = 0;
        let totalCOGS = 0;

        // Calculate each item's totals
        this.items.forEach(item => {
            const itemSubtotal = item.quantity * item.price_per_unit;
            const discountAmount = (itemSubtotal * item.discount_percent) / 100;
            const taxableAmount = itemSubtotal - discountAmount;

            const cgstAmount = (taxableAmount * item.cgst_percent) / 100;
            const sgstAmount = (taxableAmount * item.sgst_percent) / 100;
            const itemTotal = taxableAmount + cgstAmount + sgstAmount;

            // Update item fields
            item.discount_amount = discountAmount;
            item.taxable_amount = taxableAmount;
            item.cgst_amount = cgstAmount;
            item.sgst_amount = sgstAmount;
            item.total_amount = itemTotal;

            // Add to totals
            subtotal += itemSubtotal;
            totalDiscount += discountAmount;
            totalCGST += cgstAmount;
            totalSGST += sgstAmount;
            totalCOGS += (item.quantity * item.cost_per_unit);
        });

        // Update prescription totals
        this.subtotal = subtotal;
        this.total_discount = totalDiscount;
        this.total_cgst = totalCGST;
        this.total_sgst = totalSGST;
        this.total_tax = totalCGST + totalSGST;
        this.total_amount = subtotal - totalDiscount + this.total_tax;
        this.total_cogs = totalCOGS;
        this.gross_profit = this.total_amount - totalCOGS;

        // Calculate amount due
        this.amount_due = this.total_amount - this.amount_paid;
    }
    next();
});

// Static method to generate bill number
prescriptionSchema.statics.generateBillNumber = async function (userId) {
    const today = new Date();
    const year = today.getFullYear().toString().slice(-2);
    const month = (today.getMonth() + 1).toString().padStart(2, '0');
    const day = today.getDate().toString().padStart(2, '0');

    // Find last bill number for today
    const lastBill = await this.findOne({
        user_id: userId,
        bill_number: new RegExp(`^RX${year}${month}${day}`)
    }).sort({ bill_number: -1 });

    let sequence = 1;
    if (lastBill) {
        const lastSequence = parseInt(lastBill.bill_number.slice(-4));
        sequence = lastSequence + 1;
    }

    return `RX${year}${month}${day}${sequence.toString().padStart(4, '0')}`;
};

// Static method to get today's sales
prescriptionSchema.statics.getTodaysSales = function (userId) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return this.find({
        user_id: userId,
        date: { $gte: today },
        status: 'Completed'
    }).sort({ date: -1 });
};

// Static method to get sales by date range
prescriptionSchema.statics.getSalesByDateRange = function (userId, startDate, endDate) {
    return this.find({
        user_id: userId,
        date: { $gte: startDate, $lte: endDate },
        status: 'Completed'
    }).sort({ date: -1 });
};

module.exports = mongoose.model('Prescription', prescriptionSchema);
