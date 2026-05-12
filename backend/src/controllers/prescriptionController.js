/**
 * Prescription Controller - Medical billing management
 * Handles all prescription/billing operations
 */

const Prescription = require('../models/Prescription');
const Medicine = require('../models/Medicine');

/**
 * @route   GET /api/prescriptions
 * @desc    Get all prescriptions
 * @access  Private
 */
exports.getAllPrescriptions = async (req, res) => {
    try {
        const userId = req.user._id;
        const { startDate, endDate, status, payment_status } = req.query;

        let query = { user_id: userId };

        // Date range filter
        if (startDate && endDate) {
            query.date = {
                $gte: new Date(startDate),
                $lte: new Date(endDate)
            };
        }

        // Status filter
        if (status) {
            query.status = status;
        }

        // Payment status filter
        if (payment_status) {
            query.payment_status = payment_status;
        }

        const prescriptions = await Prescription.find(query)
            .sort({ date: -1 })
            .limit(100);

        res.json({
            success: true,
            count: prescriptions.length,
            data: prescriptions
        });

    } catch (error) {
        console.error('Get prescriptions error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch prescriptions',
            error: error.message
        });
    }
};

/**
 * @route   POST /api/prescriptions
 * @desc    Create new prescription/bill
 * @access  Private
 */
exports.createPrescription = async (req, res) => {
    try {
        const userId = req.user._id;

        // Generate bill number
        const billNumber = await Prescription.generateBillNumber(userId);

        const prescriptionData = {
            ...req.body,
            user_id: userId,
            bill_number: billNumber
        };

        // Validate medicines and update stock
        for (const item of prescriptionData.items) {
            const medicine = await Medicine.findById(item.medicine_id);

            if (!medicine) {
                return res.status(404).json({
                    success: false,
                    message: `Medicine not found: ${item.medicine_name}`
                });
            }

            // Check if expired
            if (medicine.is_expired) {
                return res.status(400).json({
                    success: false,
                    message: `Cannot sell expired medicine: ${medicine.medicine_name}`
                });
            }

            // Check stock availability
            if (medicine.quantity_available < item.quantity) {
                return res.status(400).json({
                    success: false,
                    message: `Insufficient stock for ${medicine.medicine_name}. Available: ${medicine.quantity_available}`
                });
            }

            // Update stock
            medicine.quantity_available -= item.quantity;
            await medicine.save();
        }

        // Create prescription
        const prescription = new Prescription(prescriptionData);
        await prescription.save();

        res.status(201).json({
            success: true,
            message: 'Prescription created successfully',
            data: prescription
        });

    } catch (error) {
        console.error('Create prescription error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to create prescription',
            error: error.message
        });
    }
};

/**
 * @route   GET /api/prescriptions/:id
 * @desc    Get prescription details
 * @access  Private
 */
exports.getPrescriptionById = async (req, res) => {
    try {
        const userId = req.user._id;
        const prescriptionId = req.params.id;

        const prescription = await Prescription.findOne({
            _id: prescriptionId,
            user_id: userId
        });

        if (!prescription) {
            return res.status(404).json({
                success: false,
                message: 'Prescription not found'
            });
        }

        res.json({
            success: true,
            data: prescription
        });

    } catch (error) {
        console.error('Get prescription error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch prescription',
            error: error.message
        });
    }
};

/**
 * @route   GET /api/prescriptions/today
 * @desc    Get today's prescriptions
 * @access  Private
 */
exports.getTodaysPrescriptions = async (req, res) => {
    try {
        const userId = req.user._id;

        const prescriptions = await Prescription.getTodaysSales(userId);

        // Calculate today's summary
        const summary = {
            total_prescriptions: prescriptions.length,
            total_revenue: prescriptions.reduce((sum, p) => sum + p.total_amount, 0),
            total_profit: prescriptions.reduce((sum, p) => sum + p.gross_profit, 0),
            cash_sales: prescriptions.filter(p => p.payment_method === 'Cash').length,
            card_sales: prescriptions.filter(p => p.payment_method === 'Card').length,
            upi_sales: prescriptions.filter(p => p.payment_method === 'UPI').length
        };

        res.json({
            success: true,
            summary,
            data: prescriptions
        });

    } catch (error) {
        console.error('Get today prescriptions error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch today\'s prescriptions',
            error: error.message
        });
    }
};

/**
 * @route   GET /api/prescriptions/stats
 * @desc    Get prescription statistics
 * @access  Private
 */
exports.getPrescriptionStats = async (req, res) => {
    try {
        const userId = req.user._id;
        const { period = 'month' } = req.query;

        // Calculate date range
        const now = new Date();
        let startDate;

        if (period === 'today') {
            startDate = new Date(now.setHours(0, 0, 0, 0));
        } else if (period === 'week') {
            startDate = new Date(now.setDate(now.getDate() - 7));
        } else if (period === 'month') {
            startDate = new Date(now.setMonth(now.getMonth() - 1));
        } else if (period === 'year') {
            startDate = new Date(now.setFullYear(now.getFullYear() - 1));
        }

        const prescriptions = await Prescription.find({
            user_id: userId,
            date: { $gte: startDate },
            status: 'Completed'
        });

        const stats = {
            total_prescriptions: prescriptions.length,
            total_revenue: prescriptions.reduce((sum, p) => sum + p.total_amount, 0),
            total_profit: prescriptions.reduce((sum, p) => sum + p.gross_profit, 0),
            average_bill_value: prescriptions.length > 0
                ? prescriptions.reduce((sum, p) => sum + p.total_amount, 0) / prescriptions.length
                : 0,
            payment_methods: {
                cash: prescriptions.filter(p => p.payment_method === 'Cash').length,
                card: prescriptions.filter(p => p.payment_method === 'Card').length,
                upi: prescriptions.filter(p => p.payment_method === 'UPI').length,
                bank_transfer: prescriptions.filter(p => p.payment_method === 'Bank Transfer').length,
                credit: prescriptions.filter(p => p.payment_method === 'Credit').length
            }
        };

        res.json({
            success: true,
            period,
            data: stats
        });

    } catch (error) {
        console.error('Get prescription stats error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch prescription statistics',
            error: error.message
        });
    }
};

/**
 * @route   POST /api/prescriptions/generate-bill-number
 * @desc    Generate unique bill number
 * @access  Private
 */
exports.generateBillNumber = async (req, res) => {
    try {
        const userId = req.user._id;
        const billNumber = await Prescription.generateBillNumber(userId);

        res.json({
            success: true,
            data: { bill_number: billNumber }
        });

    } catch (error) {
        console.error('Generate bill number error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to generate bill number',
            error: error.message
        });
    }
};

/**
 * @route   PUT /api/prescriptions/:id/cancel
 * @desc    Cancel prescription
 * @access  Private
 */
exports.cancelPrescription = async (req, res) => {
    try {
        const userId = req.user._id;
        const prescriptionId = req.params.id;

        const prescription = await Prescription.findOne({
            _id: prescriptionId,
            user_id: userId
        });

        if (!prescription) {
            return res.status(404).json({
                success: false,
                message: 'Prescription not found'
            });
        }

        if (prescription.status === 'Cancelled') {
            return res.status(400).json({
                success: false,
                message: 'Prescription already cancelled'
            });
        }

        // Restore stock
        for (const item of prescription.items) {
            if (item.medicine_id) {
                const medicine = await Medicine.findById(item.medicine_id);
                if (medicine) {
                    medicine.quantity_available += item.quantity;
                    await medicine.save();
                }
            }
        }

        // Update prescription status
        prescription.status = 'Cancelled';
        await prescription.save();

        res.json({
            success: true,
            message: 'Prescription cancelled successfully',
            data: prescription
        });

    } catch (error) {
        console.error('Cancel prescription error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to cancel prescription',
            error: error.message
        });
    }
};

module.exports = exports;
