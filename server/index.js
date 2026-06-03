import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { detectTVCupAndHandle } from './tvCupHandleDetector.js';
import { detectTVDoubleBottom } from './tvDoubleBottomDetector.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
/* eslint-env node */
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// NEW ENDPOINT: Accept 1000 candles from frontend
app.post('/api/pattern/analyze-candles', (req, res) => {
  try {
    const candles = req.body.candles;
    const patternType = req.body.patternType || 'CUP_HANDLE';

    if (!candles || !Array.isArray(candles) || candles.length < 50) {
      return res.status(400).json({ success: false, error: 'Need array of at least 50 candles' });
    }

    let pattern;
    if (patternType === 'DOUBLE_BOTTOM') {
      pattern = detectTVDoubleBottom(candles);
    } else {
      pattern = detectTVCupAndHandle(candles);
    }

    // Save calculation to file
    const dbPath = path.join(__dirname, 'pattern-history.json');
    const dbData = { timestamp: new Date().toISOString(), result: pattern };
    fs.writeFileSync(dbPath, JSON.stringify(dbData, null, 2));

    res.json({
      success: true,
      patterns: pattern // The variables are arrays now from the updated detector functions
    });
  } catch (error) {
    console.error('Error in analyze API:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

app.listen(PORT, () => {
  console.log(`Backend API running on http://localhost:${PORT}`);
});
