const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const inventoryController = require('../controllers/inventoryController');
const imageInventoryController = require('../controllers/imageInventoryController');
const billScanController = require('../controllers/billScanController');
const { authenticateToken } = require('../middleware/auth');
const { validateInventory } = require('../middleware/validation');

// Configure multer for image uploads - Use memory storage for Render compatibility
const storage = multer.memoryStorage(); // Store in memory instead of disk

const upload = multer({
    storage: storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|gif|webp|pdf|xlsx|xls|csv/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        
        // Mime types can be messy, so we check extension first, but also allow typical excel/pdf mimetypes
        const allowedMimeTypes = [
            'image/jpeg', 'image/png', 'image/gif', 'image/webp',
            'application/pdf',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // xlsx
            'application/vnd.ms-excel', // xls
            'text/csv' // csv
        ];
        
        const mimetype = allowedMimeTypes.includes(file.mimetype) || file.mimetype.includes('excel') || file.mimetype.includes('spreadsheet');
        
        if (mimetype || extname) {
            return cb(null, true);
        } else {
            cb(new Error('Only image, PDF, and Excel files are allowed (jpeg, png, pdf, xlsx, csv)'));
        }
    }
});

// All inventory routes require authentication
router.use(authenticateToken);

// Bill scanning routes (parse → confirm → execute pattern)
router.post('/parse-bill', upload.single('image'), billScanController.parseBillImage);
router.post('/execute-bill', billScanController.executeBillItems);

// Image upload route for inventory (direct add)
router.post('/upload-image', upload.single('image'), imageInventoryController.processInventoryImage);

// Standard inventory routes
router.get('/', inventoryController.getAllInventory);
router.get('/analytics', inventoryController.getInventoryAnalytics);
router.get('/low-stock', inventoryController.getLowStockItems);
router.get('/:id', inventoryController.getInventoryById);
router.post('/', validateInventory, inventoryController.createInventoryItem);
router.put('/:id', validateInventory, inventoryController.updateInventoryItem);
router.delete('/:id', inventoryController.deleteInventoryItem);

module.exports = router;
