import fs from 'fs';
import { detectTVCupAndHandle } from './server/tvCupHandleDetector.js';
import { detectTVDoubleBottom } from './server/tvDoubleBottomDetector.js';
import https from 'https';

https.get('https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=1000', (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    const raw = JSON.parse(data);
    const ohlc = raw.map(d => ({
      time: new Date(d[0]).toISOString().split("T")[0],
      open: parseFloat(d[1]),
      high: parseFloat(d[2]),
      low: parseFloat(d[3]),
      close: parseFloat(d[4]),
      volume: parseFloat(d[5])
    }));
    
    console.log("Data length:", ohlc.length);
    const cupPatterns = detectTVCupAndHandle(ohlc);
    console.log("Cup Patterns found:", cupPatterns.length);
    if (cupPatterns.length > 0) {
       console.log("Cup Pattern 0 geometry:", cupPatterns[0].geometry);
       console.log("Cup Pattern 0 checks:", cupPatterns[0].checks);
       console.log("Cup Pattern 0 isValid:", cupPatterns[0].isValid);
       console.log("Cup Pattern 0 reason:", cupPatterns[0].reason);
    }
    const dbPatterns = detectTVDoubleBottom(ohlc);
    console.log("DB Patterns found:", dbPatterns.length);
  });
});
