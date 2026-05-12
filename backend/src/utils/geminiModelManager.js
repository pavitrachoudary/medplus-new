/**
 * Gemini Model Manager
 * Dynamically fetches and manages available Gemini models
 * Prevents 404 errors from deprecated model names
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');

class GeminiModelManager {
    constructor() {
        this.genAI = null;
        this.availableModels = [];
        this.lastModelCheck = null;
        this.modelCheckInterval = 5 * 60 * 1000; // 5 minutes
    }

    /**
     * Initialize Gemini with API key
     */
    async initialize(apiKey) {
        if (!apiKey) {
            throw new Error('GEMINI_API_KEY is required');
        }
        
        this.genAI = new GoogleGenerativeAI(apiKey);
        
        // Fetch available models on initialization
        await this.fetchAvailableModels();
        
        // Set up periodic model checking
        this.startPeriodicModelCheck();
    }

    /**
     * Fetch available models from Gemini API
     */
    async fetchAvailableModels() {
        try {
            console.log('🔍 Fetching available Gemini models...');
            
            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${this.genAI.apiKey}`);
            const data = await response.json();
            
            if (data.models) {
                this.availableModels = data.models.filter(model => 
                    model.supportedGenerationMethods && 
                    model.supportedGenerationMethods.includes('generateContent')
                );
                
                console.log(`✅ Found ${this.availableModels.length} models supporting generateContent`);
                this.lastModelCheck = Date.now();
                
                return this.availableModels;
            } else {
                console.error('❌ Failed to fetch models:', data);
                return [];
            }
        } catch (error) {
            console.error('❌ Error fetching models:', error.message);
            return [];
        }
    }

    /**
     * Get best model for specific use case
     */
    getBestModel(type = 'vision') {
        const suitableModels = this.availableModels.filter(model => {
            // Check model capabilities based on name
            const modelName = model.name.toLowerCase();
            
            if (type === 'vision') {
                // Prefer multimodal models for vision/image tasks
                return modelName.includes('flash') || 
                       modelName.includes('pro') || 
                       modelName.includes('vision') ||
                       model.description?.toLowerCase().includes('multimodal');
            } else if (type === 'text') {
                // Prefer fast text models for chatbot
                return modelName.includes('flash') || 
                       modelName.includes('pro');
            }
            
            return true; // Fallback to any available model
        });

        if (suitableModels.length === 0) {
            console.warn(`⚠️ No suitable models found for type: ${type}`);
            return null;
        }

        // Sort by preference (flash > pro > others)
        suitableModels.sort((a, b) => {
            const aName = a.name.toLowerCase();
            const bName = b.name.toLowerCase();
            
            // Prefer flash models
            if (aName.includes('flash') && !bName.includes('flash')) return -1;
            if (!aName.includes('flash') && bName.includes('flash')) return 1;
            
            // Then prefer pro models
            if (aName.includes('pro') && !bName.includes('pro')) return -1;
            if (!aName.includes('pro') && bName.includes('pro')) return 1;
            
            // Then alphabetically
            return aName.localeCompare(bName);
        });

        const bestModel = suitableModels[0];
        console.log(`🎯 Selected best model for ${type}: ${bestModel.name} (${bestModel.displayName})`);
        
        return bestModel;
    }

    /**
     * Get model with automatic fallback
     */
    async getModelWithFallback(type = 'vision', preferredModel = null) {
        try {
            // First try preferred model if specified
            if (preferredModel) {
                try {
                    return this.genAI.getGenerativeModel({ model: preferredModel });
                } catch (error) {
                    console.warn(`⚠️ Preferred model ${preferredModel} failed:`, error.message);
                }
            }

            // Get best available model for type
            const bestModel = this.getBestModel(type);
            if (bestModel) {
                return this.genAI.getGenerativeModel({ model: bestModel.name });
            }

            throw new Error(`No suitable models available for type: ${type}`);
            
        } catch (error) {
            console.error(`❌ Error getting model:`, error.message);
            
            // Try to refresh models and retry once
            await this.fetchAvailableModels();
            const retryModel = this.getBestModel(type);
            if (retryModel) {
                try {
                    return this.genAI.getGenerativeModel({ model: retryModel.name });
                } catch (retryError) {
                    console.error('❌ Retry also failed:', retryError.message);
                }
            }

            throw new Error(`Failed to get any suitable model for type: ${type}`);
        }
    }

    /**
     * Start periodic model checking
     */
    startPeriodicModelCheck() {
        if (this.modelCheckInterval) {
            setInterval(async () => {
                await this.fetchAvailableModels();
            }, this.modelCheckInterval);
        }
    }

    /**
     * Get model info for logging
     */
    getModelInfo() {
        return {
            totalModels: this.availableModels.length,
            visionModels: this.availableModels.filter(m => 
                m.name.toLowerCase().includes('flash') || 
                m.name.toLowerCase().includes('vision') ||
                m.description?.toLowerCase().includes('multimodal')
            ).length,
            textModels: this.availableModels.filter(m => 
                m.name.toLowerCase().includes('pro') || 
                m.name.toLowerCase().includes('text')
            ).length,
            lastCheck: this.lastModelCheck,
            bestVision: this.getBestModel('vision')?.name,
            bestText: this.getBestModel('text')?.name
        };
    }
}

module.exports = GeminiModelManager;
