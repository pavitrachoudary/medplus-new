const OpenAI = require('openai');
const Inventory = require('../models/Inventory');
const fs = require('fs');
const xlsx = require('xlsx');
const { GoogleGenerativeAI } = require('@google/generative-ai');

// Initialize Gemini without apiVersion parameter (not supported)
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');

// Initialize OpenAI only if API key is provided
const openai = process.env.OPENAI_API_KEY ? new OpenAI({
    apiKey: process.env.OPENAI_API_KEY
}) : null;

/**
 * Process uploaded image and extract inventory data using Gemini Vision
 * Uses gemini-2.5-flash (LATEST MODEL)
 */
const processInventoryImage = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: 'No image file uploaded'
            });
        }

        const userId = req.user.id;
        const imagePath = req.file.path;

        console.log('📸 Processing inventory image:', imagePath);

        // Read image file
        const imageBuffer = fs.readFileSync(imagePath);
        const base64Image = imageBuffer.toString('base64');

        // Use OpenAI Vision API
        const prompt = `You are a medical inventory data extraction assistant for a pharmacy/medical store. Analyze this image and extract ALL medicine/inventory items with their details.

The image may contain:
- Medicine names/Product names
- Quantities (stock quantity)
- Cost Price (CP)
- Selling Price (SP)
- Category information

IMPORTANT RULES:
1. Extract ALL items visible in the image.
2. If multiple items are shown, return data for each one.
3. Assign appropriate categories from: Analgesics, Antibiotics, Supplements, First Aid, Syrups, Ointments, Medical Devices, Other.
4. Try your best to infer medical information based on the medicine name if it's not explicitly stated on the bill:
   - cause: what the medicine treats (e.g. "Fever", "Pain")
   - how_to_use: e.g. "Take 1 tablet after food"
   - side_effects: e.g. "Drowsiness, nausea"
   - prescription_required: boolean, true if it usually requires a doctor's prescription.

Return ONLY a valid JSON array (even if there's just one item) in this exact format:
[
  {
    "item_name": "exact medicine name",
    "stock_qty": number,
    "cost_price": number,
    "selling_price": number,
    "category": "category name",
    "description": "brief description if available",
    "cause": "what it treats",
    "how_to_use": "usage instructions",
    "side_effects": "known side effects",
    "prescription_required": boolean
  }
]

If you cannot extract clear data, return an empty array: []

Return ONLY the JSON array, no markdown, no explanations.`;

        let responseText;
        const mimeType = req.file.mimetype || 'image/jpeg';

        if (mimeType.includes('excel') || mimeType.includes('spreadsheet') || mimeType.includes('csv') || req.file.originalname.endsWith('.csv')) {
            console.log('📊 Processing Excel/CSV file with Gemini');
            const workbook = xlsx.read(imageBuffer, { type: 'buffer' });
            let textData = '';
            workbook.SheetNames.forEach(sheetName => {
                const sheet = workbook.Sheets[sheetName];
                textData += `Sheet: ${sheetName}\n`;
                textData += xlsx.utils.sheet_to_csv(sheet);
                textData += '\n\n';
            });
            const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
            const result = await model.generateContent([
                { text: prompt },
                { text: `Here is the data from the spreadsheet:\n${textData}` }
            ]);
            responseText = result.response.text().trim();
        } else if (mimeType === 'application/pdf') {
            console.log('📄 Processing PDF file with Gemini');
            const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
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
        } else {
            console.log('📸 Processing Image file with OpenAI');
            const completion = await openai.chat.completions.create({
                model: 'gpt-4o-mini',
                messages: [{
                    role: 'user',
                    content: [
                        { type: 'text', text: prompt },
                        {
                            type: 'image_url',
                            image_url: {
                                url: `data:${mimeType};base64,${base64Image}`
                            }
                        }
                    ]
                }],
                temperature: 0.3,
                max_tokens: 1500,
                response_format: { type: "json_object" }
            });
            responseText = completion.choices[0].message.content.trim();
        }
        console.log('🤖 AI Response:', responseText);

        // Parse the extracted data
        let extractedItems;
        try {
            const parsed = JSON.parse(responseText);
            // OpenAI might wrap in an object, extract array
            extractedItems = Array.isArray(parsed) ? parsed : (parsed.items || []);
        } catch (parseError) {
            console.error('JSON parse error:', parseError);
            fs.unlinkSync(imagePath);
            return res.status(400).json({
                success: false,
                message: 'Could not extract inventory data from image. Please ensure the image contains clear product information.',
                aiResponse: responseText
            });
        }

        // Validate extracted data
        if (!Array.isArray(extractedItems) || extractedItems.length === 0) {
            fs.unlinkSync(imagePath);
            return res.status(400).json({
                success: false,
                message: 'No inventory items found in the image. Please upload a clearer image with product details.',
                extractedData: extractedItems
            });
        }

        // Process and save each item
        const savedItems = [];
        const errors = [];

        for (const itemData of extractedItems) {
            try {
                // Validate required fields
                if (!itemData.item_name || !itemData.stock_qty || !itemData.cost_price || !itemData.selling_price) {
                    errors.push({
                        item: itemData.item_name || 'Unknown',
                        error: 'Missing required fields'
                    });
                    continue;
                }

                // Validate pricing
                if (itemData.selling_price <= itemData.cost_price) {
                    errors.push({
                        item: itemData.item_name,
                        error: `Selling price (₹${itemData.selling_price}) must be higher than cost price (₹${itemData.cost_price})`
                    });
                    continue;
                }

                // Check if item already exists
                const existingItem = await Inventory.findOne({
                    user_id: userId,
                    item_name: { $regex: new RegExp(`^${itemData.item_name}$`, 'i') }
                });

                if (existingItem) {
                    // Update existing item - add to stock
                    existingItem.stock_qty += itemData.stock_qty;
                    existingItem.cost_price = itemData.cost_price;
                    existingItem.selling_price = itemData.selling_price;
                    existingItem.price_per_unit = itemData.selling_price;
                    if (itemData.description) {
                        existingItem.description = itemData.description;
                    }
                    if (itemData.cause) existingItem.cause = itemData.cause;
                    if (itemData.how_to_use) existingItem.how_to_use = itemData.how_to_use;
                    if (itemData.side_effects) existingItem.side_effects = itemData.side_effects;
                    if (itemData.prescription_required !== undefined) existingItem.prescription_required = itemData.prescription_required;

                    await existingItem.save();
                    savedItems.push({
                        ...existingItem.toObject(),
                        action: 'updated'
                    });
                } else {
                    // Create new item
                    const newItem = new Inventory({
                        user_id: userId,
                        item_name: itemData.item_name,
                        stock_qty: itemData.stock_qty,
                        cost_price: itemData.cost_price,
                        selling_price: itemData.selling_price,
                        price_per_unit: itemData.selling_price,
                        category: itemData.category || 'Other',
                        description: itemData.description || 'Added via image scan',
                        min_stock_level: 5,
                        cause: itemData.cause || '',
                        how_to_use: itemData.how_to_use || '',
                        side_effects: itemData.side_effects || '',
                        prescription_required: itemData.prescription_required || false,
                        expiry_date: itemData.expiry_date ? new Date(itemData.expiry_date) : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
                    });
                    await newItem.save();
                    savedItems.push({
                        ...newItem.toObject(),
                        action: 'created'
                    });
                }
            } catch (itemError) {
                console.error('Error processing item:', itemError);
                errors.push({
                    item: itemData.item_name || 'Unknown',
                    error: itemError.message
                });
            }
        }

        // Delete uploaded file
        fs.unlinkSync(imagePath);

        // Return results
        return res.json({
            success: true,
            message: `Successfully processed ${savedItems.length} item(s) from image`,
            data: {
                items: savedItems,
                errors: errors.length > 0 ? errors : null,
                summary: {
                    total_extracted: extractedItems.length,
                    successful: savedItems.length,
                    failed: errors.length
                }
            }
        });

    } catch (error) {
        console.error('Image processing error:', error);

        // Clean up uploaded file if it exists
        if (req.file && req.file.path) {
            try {
                fs.unlinkSync(req.file.path);
            } catch (unlinkError) {
                console.error('Error deleting file:', unlinkError);
            }
        }

        return res.status(500).json({
            success: false,
            message: 'Error processing image: ' + error.message
        });
    }
};

module.exports = {
    processInventoryImage
};
