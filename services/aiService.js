const axios = require('axios');

class AIService {
    constructor() {
        this.severityKeywords = {
            high: [
                'accident', 'emergency', 'dangerous', 'urgent', 'critical', 'fire', 'flood',
                'collapsed', 'broken wire', 'gas leak', 'sewage overflow', 'structural damage',
                'electrical hazard', 'traffic accident', 'building collapse', 'water main break',
                'power outage', 'road collapse', 'bridge damage', 'landslide', 'explosion'
            ],
            medium: [
                'not working', 'damaged', 'blocked', 'overflow', 'leak', 'broken', 'cracked',
                'pothole', 'streetlight', 'traffic signal', 'garbage', 'drainage', 'water supply',
                'sewer', 'road repair', 'sidewalk', 'park maintenance', 'public transport'
            ],
            low: [
                'cosmetic', 'minor', 'small', 'slight', 'beautification', 'landscaping',
                'painting', 'cleaning', 'maintenance', 'upgrade', 'improvement'
            ]
        };

        this.categoryKeywords = {
            'Public Works': [
                'road', 'street', 'highway', 'bridge', 'sidewalk', 'pothole', 'traffic signal',
                'streetlight', 'construction', 'repair', 'maintenance', 'asphalt', 'concrete'
            ],
            'Sanitation & Waste Management': [
                'garbage', 'trash', 'waste', 'bin', 'dumpster', 'collection', 'disposal',
                'recycling', 'cleanup', 'litter', 'debris', 'sanitation'
            ],
            'Water Supply & Sewerage': [
                'water', 'sewer', 'drainage', 'pipe', 'leak', 'overflow', 'supply', 'main',
                'sewage', 'drain', 'flooding', 'water pressure', 'quality'
            ],
            'Electricity Board': [
                'power', 'electricity', 'transformer', 'wire', 'cable', 'outage', 'fault',
                'electrical', 'voltage', 'meter', 'connection', 'safety'
            ],
            'Public Safety & Parks': [
                'park', 'playground', 'bench', 'tree', 'safety', 'security', 'lighting',
                'fence', 'gate', 'path', 'garden', 'recreation'
            ],
            'Health & Environment': [
                'pollution', 'air quality', 'noise', 'mosquito', 'stagnant water', 'health',
                'environment', 'contamination', 'hazardous', 'chemical'
            ]
        };
    }

    // Analyze complaint severity based on text and images
    async analyzeSeverity(description, subcategory, images = []) {
        try {
            const textAnalysis = this.analyzeTextSeverity(description, subcategory);
            const imageAnalysis = await this.analyzeImageSeverity(images);
            
            // Combine text and image analysis
            const combinedScore = this.combineAnalysis(textAnalysis, imageAnalysis);
            
            return {
                severity: combinedScore.severity,
                score: combinedScore.score,
                confidence: combinedScore.confidence,
                factors: combinedScore.factors,
                suggestedPriority: this.getSuggestedPriority(combinedScore.score)
            };
        } catch (error) {
            console.error('Error analyzing severity:', error);
            return this.getDefaultAnalysis();
        }
    }

    // Analyze text for severity indicators
    analyzeTextSeverity(description, subcategory) {
        const text = (description + ' ' + subcategory).toLowerCase();
        let score = 50; // Default medium severity
        const factors = [];

        // Check for high severity keywords
        const highMatches = this.severityKeywords.high.filter(keyword => 
            text.includes(keyword.toLowerCase())
        );
        
        if (highMatches.length > 0) {
            score += highMatches.length * 15;
            factors.push(`High severity keywords: ${highMatches.join(', ')}`);
        }

        // Check for medium severity keywords
        const mediumMatches = this.severityKeywords.medium.filter(keyword => 
            text.includes(keyword.toLowerCase())
        );
        
        if (mediumMatches.length > 0) {
            score += mediumMatches.length * 5;
            factors.push(`Medium severity keywords: ${mediumMatches.join(', ')}`);
        }

        // Check for low severity keywords
        const lowMatches = this.severityKeywords.low.filter(keyword => 
            text.includes(keyword.toLowerCase())
        );
        
        if (lowMatches.length > 0) {
            score -= lowMatches.length * 10;
            factors.push(`Low severity keywords: ${lowMatches.join(', ')}`);
        }

        // Check for urgency indicators
        const urgencyWords = ['immediately', 'asap', 'urgent', 'emergency', 'critical', 'now'];
        const urgencyMatches = urgencyWords.filter(word => text.includes(word));
        
        if (urgencyMatches.length > 0) {
            score += urgencyMatches.length * 20;
            factors.push(`Urgency indicators: ${urgencyMatches.join(', ')}`);
        }

        // Check for safety-related terms
        const safetyWords = ['dangerous', 'unsafe', 'hazard', 'risk', 'injury', 'accident'];
        const safetyMatches = safetyWords.filter(word => text.includes(word));
        
        if (safetyMatches.length > 0) {
            score += safetyMatches.length * 25;
            factors.push(`Safety concerns: ${safetyMatches.join(', ')}`);
        }

        // Normalize score
        score = Math.max(0, Math.min(100, score));

        return {
            score,
            factors,
            confidence: this.calculateConfidence(factors.length)
        };
    }

    // Analyze images for severity (placeholder for future ML integration)
    async analyzeImageSeverity(images) {
        if (!images || images.length === 0) {
            return { score: 0, factors: [], confidence: 0 };
        }

        // For now, we'll do basic analysis based on image metadata
        // In a real implementation, this would use computer vision APIs
        let score = 0;
        const factors = [];

        // Check number of images (more images might indicate more serious issue)
        if (images.length > 3) {
            score += 10;
            factors.push('Multiple images provided');
        }

        // In a real implementation, you would:
        // 1. Send images to a computer vision service (Google Vision, AWS Rekognition, etc.)
        // 2. Analyze for damage indicators, safety hazards, etc.
        // 3. Return severity score based on visual analysis

        return {
            score,
            factors,
            confidence: 0.3 // Low confidence for basic analysis
        };
    }

    // Combine text and image analysis
    combineAnalysis(textAnalysis, imageAnalysis) {
        const textWeight = 0.8;
        const imageWeight = 0.2;
        
        const combinedScore = (textAnalysis.score * textWeight) + (imageAnalysis.score * imageWeight);
        const combinedConfidence = (textAnalysis.confidence * textWeight) + (imageAnalysis.confidence * imageWeight);
        
        const allFactors = [...textAnalysis.factors, ...imageAnalysis.factors];
        
        return {
            score: Math.round(combinedScore),
            confidence: Math.round(combinedConfidence * 100) / 100,
            factors: allFactors,
            severity: this.getSeverityLevel(combinedScore)
        };
    }

    // Get severity level based on score
    getSeverityLevel(score) {
        if (score >= 80) return 'high';
        if (score >= 50) return 'medium';
        return 'low';
    }

    // Get suggested priority based on score
    getSuggestedPriority(score) {
        if (score >= 75) return 'high';
        if (score >= 40) return 'medium';
        return 'low';
    }

    // Calculate confidence based on number of factors
    calculateConfidence(factorCount) {
        if (factorCount === 0) return 0.3;
        if (factorCount <= 2) return 0.6;
        if (factorCount <= 4) return 0.8;
        return 0.9;
    }

    // Get default analysis when AI fails
    getDefaultAnalysis() {
        return {
            severity: 'medium',
            score: 50,
            confidence: 0.3,
            factors: ['Default analysis - AI service unavailable'],
            suggestedPriority: 'medium'
        };
    }

    // Categorize complaint based on text
    categorizeComplaint(description, subcategory) {
        const text = (description + ' ' + subcategory).toLowerCase();
        const categoryScores = {};

        // Score each category based on keyword matches
        Object.entries(this.categoryKeywords).forEach(([category, keywords]) => {
            const matches = keywords.filter(keyword => text.includes(keyword.toLowerCase()));
            categoryScores[category] = matches.length;
        });

        // Return category with highest score
        const bestCategory = Object.keys(categoryScores).reduce((a, b) => 
            categoryScores[a] > categoryScores[b] ? a : b
        );

        return {
            category: bestCategory,
            confidence: categoryScores[bestCategory] / Math.max(...Object.values(categoryScores)),
            scores: categoryScores
        };
    }

    // Extract location information from text
    extractLocationInfo(text) {
        const locationPatterns = [
            /ward\s+(\d+)/i,
            /near\s+([^,]+)/i,
            /at\s+([^,]+)/i,
            /in\s+([^,]+)/i,
            /opposite\s+([^,]+)/i,
            /beside\s+([^,]+)/i
        ];

        const extractedInfo = {
            ward: null,
            landmarks: [],
            address: null
        };

        // Extract ward number
        const wardMatch = text.match(/ward\s+(\d+)/i);
        if (wardMatch) {
            extractedInfo.ward = wardMatch[1];
        }

        // Extract landmarks and locations
        locationPatterns.forEach(pattern => {
            const matches = text.match(pattern);
            if (matches && matches[1]) {
                extractedInfo.landmarks.push(matches[1].trim());
            }
        });

        return extractedInfo;
    }

    // Predict resolution time based on category and severity
    predictResolutionTime(category, severity, historicalData = {}) {
        const baseTimes = {
            'Public Works': { high: 4, medium: 12, low: 24 },
            'Sanitation & Waste Management': { high: 2, medium: 6, low: 12 },
            'Water Supply & Sewerage': { high: 6, medium: 18, low: 48 },
            'Electricity Board': { high: 2, medium: 8, low: 24 },
            'Public Safety & Parks': { high: 4, medium: 12, low: 36 },
            'Health & Environment': { high: 8, medium: 24, low: 72 }
        };

        const baseTime = baseTimes[category]?.[severity] || 12;
        
        // Adjust based on historical data if available
        if (historicalData[category] && historicalData[category][severity]) {
            const historicalAvg = historicalData[category][severity];
            return Math.round((baseTime + historicalAvg) / 2);
        }

        return baseTime;
    }

    // Generate complaint summary
    generateComplaintSummary(complaint) {
        const summary = {
            keyPoints: [],
            urgency: 'medium',
            estimatedImpact: 'moderate',
            recommendedActions: []
        };

        const text = (complaint.description + ' ' + complaint.subcategory).toLowerCase();

        // Extract key points
        if (text.includes('accident') || text.includes('injury')) {
            summary.keyPoints.push('Safety incident reported');
            summary.urgency = 'high';
            summary.estimatedImpact = 'high';
            summary.recommendedActions.push('Immediate safety assessment required');
        }

        if (text.includes('traffic') || text.includes('road')) {
            summary.keyPoints.push('Traffic/road related issue');
            summary.recommendedActions.push('Traffic management review needed');
        }

        if (text.includes('water') || text.includes('sewer')) {
            summary.keyPoints.push('Water/sewer system issue');
            summary.recommendedActions.push('Utility department notification required');
        }

        if (text.includes('power') || text.includes('electricity')) {
            summary.keyPoints.push('Electrical system issue');
            summary.urgency = 'high';
            summary.recommendedActions.push('Electrical safety inspection required');
        }

        return summary;
    }

    // Batch analyze multiple complaints
    async batchAnalyze(complaints) {
        const results = [];
        
        for (const complaint of complaints) {
            try {
                const analysis = await this.analyzeSeverity(
                    complaint.description,
                    complaint.subcategory,
                    complaint.images
                );
                
                results.push({
                    complaintId: complaint._id,
                    analysis
                });
            } catch (error) {
                console.error(`Error analyzing complaint ${complaint._id}:`, error);
                results.push({
                    complaintId: complaint._id,
                    analysis: this.getDefaultAnalysis(),
                    error: error.message
                });
            }
        }
        
        return results;
    }
}

module.exports = new AIService();
