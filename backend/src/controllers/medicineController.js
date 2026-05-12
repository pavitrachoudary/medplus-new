/**
 * Medicine Controller - Pharmacy inventory management
 * Handles all medicine-related operations
 */

const Medicine = require('../models/Medicine');
const User = require('../models/User');

/**
 * @route   GET /api/medicines
 * @desc    Get all medicines for a pharmacy
 * @access  Private
 */
exports.getAllMedicines = async (req, res) => {
    try {
        const userId = req.user._id;
        const { category, search, filter } = req.query;

        let query = { user_id: userId, is_active: true };

        // Category filter
        if (category && category !== 'All') {
            query.category = category;
        }

        // Search filter
        if (search) {
            query.$or = [
                { medicine_name: { $regex: search, $options: 'i' } },
                { generic_name: { $regex: search, $options: 'i' } },
                { manufacturer: { $regex: search, $options: 'i' } }
            ];
        }

        // Special filters
        if (filter === 'low-stock') {
            query.$expr = { $lte: ['$quantity_available', '$min_stock_level'] };
        } else if (filter === 'out-of-stock') {
            query.quantity_available = 0;
        } else if (filter === 'expiring') {
            const futureDate = new Date();
            futureDate.setDate(futureDate.getDate() + 30);
            query.expiry_date = { $lte: futureDate, $gte: new Date() };
        } else if (filter === 'expired') {
            query.expiry_date = { $lt: new Date() };
        } else if (filter === 'prescription') {
            query.prescription_required = true;
        }

        const medicines = await Medicine.find(query)
            .sort({ medicine_name: 1 })
            .lean();

        // Add computed fields
        const medicinesWithStatus = medicines.map(med => ({
            ...med,
            is_low_stock: med.quantity_available <= med.min_stock_level,
            is_out_of_stock: med.quantity_available === 0,
            is_expired: new Date(med.expiry_date) < new Date(),
            days_until_expiry: Math.ceil((new Date(med.expiry_date) - new Date()) / (1000 * 60 * 60 * 24))
        }));

        res.json({
            success: true,
            count: medicinesWithStatus.length,
            data: medicinesWithStatus
        });

    } catch (error) {
        console.error('Get medicines error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch medicines',
            error: error.message
        });
    }
};

/**
 * @route   POST /api/medicines
 * @desc    Add new medicine
 * @access  Private
 */
exports.addMedicine = async (req, res) => {
    try {
        const userId = req.user._id;
        const medicineData = { ...req.body, user_id: userId };

        // Check if medicine already exists
        const existingMedicine = await Medicine.findOne({
            user_id: userId,
            medicine_name: medicineData.medicine_name,
            batch_number: medicineData.batch_number
        });

        if (existingMedicine) {
            return res.status(400).json({
                success: false,
                message: 'Medicine with this name and batch number already exists'
            });
        }

        // Validate expiry date
        if (new Date(medicineData.expiry_date) <= new Date(medicineData.manufacturing_date)) {
            return res.status(400).json({
                success: false,
                message: 'Expiry date must be after manufacturing date'
            });
        }

        // Create medicine
        const medicine = new Medicine(medicineData);
        await medicine.save();

        res.status(201).json({
            success: true,
            message: 'Medicine added successfully',
            data: medicine
        });

    } catch (error) {
        console.error('Add medicine error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to add medicine',
            error: error.message
        });
    }
};

/**
 * @route   GET /api/medicines/:id
 * @desc    Get medicine details
 * @access  Private
 */
exports.getMedicineById = async (req, res) => {
    try {
        const userId = req.user._id;
        const medicineId = req.params.id;

        const medicine = await Medicine.findOne({
            _id: medicineId,
            user_id: userId
        });

        if (!medicine) {
            return res.status(404).json({
                success: false,
                message: 'Medicine not found'
            });
        }

        res.json({
            success: true,
            data: medicine
        });

    } catch (error) {
        console.error('Get medicine error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch medicine',
            error: error.message
        });
    }
};

/**
 * @route   PUT /api/medicines/:id
 * @desc    Update medicine
 * @access  Private
 */
exports.updateMedicine = async (req, res) => {
    try {
        const userId = req.user._id;
        const medicineId = req.params.id;

        const medicine = await Medicine.findOne({
            _id: medicineId,
            user_id: userId
        });

        if (!medicine) {
            return res.status(404).json({
                success: false,
                message: 'Medicine not found'
            });
        }

        // Update fields
        Object.keys(req.body).forEach(key => {
            if (req.body[key] !== undefined) {
                medicine[key] = req.body[key];
            }
        });

        await medicine.save();

        res.json({
            success: true,
            message: 'Medicine updated successfully',
            data: medicine
        });

    } catch (error) {
        console.error('Update medicine error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to update medicine',
            error: error.message
        });
    }
};

/**
 * @route   DELETE /api/medicines/:id
 * @desc    Delete medicine (soft delete)
 * @access  Private
 */
exports.deleteMedicine = async (req, res) => {
    try {
        const userId = req.user._id;
        const medicineId = req.params.id;

        const medicine = await Medicine.findOne({
            _id: medicineId,
            user_id: userId
        });

        if (!medicine) {
            return res.status(404).json({
                success: false,
                message: 'Medicine not found'
            });
        }

        // Soft delete
        medicine.is_active = false;
        await medicine.save();

        res.json({
            success: true,
            message: 'Medicine deleted successfully'
        });

    } catch (error) {
        console.error('Delete medicine error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to delete medicine',
            error: error.message
        });
    }
};

/**
 * @route   GET /api/medicines/alerts/expiring
 * @desc    Get medicines expiring soon
 * @access  Private
 */
exports.getExpiringMedicines = async (req, res) => {
    try {
        const userId = req.user._id;
        const days = parseInt(req.query.days) || 30;

        const medicines = await Medicine.findExpiringSoon(userId, days);

        res.json({
            success: true,
            count: medicines.length,
            data: medicines
        });

    } catch (error) {
        console.error('Get expiring medicines error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch expiring medicines',
            error: error.message
        });
    }
};

/**
 * @route   GET /api/medicines/alerts/expired
 * @desc    Get expired medicines
 * @access  Private
 */
exports.getExpiredMedicines = async (req, res) => {
    try {
        const userId = req.user._id;

        const medicines = await Medicine.findExpired(userId);

        res.json({
            success: true,
            count: medicines.length,
            data: medicines
        });

    } catch (error) {
        console.error('Get expired medicines error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch expired medicines',
            error: error.message
        });
    }
};

/**
 * @route   GET /api/medicines/alerts/low-stock
 * @desc    Get low stock medicines
 * @access  Private
 */
exports.getLowStockMedicines = async (req, res) => {
    try {
        const userId = req.user._id;

        const medicines = await Medicine.findLowStock(userId);

        res.json({
            success: true,
            count: medicines.length,
            data: medicines
        });

    } catch (error) {
        console.error('Get low stock medicines error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch low stock medicines',
            error: error.message
        });
    }
};

/**
 * @route   GET /api/medicines/alerts/out-of-stock
 * @desc    Get out of stock medicines
 * @access  Private
 */
exports.getOutOfStockMedicines = async (req, res) => {
    try {
        const userId = req.user._id;

        const medicines = await Medicine.findOutOfStock(userId);

        res.json({
            success: true,
            count: medicines.length,
            data: medicines
        });

    } catch (error) {
        console.error('Get out of stock medicines error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch out of stock medicines',
            error: error.message
        });
    }
};

/**
 * @route   GET /api/medicines/search
 * @desc    Search medicines
 * @access  Private
 */
exports.searchMedicines = async (req, res) => {
    try {
        const userId = req.user._id;
        const { q } = req.query;

        if (!q) {
            return res.status(400).json({
                success: false,
                message: 'Search query is required'
            });
        }

        const medicines = await Medicine.find({
            user_id: userId,
            is_active: true,
            $or: [
                { medicine_name: { $regex: q, $options: 'i' } },
                { generic_name: { $regex: q, $options: 'i' } },
                { manufacturer: { $regex: q, $options: 'i' } },
                { category: { $regex: q, $options: 'i' } }
            ]
        }).limit(20);

        res.json({
            success: true,
            count: medicines.length,
            data: medicines
        });

    } catch (error) {
        console.error('Search medicines error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to search medicines',
            error: error.message
        });
    }
};

/**
 * @route   GET /api/medicines/stats
 * @desc    Get medicine statistics
 * @access  Private
 */
exports.getMedicineStats = async (req, res) => {
    try {
        const userId = req.user._id;

        const [
            totalMedicines,
            lowStockCount,
            outOfStockCount,
            expiringCount,
            expiredCount,
            prescriptionCount
        ] = await Promise.all([
            Medicine.countDocuments({ user_id: userId, is_active: true }),
            Medicine.countDocuments({
                user_id: userId,
                is_active: true,
                $expr: { $lte: ['$quantity_available', '$min_stock_level'] }
            }),
            Medicine.countDocuments({
                user_id: userId,
                is_active: true,
                quantity_available: 0
            }),
            Medicine.countDocuments({
                user_id: userId,
                is_active: true,
                expiry_date: {
                    $lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                    $gte: new Date()
                }
            }),
            Medicine.countDocuments({
                user_id: userId,
                is_active: true,
                expiry_date: { $lt: new Date() }
            }),
            Medicine.countDocuments({
                user_id: userId,
                is_active: true,
                prescription_required: true
            })
        ]);

        // Calculate total inventory value
        const medicines = await Medicine.find({ user_id: userId, is_active: true });
        const totalValue = medicines.reduce((sum, med) => sum + (med.quantity_available * med.cost_price), 0);
        const potentialProfit = medicines.reduce((sum, med) => sum + (med.quantity_available * (med.selling_price - med.cost_price)), 0);

        res.json({
            success: true,
            data: {
                total_medicines: totalMedicines,
                low_stock: lowStockCount,
                out_of_stock: outOfStockCount,
                expiring_soon: expiringCount,
                expired: expiredCount,
                prescription_required: prescriptionCount,
                total_inventory_value: totalValue.toFixed(2),
                potential_profit: potentialProfit.toFixed(2)
            }
        });

    } catch (error) {
        console.error('Get medicine stats error:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch medicine statistics',
            error: error.message
        });
    }
};

module.exports = exports;
