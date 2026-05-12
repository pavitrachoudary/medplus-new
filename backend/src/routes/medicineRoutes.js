/**
 * Medicine Routes - API endpoints for medicine inventory management
 */

const express = require('express');
const router = express.Router();
const medicineController = require('../controllers/medicineController');
const { authenticateToken } = require('../middleware/auth');

// All medicine routes require authentication
router.use(authenticateToken);

// @route   GET /api/medicines
// @desc    Get all medicines
// @access  Private
router.get('/', medicineController.getAllMedicines);

// @route   POST /api/medicines
// @desc    Add new medicine
// @access  Private
router.post('/', medicineController.addMedicine);

// @route   GET /api/medicines/stats
// @desc    Get medicine statistics
// @access  Private
router.get('/stats', medicineController.getMedicineStats);

// @route   GET /api/medicines/search
// @desc    Search medicines
// @access  Private
router.get('/search', medicineController.searchMedicines);

// @route   GET /api/medicines/alerts/expiring
// @desc    Get medicines expiring soon
// @access  Private
router.get('/alerts/expiring', medicineController.getExpiringMedicines);

// @route   GET /api/medicines/alerts/expired
// @desc    Get expired medicines
// @access  Private
router.get('/alerts/expired', medicineController.getExpiredMedicines);

// @route   GET /api/medicines/alerts/low-stock
// @desc    Get low stock medicines
// @access  Private
router.get('/alerts/low-stock', medicineController.getLowStockMedicines);

// @route   GET /api/medicines/alerts/out-of-stock
// @desc    Get out of stock medicines
// @access  Private
router.get('/alerts/out-of-stock', medicineController.getOutOfStockMedicines);

// @route   GET /api/medicines/:id
// @desc    Get medicine by ID
// @access  Private
router.get('/:id', medicineController.getMedicineById);

// @route   PUT /api/medicines/:id
// @desc    Update medicine
// @access  Private
router.put('/:id', medicineController.updateMedicine);

// @route   DELETE /api/medicines/:id
// @desc    Delete medicine
// @access  Private
router.delete('/:id', medicineController.deleteMedicine);

module.exports = router;
