/**
 * Migration Script: Kirana Store → Medical Store
 * 
 * This script migrates existing data from the Kirana store schema
 * to the new Medical Store schema.
 * 
 * IMPORTANT: Backup your database before running this script!
 * 
 * Usage: node backend/scripts/migrate-to-medical-store.js
 */

require('dotenv').config();
const mongoose = require('mongoose');
const readline = require('readline');

// Import old models
const Inventory = require('../src/models/Inventory');
const Sale = require('../src/models/Sale');
const User = require('../src/models/User');

// Import new models
const Medicine = require('../src/models/Medicine');
const Prescription = require('../src/models/Prescription');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

// Medicine categories mapping
const categoryMapping = {
    'Food & Beverages': 'Vitamins & Supplements',
    'Beverages': 'Vitamins & Supplements',
    'Snacks': 'Vitamins & Supplements',
    'Dairy': 'Vitamins & Supplements',
    'Grains & Pulses': 'Vitamins & Supplements',
    'Grains & Oils': 'Vitamins & Supplements',
    'Veg & Fruits': 'Vitamins & Supplements',
    'Spices & Masalas': 'Vitamins & Supplements',
    'Spices': 'Vitamins & Supplements',
    'Personal Care': 'Dermatology',
    'Beauty & Health': 'Dermatology',
    'Household Supplies': 'Antiseptics',
    'Household': 'Antiseptics',
    'Cleaning': 'Antiseptics',
    'Other': 'Other'
};

// Default medicine data for migration
const defaultMedicineData = {
    generic_name: 'Generic Name (Update Required)',
    manufacturer: 'Manufacturer (Update Required)',
    batch_number: 'BATCH001',
    manufacturing_date: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000), // 6 months ago
    expiry_date: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 year from now
    dosage_information: 'Consult a doctor for proper dosage',
    usage_instructions: 'Use as directed by physician',
    side_effects: 'Consult product information leaflet',
    prescription_required: false,
    storage_instructions: 'Store in a cool, dry place away from direct sunlight',
    description: 'Migrated from inventory. Please update with accurate information.',
    unit: 'Tablet'
};

async function connectDB() {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        console.log('✅ Connected to MongoDB');
    } catch (error) {
        console.error('❌ MongoDB connection error:', error);
        process.exit(1);
    }
}

async function migrateInventoryToMedicines() {
    console.log('\n📦 Migrating Inventory → Medicines...');

    try {
        const inventoryItems = await Inventory.find({});
        console.log(`Found ${inventoryItems.length} inventory items to migrate`);

        let migrated = 0;
        let skipped = 0;

        for (const item of inventoryItems) {
            try {
                // Check if medicine already exists
                const existingMedicine = await Medicine.findOne({
                    user_id: item.user_id,
                    medicine_name: item.item_name
                });

                if (existingMedicine) {
                    console.log(`⏭️  Skipping ${item.item_name} (already exists)`);
                    skipped++;
                    continue;
                }

                // Map category
                const category = categoryMapping[item.category] || 'Other';

                // Create medicine document
                const medicine = new Medicine({
                    user_id: item.user_id,
                    medicine_name: item.item_name,
                    generic_name: defaultMedicineData.generic_name,
                    category: category,
                    manufacturer: defaultMedicineData.manufacturer,
                    batch_number: item.barcode || defaultMedicineData.batch_number,
                    manufacturing_date: defaultMedicineData.manufacturing_date,
                    expiry_date: item.expiry_date || defaultMedicineData.expiry_date,
                    cost_price: item.cost_price,
                    selling_price: item.selling_price,
                    mrp: item.selling_price * 1.1, // Assume MRP is 10% higher
                    quantity_available: item.stock_qty,
                    min_stock_level: item.min_stock_level || 10,
                    unit: defaultMedicineData.unit,
                    dosage_information: defaultMedicineData.dosage_information,
                    usage_instructions: defaultMedicineData.usage_instructions,
                    side_effects: defaultMedicineData.side_effects,
                    prescription_required: defaultMedicineData.prescription_required,
                    storage_instructions: defaultMedicineData.storage_instructions,
                    description: item.description || defaultMedicineData.description,
                    barcode: item.barcode,
                    active_discount: item.active_discount || 0,
                    discounted_price: item.discounted_price,
                    sales_velocity: item.sales_velocity || 0,
                    last_velocity_update: item.last_velocity_update
                });

                await medicine.save();
                console.log(`✅ Migrated: ${item.item_name}`);
                migrated++;

            } catch (error) {
                console.error(`❌ Error migrating ${item.item_name}:`, error.message);
            }
        }

        console.log(`\n✅ Migration complete: ${migrated} migrated, ${skipped} skipped`);
        return { migrated, skipped };

    } catch (error) {
        console.error('❌ Migration error:', error);
        throw error;
    }
}

async function migrateSalesToPrescriptions() {
    console.log('\n💊 Migrating Sales → Prescriptions...');

    try {
        const sales = await Sale.find({});
        console.log(`Found ${sales.length} sales to migrate`);

        let migrated = 0;
        let skipped = 0;

        for (const sale of sales) {
            try {
                // Check if prescription already exists
                const existingPrescription = await Prescription.findOne({
                    user_id: sale.user_id,
                    date: sale.date,
                    total_amount: sale.total_amount
                });

                if (existingPrescription) {
                    console.log(`⏭️  Skipping sale from ${sale.date} (already exists)`);
                    skipped++;
                    continue;
                }

                // Generate bill number
                const billNumber = await Prescription.generateBillNumber(sale.user_id);

                // Map items
                const items = sale.items.map(item => ({
                    medicine_name: item.item_name,
                    generic_name: 'Generic Name',
                    batch_number: 'MIGRATED',
                    quantity: item.quantity,
                    unit: 'Tablet',
                    price_per_unit: item.price_per_unit,
                    cost_per_unit: item.cost_per_unit,
                    discount_percent: 0,
                    cgst_percent: 6,
                    sgst_percent: 6
                }));

                // Create prescription document
                const prescription = new Prescription({
                    user_id: sale.user_id,
                    bill_number: billNumber,
                    date: sale.date,
                    customer_name: sale.customer_name || 'Walk-in Customer',
                    customer_phone: sale.customer_phone || '',
                    items: items,
                    payment_method: sale.payment_method,
                    payment_status: 'Paid',
                    amount_paid: sale.total_amount,
                    status: 'Completed'
                });

                await prescription.save();
                console.log(`✅ Migrated: ${billNumber} - ₹${sale.total_amount}`);
                migrated++;

            } catch (error) {
                console.error(`❌ Error migrating sale:`, error.message);
            }
        }

        console.log(`\n✅ Migration complete: ${migrated} migrated, ${skipped} skipped`);
        return { migrated, skipped };

    } catch (error) {
        console.error('❌ Migration error:', error);
        throw error;
    }
}

async function updateUserRoles() {
    console.log('\n👤 Updating User Roles...');

    try {
        const users = await User.find({});
        console.log(`Found ${users.length} users to update`);

        let updated = 0;

        for (const user of users) {
            try {
                // Map roles
                const roleMapping = {
                    'retailer': 'pharmacist',
                    'wholesaler': 'distributor',
                    'customer': 'customer'
                };

                const newRole = roleMapping[user.role] || user.role;

                // Update user
                user.role = newRole;

                // Add pharmacy name if shop_name exists
                if (user.shop_name && !user.pharmacy_name) {
                    user.pharmacy_name = user.shop_name;
                }

                // Update business type
                if (user.business_type === 'Retail' || user.business_type === 'Both') {
                    user.business_type = 'Pharmacy';
                } else if (user.business_type === 'Wholesale') {
                    user.business_type = 'Distributor';
                }

                await user.save();
                console.log(`✅ Updated: ${user.name} (${user.role})`);
                updated++;

            } catch (error) {
                console.error(`❌ Error updating user ${user.name}:`, error.message);
            }
        }

        console.log(`\n✅ Update complete: ${updated} users updated`);
        return { updated };

    } catch (error) {
        console.error('❌ Update error:', error);
        throw error;
    }
}

async function generateMigrationReport() {
    console.log('\n📊 Generating Migration Report...');

    try {
        const medicineCount = await Medicine.countDocuments();
        const prescriptionCount = await Prescription.countDocuments();
        const pharmacistCount = await User.countDocuments({ role: 'pharmacist' });
        const distributorCount = await User.countDocuments({ role: 'distributor' });
        const customerCount = await User.countDocuments({ role: 'customer' });

        const expiringSoon = await Medicine.countDocuments({
            expiry_date: {
                $lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                $gte: new Date()
            }
        });

        const lowStock = await Medicine.countDocuments({
            $expr: { $lte: ['$quantity_available', '$min_stock_level'] }
        });

        console.log('\n' + '='.repeat(50));
        console.log('📋 MIGRATION REPORT');
        console.log('='.repeat(50));
        console.log(`\n📦 Medicines: ${medicineCount}`);
        console.log(`💊 Prescriptions: ${prescriptionCount}`);
        console.log(`\n👥 Users:`);
        console.log(`   - Pharmacists: ${pharmacistCount}`);
        console.log(`   - Distributors: ${distributorCount}`);
        console.log(`   - Customers: ${customerCount}`);
        console.log(`\n⚠️  Alerts:`);
        console.log(`   - Expiring Soon: ${expiringSoon}`);
        console.log(`   - Low Stock: ${lowStock}`);
        console.log('\n' + '='.repeat(50));

        console.log('\n⚠️  IMPORTANT NEXT STEPS:');
        console.log('1. Review migrated medicines and update:');
        console.log('   - Generic names');
        console.log('   - Manufacturer details');
        console.log('   - Dosage information');
        console.log('   - Usage instructions');
        console.log('   - Side effects');
        console.log('   - Prescription requirements');
        console.log('\n2. Verify expiry dates');
        console.log('3. Update batch numbers');
        console.log('4. Add proper medicine descriptions');
        console.log('5. Set correct medicine categories');
        console.log('\n' + '='.repeat(50));

    } catch (error) {
        console.error('❌ Report generation error:', error);
    }
}

async function runMigration() {
    console.log('\n' + '='.repeat(50));
    console.log('🏥 MEDICAL STORE MIGRATION SCRIPT');
    console.log('='.repeat(50));
    console.log('\n⚠️  WARNING: This will migrate your data to the new schema.');
    console.log('Make sure you have backed up your database!');
    console.log('\nThis script will:');
    console.log('1. Migrate Inventory → Medicines');
    console.log('2. Migrate Sales → Prescriptions');
    console.log('3. Update User Roles (retailer → pharmacist)');
    console.log('\n' + '='.repeat(50));

    rl.question('\nDo you want to continue? (yes/no): ', async (answer) => {
        if (answer.toLowerCase() !== 'yes') {
            console.log('\n❌ Migration cancelled');
            rl.close();
            process.exit(0);
        }

        try {
            await connectDB();

            // Run migrations
            await migrateInventoryToMedicines();
            await migrateSalesToPrescriptions();
            await updateUserRoles();

            // Generate report
            await generateMigrationReport();

            console.log('\n✅ Migration completed successfully!');
            console.log('\n💡 TIP: Update the frontend to use new API endpoints:');
            console.log('   - /api/inventory → /api/medicines');
            console.log('   - /api/sales → /api/prescriptions');

            rl.close();
            process.exit(0);

        } catch (error) {
            console.error('\n❌ Migration failed:', error);
            rl.close();
            process.exit(1);
        }
    });
}

// Run migration
runMigration();
