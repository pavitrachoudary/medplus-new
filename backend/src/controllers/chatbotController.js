/**
 * AI Chatbot Controller - Handles intelligent business queries with database access
 * Migrated to Google Gemini 1.5
 */

const Sale = require('../models/Sale');
const Inventory = require('../models/Inventory');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const ttsService = require('../services/ttsService');
const { handleRetailerChat } = require('./retailerChatHandler');
const { handleRetailerChatOptimized } = require('./retailerChatHandlerOptimized');

// Initialize Gemini with validation
if (!process.env.GEMINI_API_KEY) {
    console.error('❌ GEMINI_API_KEY is not set in environment variables');
}

// Initialize Gemini without apiVersion parameter (not supported)
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');
const model = genAI.getGenerativeModel({
    model: 'gemini-2.5-flash',
    generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.2,
    }
});

const textModel = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

const USE_OPTIMIZED_HANDLER = process.env.USE_OPTIMIZED_CHAT === 'true' || false;
const pendingOrders = new Map();

/**
 * Search medicine in inventory - Smart search with partial matching
 */
const searchMedicine = async (userId, medicineName) => {
    try {
        // Create case-insensitive regex for partial matching
        const searchRegex = new RegExp(medicineName, 'i');

        // Search in inventory
        const medicines = await Inventory.find({
            user_id: userId,
            $or: [
                { item_name: searchRegex },
                { medicine_name: searchRegex }
            ]
        }).limit(5);

        return medicines;
    } catch (error) {
        console.error('Medicine search error:', error);
        return [];
    }
};

/**
 * Format medicine information for chatbot response
 */
const formatMedicineInfo = (medicine) => {
    const expiryDate = new Date(medicine.expiry_date);
    const now = new Date();
    const daysUntilExpiry = Math.ceil((expiryDate - now) / (1000 * 60 * 60 * 24));

    let expiryWarning = '';
    let expiryEmoji = '📅';
    if (daysUntilExpiry < 0) {
        expiryWarning = ' ⚠️ EXPIRED - DO NOT USE';
        expiryEmoji = '🔴';
    } else if (daysUntilExpiry <= 7) {
        expiryWarning = ` ⚠️ Expires in ${daysUntilExpiry} days`;
        expiryEmoji = '🔴';
    } else if (daysUntilExpiry <= 30) {
        expiryWarning = ` ⚠️ Expires in ${daysUntilExpiry} days`;
        expiryEmoji = '🟡';
    }

    const stockStatus = medicine.stock_qty > 0
        ? `✅ In Stock: ${medicine.stock_qty} ${medicine.unit || 'units'}`
        : '❌ Out of Stock';

    return `
🏥 **${medicine.item_name || medicine.medicine_name}**
${medicine.category ? `📂 Category: ${medicine.category}` : ''}

💊 **What it's used for:**
${medicine.cause || 'Not specified'}

📝 **How to use:**
${medicine.how_to_use || 'Consult a doctor for proper usage'}

⚠️ **Side effects:**
${medicine.side_effects || 'Consult product information leaflet'}

${expiryEmoji} **Expiry:** ${expiryDate.toLocaleDateString('en-IN')}${expiryWarning}

💰 **Price:** ₹${medicine.selling_price}

📦 **Stock:** ${stockStatus}

${medicine.prescription_required ? '⚕️ **Prescription:** Required - Use only under medical supervision' : '✅ **Prescription:** Not required'}

⚠️ **Important:** ${medicine.disclaimer || 'Consult a doctor before prolonged use'}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━
⚕️ **Medical Disclaimer:** This information is for general guidance only. Always consult a qualified doctor or pharmacist before taking any medicine.
    `.trim();
};

/**
 * Handle medicine query from chatbot - Enhanced with AI for generalized questions
 */
const handleMedicineQuery = async (userId, message) => {
    try {
        // Extract medicine name and question type from message
        const lowerMessage = message.toLowerCase();

        // Detect question type
        const isUsedForQuestion = /what is .* used for|what does .* treat|what is .* for|why (?:do we )?use|why (?:should|do) (?:i|we) use/i.test(message);
        const isHowToUseQuestion = /how to use|how do i take|how to take|dosage|how (?:should|do) (?:i|we) take/i.test(message);
        const isSideEffectsQuestion = /side effects|adverse effects|reactions|side effect/i.test(message);
        const isPriceQuestion = /price|cost|how much/i.test(message);
        const isStockQuestion = /stock|available|do you have/i.test(message);

        // Extract medicine name (improved extraction with better word boundaries)
        let medicineName = message;
        if (isUsedForQuestion) {
            // Match patterns and stop at "used", "for", "treat" etc.
            const match = message.match(/(?:what (?:is|does)|why (?:do we )?(?:use|should (?:i|we) use))\s+(.*?)(?:\s+(?:used|userd|for|treat|is|does)|\?|$)/i);
            if (match) {
                medicineName = match[1].trim();
            } else {
                // Fallback: extract everything after the question word
                const fallback = message.match(/(?:what is|why use|why do we use)\s+([^?]+)/i);
                if (fallback) medicineName = fallback[1].trim().split(/\s+(?:used|for|treat)/i)[0].trim();
            }
        } else if (isHowToUseQuestion) {
            // Handle both "how to use X" and "X how to use"
            let match = message.match(/how (?:to use|do i take|to take|should (?:i|we) take)\s+(.*?)(?:\?|$)/i);
            if (match) {
                medicineName = match[1].trim();
            } else {
                // Handle "X how to use" pattern
                match = message.match(/(.*?)\s+(?:how to use|dosage)(?:\?|$)/i);
                if (match) medicineName = match[1].trim();
            }
        } else if (isSideEffectsQuestion) {
            // Handle both "side effects of X" and "X side effects"
            let match = message.match(/(?:side effects? of|effects of|reactions (?:of|to))\s+(.*?)(?:\?|$)/i);
            if (match) {
                medicineName = match[1].trim();
            } else {
                // Handle "X side effects" pattern
                match = message.match(/(.*?)\s+(?:side effects?|adverse effects?|reactions?)(?:\?|$)/i);
                if (match) {
                    medicineName = match[1].trim();
                }
            }
        } else if (isPriceQuestion) {
            // Handle both "price of X" and "X price"
            let match = message.match(/(?:price of|cost of|how much (?:is|for|does))\s+(.*?)(?:\s+cost|\?|$)/i);
            if (match) {
                medicineName = match[1].trim();
            } else {
                // Handle "X price" pattern
                match = message.match(/(.*?)\s+(?:price|cost)(?:\?|$)/i);
                if (match) medicineName = match[1].trim();
            }
        } else if (isStockQuestion) {
            const match = message.match(/(?:do you have|stock of|available|is)\s+(.*?)(?:\s+(?:available|in stock)|\?|$)/i);
            if (match) medicineName = match[1].trim();
        }

        // Search for medicine in inventory
        const medicines = await searchMedicine(userId, medicineName);

        if (medicines.length === 0) {
            // No medicine found in inventory
            return {
                success: true,
                message: `❌ Sorry, **${medicineName}** is not available in our inventory.

Would you like me to help you with something else?`,
                data: { type: 'medicine_not_found', query: message }
            };
        }

        if (medicines.length === 1) {
            const medicine = medicines[0];

            // Answer specific question if detected
            if (isUsedForQuestion) {
                if (medicine.cause) {
                    return {
                        success: true,
                        message: `💊 **${medicine.item_name || medicine.medicine_name}** is used for:

${medicine.cause}

${medicine.prescription_required ? '⚕️ **Note:** Prescription required - Use only under medical supervision' : ''}

💰 **Price:** ₹${medicine.selling_price || medicine.price_per_unit}
📦 **Stock:** ${medicine.stock_qty > 0 ? `${medicine.stock_qty} ${medicine.unit || 'units'} available` : 'Out of stock'}`,
                        data: { type: 'specific_answer', field: 'cause', medicine: medicine.item_name }
                    };
                } else {
                    // Use AI to generate answer
                    try {
                        const aiPrompt = `What is ${medicine.item_name || medicine.medicine_name} used for? Provide a brief, accurate medical answer in 2-3 sentences.`;
                        const aiAnswer = await aiService.generateText(aiPrompt, { temperature: 0.3, maxTokens: 200 });
                        return {
                            success: true,
                            message: `💊 **${medicine.item_name || medicine.medicine_name}** is used for:

${aiAnswer}

${medicine.prescription_required ? '⚕️ **Note:** Prescription required - Use only under medical supervision' : ''}

💰 **Price:** ₹${medicine.selling_price || medicine.price_per_unit}
📦 **Stock:** ${medicine.stock_qty > 0 ? `${medicine.stock_qty} ${medicine.unit || 'units'} available` : 'Out of stock'}

ℹ️ *Information provided by AI - Please consult a doctor for accurate medical advice*`,
                            data: { type: 'ai_answer', field: 'cause', medicine: medicine.item_name }
                        };
                    } catch (error) {
                        return {
                            success: true,
                            message: `💊 **${medicine.item_name || medicine.medicine_name}**

💰 **Price:** ₹${medicine.selling_price || medicine.price_per_unit}
📦 **Stock:** ${medicine.stock_qty > 0 ? `${medicine.stock_qty} ${medicine.unit || 'units'} available` : 'Out of stock'}

ℹ️ Detailed usage information not available. Please consult a pharmacist or doctor.`,
                            data: { type: 'no_data', field: 'cause', medicine: medicine.item_name }
                        };
                    }
                }
            }

            if (isHowToUseQuestion) {
                if (medicine.how_to_use) {
                    return {
                        success: true,
                        message: `📝 **How to use ${medicine.item_name || medicine.medicine_name}:**

${medicine.how_to_use}

${medicine.prescription_required ? '⚕️ **Important:** Prescription required - Consult your doctor for proper dosage' : ''}

💰 **Price:** ₹${medicine.selling_price || medicine.price_per_unit}
📦 **Stock:** ${medicine.stock_qty > 0 ? `${medicine.stock_qty} ${medicine.unit || 'units'} available` : 'Out of stock'}`,
                        data: { type: 'specific_answer', field: 'how_to_use', medicine: medicine.item_name }
                    };
                } else {
                    // Use AI to generate answer
                    try {
                        const aiPrompt = `How to use ${medicine.item_name || medicine.medicine_name}? Provide brief, safe usage instructions in 2-3 sentences.`;
                        const aiAnswer = await aiService.generateText(aiPrompt, { temperature: 0.3, maxTokens: 200 });
                        return {
                            success: true,
                            message: `📝 **How to use ${medicine.item_name || medicine.medicine_name}:**

${aiAnswer}

${medicine.prescription_required ? '⚕️ **Important:** Prescription required - Consult your doctor for proper dosage' : ''}

💰 **Price:** ₹${medicine.selling_price || medicine.price_per_unit}
📦 **Stock:** ${medicine.stock_qty > 0 ? `${medicine.stock_qty} ${medicine.unit || 'units'} available` : 'Out of stock'}

ℹ️ *Information provided by AI - Always follow your doctor's prescription*`,
                            data: { type: 'ai_answer', field: 'how_to_use', medicine: medicine.item_name }
                        };
                    } catch (error) {
                        return {
                            success: true,
                            message: `📝 **${medicine.item_name || medicine.medicine_name}**

💰 **Price:** ₹${medicine.selling_price || medicine.price_per_unit}
📦 **Stock:** ${medicine.stock_qty > 0 ? `${medicine.stock_qty} ${medicine.unit || 'units'} available` : 'Out of stock'}

ℹ️ Usage instructions not available. Please consult a pharmacist or doctor.`,
                            data: { type: 'no_data', field: 'how_to_use', medicine: medicine.item_name }
                        };
                    }
                }
            }

            if (isSideEffectsQuestion) {
                if (medicine.side_effects) {
                    return {
                        success: true,
                        message: `⚠️ **Side effects of ${medicine.item_name || medicine.medicine_name}:**

${medicine.side_effects}

${medicine.disclaimer ? `\n⚠️ **Important:** ${medicine.disclaimer}` : ''}

💰 **Price:** ₹${medicine.selling_price || medicine.price_per_unit}
📦 **Stock:** ${medicine.stock_qty > 0 ? `${medicine.stock_qty} ${medicine.unit || 'units'} available` : 'Out of stock'}`,
                        data: { type: 'specific_answer', field: 'side_effects', medicine: medicine.item_name }
                    };
                } else {
                    // Use AI to generate answer
                    try {
                        const aiPrompt = `What are the common side effects of ${medicine.item_name || medicine.medicine_name}? List 3-5 common side effects briefly.`;
                        const aiAnswer = await aiService.generateText(aiPrompt, { temperature: 0.3, maxTokens: 200 });
                        return {
                            success: true,
                            message: `⚠️ **Side effects of ${medicine.item_name || medicine.medicine_name}:**

${aiAnswer}

💰 **Price:** ₹${medicine.selling_price || medicine.price_per_unit}
📦 **Stock:** ${medicine.stock_qty > 0 ? `${medicine.stock_qty} ${medicine.unit || 'units'} available` : 'Out of stock'}

ℹ️ *Information provided by AI - Consult your doctor if you experience any side effects*`,
                            data: { type: 'ai_answer', field: 'side_effects', medicine: medicine.item_name }
                        };
                    } catch (error) {
                        return {
                            success: true,
                            message: `⚠️ **${medicine.item_name || medicine.medicine_name}**

💰 **Price:** ₹${medicine.selling_price || medicine.price_per_unit}
📦 **Stock:** ${medicine.stock_qty > 0 ? `${medicine.stock_qty} ${medicine.unit || 'units'} available` : 'Out of stock'}

ℹ️ Side effects information not available. Please consult a pharmacist or doctor.`,
                            data: { type: 'no_data', field: 'side_effects', medicine: medicine.item_name }
                        };
                    }
                }
            }

            if (isPriceQuestion) {
                return {
                    success: true,
                    message: `💰 **${medicine.item_name || medicine.medicine_name}** costs **₹${medicine.selling_price || medicine.price_per_unit}**

📦 **Stock:** ${medicine.stock_qty > 0 ? `${medicine.stock_qty} ${medicine.unit || 'units'} available` : 'Out of stock'}

${medicine.cause ? `💊 **Used for:** ${medicine.cause}` : ''}`,
                    data: { type: 'specific_answer', field: 'price', medicine: medicine.item_name }
                };
            }

            if (isStockQuestion) {
                const inStock = medicine.stock_qty > 0;
                return {
                    success: true,
                    message: `${inStock ? '✅' : '❌'} **${medicine.item_name || medicine.medicine_name}** is ${inStock ? `**available**` : '**out of stock**'}

${inStock ? `📦 **Stock:** ${medicine.stock_qty} ${medicine.unit || 'units'}` : ''}
💰 **Price:** ₹${medicine.selling_price || medicine.price_per_unit}

${medicine.cause ? `💊 **Used for:** ${medicine.cause}` : ''}`,
                    data: { type: 'specific_answer', field: 'stock', medicine: medicine.item_name }
                };
            }

            // If no specific question detected, show full details
            const inventoryInfo = formatMedicineInfo(medicine);
            return {
                success: true,
                message: inventoryInfo,
                data: {
                    type: 'medicine_info',
                    medicine: {
                        id: medicine._id,
                        name: medicine.item_name || medicine.medicine_name,
                        cause: medicine.cause,
                        how_to_use: medicine.how_to_use,
                        side_effects: medicine.side_effects,
                        expiry_date: medicine.expiry_date,
                        price: medicine.selling_price || medicine.price_per_unit,
                        stock: medicine.stock_qty,
                        prescription_required: medicine.prescription_required,
                        disclaimer: medicine.disclaimer
                    }
                }
            };
        } else {
            // Multiple medicines found
            const medicineList = medicines.map((med, index) => {
                const stockIcon = med.stock_qty > 0 ? '✅' : '❌';
                const prescIcon = med.prescription_required ? '⚕️' : '';
                return `${index + 1}. ${stockIcon} **${med.item_name || med.medicine_name}** ${prescIcon}
   💰 ₹${med.selling_price || med.price_per_unit} | 📦 ${med.stock_qty} ${med.unit || 'units'}`;
            }).join('\n\n');

            return {
                success: true,
                message: `🔍 **Found ${medicines.length} medicines matching "${medicineName}":**

${medicineList}

💡 Type the exact medicine name to see complete details.`,
                data: {
                    type: 'medicine_list',
                    medicines: medicines.map(m => ({
                        id: m._id,
                        name: m.item_name || m.medicine_name,
                        price: m.selling_price || m.price_per_unit,
                        stock: m.stock_qty
                    }))
                }
            };
        }
    } catch (error) {
        console.error('Medicine query error:', error);
        return {
            success: false,
            message: '❌ Sorry, I had trouble searching for that medicine. Please try again.',
            error: error.message
        };
    }
};

const chat = async (req, res) => {
    try {
        console.log('🤖 Chatbot request received:', {
            body: req.body,
            userId: req.user?._id,
            hasAuth: !!req.user
        });

        const { message, language = 'en', retailer_id } = req.body;

        if (!message) {
            return res.status(400).json({
                success: false,
                message: 'Message is required'
            });
        }

        const userId = req.user._id;
        const user = await User.findById(userId);

        if (!user) {
            console.error('❌ User not found:', userId);
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        console.log('✅ User found:', {
            userId,
            role: user.role,
            name: user.name || user.shop_name
        });

        const isBusinessUser = user.role === 'retailer' || user.role === 'wholesaler' || user.role === 'pharmacist';
        let response;

        // For business users, handle confirmations, billing, and medicine queries
        if (isBusinessUser) {
            const words = message.trim().split(/\s+/);
            const lowerMessage = message.toLowerCase().trim();

            // FIRST: Check for confirmations (yes/no) - highest priority
            const isConfirmation = ['yes', 'confirm', 'ok', 'proceed', 'हाँ', 'ठीक है', 'అవును', 'సరే'].includes(lowerMessage);
            const isCancellation = ['no', 'cancel', 'नहीं', 'रद्द करें', 'కాదు', 'రద్దు'].includes(lowerMessage);

            if (isConfirmation || isCancellation) {
                console.log('✅ Treating as confirmation/cancellation:', message);
                response = USE_OPTIMIZED_HANDLER
                    ? await handleRetailerChatOptimized(userId, message, language)
                    : await handleRetailerChat(userId, message, language);
            }
            // SECOND: Check if it's a billing/sales command
            else if (/bill|sale|sell|create bill|make bill|generate bill|add to bill|add sale|new sale|new bill/i.test(message)) {
                console.log('💰 Treating as billing command:', message);
                response = USE_OPTIMIZED_HANDLER
                    ? await handleRetailerChatOptimized(userId, message, language)
                    : await handleRetailerChat(userId, message, language);
            }
            // THIRD: Check if it's a medicine information query
            else if (
                /what is .* used for|what does .* treat|what is .* for|why (?:do we )?use/i.test(message) ||
                /how to use|how do i take|how to take|dosage|how (?:should|do) (?:i|we)/i.test(message) ||
                /side effects|adverse effects|reactions|side effect/i.test(message) ||
                /price of|cost of|how much is|how much does/i.test(message) ||
                /stock of|available|do you have|is .* available/i.test(message) ||
                // Or if message is short (1-4 words) and not a business command
                (words.length <= 4 &&
                    !message.toLowerCase().includes('show') &&
                    !message.toLowerCase().includes('list') &&
                    !message.toLowerCase().includes('sales') &&
                    !message.toLowerCase().includes('inventory') &&
                    !message.toLowerCase().includes('profit') &&
                    !message.toLowerCase().includes('revenue') &&
                    !message.toLowerCase().includes('report') &&
                    !message.toLowerCase().includes('today') &&
                    !message.toLowerCase().includes('yesterday') &&
                    !message.toLowerCase().includes('month') &&
                    !message.toLowerCase().includes('bill'))
            ) {
                console.log('🔍 Treating as medicine query:', message);
                response = await handleMedicineQuery(userId, message);
            }
            // LAST: Show help message
            else {
                console.log('❌ Non-medicine/billing query detected:', message);
                response = {
                    success: true,
                    message: `I'm a medical assistant focused on medicine information. I can help you with:

💊 **Medicine Information:**
- "What is paracetamol used for?"
- "How to use dolo 650?"
- "Side effects of aspirin"
- "Do you have crocin?"
- "Price of paracetamol"

💰 **Billing:**
- "Bill 2 paracetamol, 1 dolo 650"
- "Create sale for 3 aspirin"
- "Sell 5 crocin tablets"

📋 **Just type a medicine name** to see full details.`,
                    data: { type: 'help_message' }
                };
            }
        } else {
            // Non-business users get generic response
            response = {
                success: true,
                message: 'This chatbot is for medical store management. Please login as a retailer to use this feature.',
                data: { type: 'unauthorized' }
            };
        }

        console.log('✅ Chatbot response:', { success: response.success, hasData: !!response.data });
        res.json(response);
    } catch (error) {
        console.error('❌ Chatbot error:', error);
        console.error('Error stack:', error.stack);
        res.status(500).json({
            success: false,
            message: 'Chatbot error: ' + error.message,
            error: error.message
        });
    }
};

const getStatus = async (req, res) => {
    res.json({ success: true, data: { status: 'active', provider: 'gemini' } });
};

const speechToText = async (req, res) => {
    res.json({ success: true, message: "Gemini voice-to-text enabled (browser-side backup active)." });
};

const textToSpeech = async (req, res) => {
    try {
        const { text, language = 'en' } = req.body;
        if (ttsService.isAvailable()) {
            const buffer = await ttsService.synthesizeSpeech(text, language);
            res.set({ 'Content-Type': 'audio/mpeg', 'Content-Length': buffer.length }).send(buffer);
        } else {
            res.json({ success: false, message: 'Google Cloud TTS not configured, using browser synthesis.' });
        }
    } catch (error) {
        res.status(500).json({ success: false, message: 'TTS Error', error: error.message });
    }
};

module.exports = { chat, getStatus, speechToText, textToSpeech };
