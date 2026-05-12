const aiService = require('../services/aiService');
const Inventory = require('../models/Inventory');
const { normalize, isValidQuantity } = require('../utils/quantityHelper');
const xlsx = require('xlsx');
const { GoogleGenerativeAI } = require('@google/generative-ai');

// Initialize Gemini with API key from environment
const initializeGemini = () => {
    if (!process.env.GEMINI_API_KEY) {
        throw new Error('GEMINI_API_KEY is not set in environment variables');
    }
    return new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
};

/**
 * STEP 1: PARSE BILL IMAGE
 * Extract items from wholesale bill - NO DB WRITES
 */
const parseBillImage = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: 'No bill image uploaded'
            });
        }

        const userId = req.user.id;

        console.log('📄 Parsing bill image from memory buffer using Gemini');

        // Get image buffer directly from memory
        const imageBuffer = req.file.buffer;
        const base64Image = imageBuffer.toString('base64');

        const prompt = `You are analyzing a wholesale purchase bill/invoice image for a pharmacy/medical store.

STRICT EXTRACTION RULES:
1. Extract ALL clearly visible medicines/items from the bill.
2. Return item name, quantity, unit, cost price, and category.
3. If selling price is not visible, estimate as cost_price * 1.2 (20% markup).
4. Ignore tax/GST details, addresses, and other non-item info.
5. Units must be one of: tablet, strip, bottle, piece, tube, pack.
6. Categories must be one of: Analgesics, Antibiotics, Supplements, First Aid, Syrups, Ointments, Medical Devices, Other.
7. Infer medical information based on the medicine name if not explicitly stated on the bill:
   - cause: what the medicine treats (e.g. "Fever", "Pain")
   - how_to_use: e.g. "Take 1 tablet after food"
   - side_effects: e.g. "Drowsiness, nausea"
   - prescription_required: boolean, true if it usually requires a doctor's prescription.

OUTPUT FORMAT (Respond with ONLY a valid JSON object, no markdown, no explanation):
{
  "items": [
    {
      "item_name": "Medicine Name",
      "quantity": 10,
      "unit": "tablet|strip|bottle",
      "cost_price": 50,
      "selling_price": 60,
      "category": "Category",
      "cause": "what it treats",
      "how_to_use": "usage instructions",
      "side_effects": "known side effects",
      "prescription_required": true
    }
  ],
  "confidence": 0.95
}

Confidence scoring:
- 0.9-1.0: All items clearly visible
- 0.7-0.89: Most items clear, some fields estimated
- Below 0.7: Poor quality, manual review needed`;

        let responseText;
        const mimeType = req.file.mimetype || 'image/jpeg';

        // Initialize Gemini and use the recommended multimodal model
        const genAI = initializeGemini();
        const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

        if (mimeType.includes('excel') || mimeType.includes('spreadsheet') || mimeType.includes('csv') || req.file.originalname.endsWith('.csv')) {
            console.log('📊 Parsing Excel/CSV file');
            const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
            let textData = '';
            workbook.SheetNames.forEach(sheetName => {
                const sheet = workbook.Sheets[sheetName];
                textData += `Sheet: ${sheetName}\n`;
                textData += xlsx.utils.sheet_to_csv(sheet);
                textData += '\n\n';
            });

            const result = await model.generateContent(`${prompt}\n\nHere is the data from the spreadsheet:\n${textData}`);
            responseText = result.response.text().trim();
        } else {
            console.log(`📄 Parsing document (${mimeType}) using AI Vision`);
            const base64Image = req.file.buffer.toString('base64');
            const result = await model.generateContent([
                { text: prompt },
                {
                    inlineData: {
                        mimeType: mimeType,
                        data: base64Image,
                    }
                }
            ]);
            responseText = result.response.text().trim();
        }

        console.log('🤖 AI Response:', responseText);

        // Parse AI response
        let parsedData;
        try {
            // Remove markdown code fences if model wrapped it
            const clean = responseText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
            parsedData = JSON.parse(clean);
        } catch (parseError) {
            console.error('JSON parse error from Gemini:', parseError);
            return res.status(400).json({
                success: false,
                message: 'Could not parse bill image. Please ensure the image is clear.',
                aiResponse: responseText
            });
        }
        // Validate structure
        if (!parsedData.items || !Array.isArray(parsedData.items)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid bill format. Please upload a clear bill image with item details.'
            });
        }

        // Check confidence
        const confidence = parsedData.confidence || 0;
        const needsReview = confidence < 0.7;

        // Log for debugging
        console.log('📊 Parsed items:', parsedData.items.length);
        console.log('🎯 Confidence:', confidence);

        // Return parsed data for user confirmation
        return res.json({
            success: true,
            message: needsReview
                ? 'Bill parsed with low confidence. Please review items carefully.'
                : `Successfully extracted ${parsedData.items.length} item(s) from bill.`,
            data: {
                items: parsedData.items,
                confidence: confidence,
                needsReview: needsReview,
                userId: userId // Include for execute step
            }
        });

    } catch (error) {
        console.error('❌ Bill parsing error:', error);
        console.error('Error details:', {
            message: error.message,
            stack: error.stack,
            name: error.name
        });

        // No file cleanup needed (using memory storage)

        return res.status(500).json({
            success: false,
            message: 'Error parsing bill: ' + error.message
        });
    }
};

/**
 * STEP 2: EXECUTE BILL ITEMS
 * User confirmed - now write to database
 */
const executeBillItems = async (req, res) => {
    try {
        const userId = req.user.id;
        const { items } = req.body;

        // Validate input
        if (!items || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'No items provided for execution'
            });
        }

        console.log('✅ Executing bill items:', items.length);

        const results = {
            created: [],
            updated: [],
            errors: []
        };

        // Process each item
        for (const item of items) {
            try {
                // Validate item data
                if (!item.item_name || !item.quantity || !item.cost_price) {
                    results.errors.push({
                        item: item.item_name || 'Unknown',
                        error: 'Missing required fields (name, quantity, cost price)'
                    });
                    continue;
                }

                // Validate quantity
                if (!isValidQuantity(item.quantity)) {
                    results.errors.push({
                        item: item.item_name,
                        error: 'Invalid quantity - must be a positive number'
                    });
                    continue;
                }

                // Normalize quantity
                const normalizedQty = normalize(item.quantity);

                // Validate positive numbers
                if (normalizedQty <= 0 || item.cost_price <= 0) {
                    results.errors.push({
                        item: item.item_name,
                        error: 'Quantity and cost price must be positive'
                    });
                    continue;
                }

                // Ensure selling price is higher than cost price
                const sellingPrice = item.selling_price || Math.round(item.cost_price * 1.2);
                if (sellingPrice <= item.cost_price) {
                    results.errors.push({
                        item: item.item_name,
                        error: 'Selling price must be higher than cost price'
                    });
                    continue;
                }

                // Determine unit (default to piece for backward compatibility)
                const unit = item.unit || 'piece';

                // Check if item exists (case-insensitive)
                const existingItem = await Inventory.findOne({
                    user_id: userId,
                    item_name: { $regex: new RegExp(`^${item.item_name}$`, 'i') }
                });

                if (existingItem) {
                    // Update existing item - increase stock (safely)
                    const newStock = normalize(existingItem.stock_qty + normalizedQty);

                    existingItem.stock_qty = newStock;
                    existingItem.cost_price = item.cost_price;
                    existingItem.selling_price = sellingPrice;
                    existingItem.price_per_unit = sellingPrice;
                    existingItem.unit = unit; // Update unit if changed

                    // Update category if provided
                    if (item.category) {
                        existingItem.category = item.category;
                    }
                    if (item.cause) existingItem.cause = item.cause;
                    if (item.how_to_use) existingItem.how_to_use = item.how_to_use;
                    if (item.side_effects) existingItem.side_effects = item.side_effects;
                    if (item.prescription_required !== undefined) existingItem.prescription_required = item.prescription_required;

                    await existingItem.save();

                    results.updated.push({
                        item_name: existingItem.item_name,
                        quantity_added: normalizedQty,
                        new_stock: newStock,
                        unit: unit,
                        cost_price: existingItem.cost_price,
                        selling_price: existingItem.selling_price,
                        category: existingItem.category
                    });
                } else {
                    // Create new item
                    const newItem = new Inventory({
                        user_id: userId,
                        item_name: item.item_name,
                        stock_qty: normalizedQty,
                        cost_price: item.cost_price,
                        selling_price: sellingPrice,
                        price_per_unit: sellingPrice,
                        category: item.category || 'Other',
                        description: 'Added from bill scan',
                        min_stock_level: 5,
                        unit: unit,
                        cause: item.cause || 'General medication use',
                        how_to_use: item.how_to_use || 'Use as directed by physician',
                        side_effects: item.side_effects || 'Consult doctor if any adverse effects occur',
                        disclaimer: 'Consult a doctor before prolonged use',
                        prescription_required: item.prescription_required || false,
                        expiry_date: item.expiry_date ? new Date(item.expiry_date) : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
                    });

                    await newItem.save();

                    results.created.push({
                        item_name: newItem.item_name,
                        quantity: normalizedQty,
                        unit: unit,
                        cost_price: newItem.cost_price,
                        selling_price: newItem.selling_price,
                        category: newItem.category
                    });
                }

            } catch (itemError) {
                console.error('Error processing item:', itemError);
                results.errors.push({
                    item: item.item_name || 'Unknown',
                    error: itemError.message
                });
            }
        }

        // Log execution results
        console.log('📊 Execution results:', {
            created: results.created.length,
            updated: results.updated.length,
            errors: results.errors.length
        });

        // Return results
        return res.json({
            success: true,
            message: `Successfully processed ${results.created.length + results.updated.length} item(s)`,
            data: {
                summary: {
                    total_items: items.length,
                    created: results.created.length,
                    updated: results.updated.length,
                    failed: results.errors.length
                },
                created: results.created,
                updated: results.updated,
                errors: results.errors.length > 0 ? results.errors : null
            }
        });

    } catch (error) {
        console.error('Bill execution error:', error);
        return res.status(500).json({
            success: false,
            message: 'Error executing bill items: ' + error.message
        });
    }
};

module.exports = {
    parseBillImage,
    executeBillItems
};
