/**
 * Prescription Routes - API endpoints for medical billing
 */

const express = require('express');
const router = express.Router();
const prescriptionController = require('../controllers/prescriptionController');
const { authenticateToken } = require('../middleware/auth');

// All prescription routes require authentication
router.use(authenticateToken);

// @route   GET /api/prescriptions
// @desc    Get all prescriptions
// @access  Private
router.get('/', prescriptionController.getAllPrescriptions);

// @route   POST /api/prescriptions
// @desc    Create new prescription
// @access  Private
router.post('/', prescriptionController.createPrescription);

// @route   GET /api/prescriptions/today
// @desc    Get today's prescriptions
// @access  Private
router.get('/today', prescriptionController.getTodaysPrescriptions);

// @route   GET /api/prescriptions/stats
// @desc    Get prescription statistics
// @access  Private
router.get('/stats', prescriptionController.getPrescriptionStats);

// @route   POST /api/prescriptions/generate-bill-number
// @desc    Generate unique bill number
// @access  Private
router.post('/generate-bill-number', prescriptionController.generateBillNumber);

// @route   GET /api/prescriptions/:id
// @desc    Get prescription by ID
// @access  Private
router.get('/:id', prescriptionController.getPrescriptionById);

// @route   PUT /api/prescriptions/:id/cancel
// @desc    Cancel prescription
// @access  Private
router.put('/:id/cancel', prescriptionController.cancelPrescription);

module.exports = router;
