// tvDoubleBottomDetector.js
// Geometric algorithm to detect TradingView-style Double Bottom patterns (W-shape)

/**
 * Helper to find local minimums
 */
function pivotLows(data, start, end, leftLen) {
  const lows = [];
  for (let i = start; i <= end; i++) {
    let isLow = true;
    for (let j = 1; j <= leftLen; j++) {
      if (i - j >= 0 && data[i - j].low <= data[i].low) {
        isLow = false;
        break;
      }
      if (i + j < data.length && data[i + j].low < data[i].low) {
        isLow = false;
        break;
      }
    }
    if (isLow) lows.push(i);
  }
  return lows;
}

/**
 * Helper to find local maximums
 */
function pivotHighs(data, start, end, leftLen) {
  const highs = [];
  for (let i = start; i <= end; i++) {
    let isHigh = true;
    for (let j = 1; j <= leftLen; j++) {
      if (i - j >= 0 && data[i - j].high >= data[i].high) {
        isHigh = false;
        break;
      }
      if (i + j < data.length && data[i + j].high > data[i].high) {
        isHigh = false;
        break;
      }
    }
    if (isHigh) highs.push(i);
  }
  return highs;
}

/**
 * Generates an arc (parabola) array of points
 */
function generateArcPoints(data, startIdx, bottomIdx, endIdx, rimPrice) {
  const points = [];
  const bottom = data[bottomIdx].low;
  const leftLen = bottomIdx - startIdx;
  const rightLen = endIdx - bottomIdx;

  for (let i = startIdx; i <= endIdx; i++) {
    let yValue;
    if (i <= bottomIdx) {
      const t = leftLen === 0 ? 0 : (bottomIdx - i) / leftLen;
      yValue = bottom + (rimPrice - bottom) * Math.pow(t, 2);
    } else {
      const t = rightLen === 0 ? 0 : (i - bottomIdx) / rightLen;
      yValue = bottom + (rimPrice - bottom) * Math.pow(t, 2);
    }
    points.push({ time: data[i].time, value: yValue });
  }
  return points;
}

function evaluateDoubleBottom(data, swingHighIdx, n) {

  const result = {
    isValid: false,
    confidence: 0,
    score: 0,
    indices: {
      priorDowntrendStart: -1,
      firstBottom: -1,
      swingHigh: -1,
      secondBottom: -1,
      breakout: -1,
    },
    metrics: {
      neckline: 0,
      lowestBottom: 0,
      target: 0,
      depthPct: 0,
      breakoutPrice: 0,
      quality: "none",
    },
    checks: {
      priorDowntrendValid: false,
      bottomSymmetry: false,
      breakoutValid: false,
    },
    drawings: {
      arcLeft: [],
      arcRight: [],
      necklineLine: [],
    },
    geometry: {},
    reason: "",
  };

  if (n < 60) {
    result.reason = "Not enough data points";
    return result;
  }


  const necklinePrice = data[swingHighIdx].high;
  result.indices.swingHigh = swingHighIdx;
  result.metrics.neckline = parseFloat(necklinePrice.toFixed(2));

  // 2. Find First Bottom (Before Swing High)
  const firstBottoms = pivotLows(data, 10, swingHighIdx - 5, 5);
  if (firstBottoms.length === 0) {
    result.reason = "No First Bottom found";
    return result;
  }
  let firstBottomIdx = firstBottoms[0];
  for (const idx of firstBottoms) {
    if (data[idx].low < data[firstBottomIdx].low) firstBottomIdx = idx;
  }
  const firstBottomPrice = data[firstBottomIdx].low;
  result.indices.firstBottom = firstBottomIdx;

  // 3. Find Prior Downtrend
  let priorDowntrendStartIdx = Math.max(0, firstBottomIdx - 200);
  for (let i = priorDowntrendStartIdx; i < firstBottomIdx; i++) {
    if (data[i].high > data[priorDowntrendStartIdx].high) priorDowntrendStartIdx = i;
  }
  result.indices.priorDowntrendStart = priorDowntrendStartIdx;
  const priorHighPrice = data[priorDowntrendStartIdx].high;
  const downtrendPct = (priorHighPrice - firstBottomPrice) / priorHighPrice;
  result.checks.priorDowntrendValid = downtrendPct >= 0.10; // At least 10% downtrend

  // 4. Find Second Bottom (After Swing High)
  const secondBottomSearchEnd = Math.min(n - 1, swingHighIdx + (swingHighIdx - firstBottomIdx) * 2.5);
  const secondBottoms = pivotLows(data, swingHighIdx + 5, secondBottomSearchEnd, 5);
  if (secondBottoms.length === 0) {
    result.reason = "No Second Bottom found";
    return result;
  }
  let secondBottomIdx = secondBottoms[0];
  let bestBottomDiff = 999;
  for (const idx of secondBottoms) {
    const diff = Math.abs(data[idx].low - firstBottomPrice) / firstBottomPrice;
    if (diff < bestBottomDiff) {
      bestBottomDiff = diff;
      secondBottomIdx = idx;
    }
  }
  const secondBottomPrice = data[secondBottomIdx].low;
  result.indices.secondBottom = secondBottomIdx;

  // Symmetry check: The two bottoms should be within 20% of each other (crypto tolerance)
  if (bestBottomDiff > 0.20) {
    result.reason = "Bottom prices deviate more than 20% from each other";
    return result;
  }

  result.checks.bottomSymmetry = true;

  const deviationPct = bestBottomDiff * 100;
  if (deviationPct <= 5) {
    result.metrics.quality = "perfect";
  } else if (deviationPct <= 10) {
    result.metrics.quality = "strong";
  } else if (deviationPct <= 15) {
    result.metrics.quality = "acceptable";
  } else if (deviationPct <= 20) {
    result.metrics.quality = "weak";
  }

  // 5. Calculate Metrics
  const lowestBottom = Math.min(firstBottomPrice, secondBottomPrice);
  result.metrics.lowestBottom = parseFloat(lowestBottom.toFixed(2));
  
  const depth = necklinePrice - lowestBottom;
  const depthPct = depth / necklinePrice;
  result.metrics.depthPct = parseFloat((depthPct * 100).toFixed(1));

  result.metrics.target = parseFloat((necklinePrice + depth).toFixed(2));

  // 6. Breakout Check
  let breakoutIdx = -1;
  for (let i = secondBottomIdx + 1; i < n; i++) {
    if (data[i].close > necklinePrice) {
      breakoutIdx = i;
      break;
    }
  }
  if (breakoutIdx !== -1) {
    result.indices.breakout = breakoutIdx;
    result.metrics.breakoutPrice = parseFloat(data[breakoutIdx].close.toFixed(2));
    result.checks.breakoutValid = true;
  }

  // Generate Drawings
  // Arc 1: From left side of first bottom to swing high
  const arcLeftStart = Math.max(firstBottomIdx - (swingHighIdx - firstBottomIdx), priorDowntrendStartIdx);
  result.drawings.arcLeft = generateArcPoints(data, arcLeftStart, firstBottomIdx, swingHighIdx, necklinePrice);
  
  // Arc 2: From swing high to second bottom to right side
  let arcRightEnd = breakoutIdx !== -1 ? breakoutIdx : Math.min(n - 1, secondBottomIdx + (secondBottomIdx - swingHighIdx));
  result.drawings.arcRight = generateArcPoints(data, swingHighIdx, secondBottomIdx, arcRightEnd, necklinePrice);

  result.drawings.necklineLine = [
    { time: data[arcLeftStart].time, value: necklinePrice },
    { time: data[Math.min(n - 1, arcRightEnd + 20)].time, value: necklinePrice }
  ];

  // Scoring
  let passed = 0;
  let total = 3;
  if (result.checks.priorDowntrendValid) passed++;
  if (result.checks.bottomSymmetry) passed++;
  if (result.checks.breakoutValid) passed++;

  result.confidence = parseFloat((passed / total).toFixed(2));
  result.score = Math.round(result.confidence * 100);

  result.geometry.symmetryStatus = result.checks.bottomSymmetry ? "Symmetrical Bottoms" : "Asymmetrical Bottoms";
  
  result.isValid = result.checks.priorDowntrendValid && result.checks.bottomSymmetry;
  
  if (result.isValid && !result.checks.breakoutValid) {
    result.reason = "Double Bottom Forming (Awaiting Breakout)";
  } else if (result.isValid) {
    result.reason = "Double Bottom successfully detected";
  } else {
    result.reason = "Invalid geometric structure";
  }

  return result;
}




export function detectTVDoubleBottom(data) {
  const n = data.length;
  // We expect the neckline to be somewhere in the middle of the data
  const swingHighSearchStart = 20;
  const swingHighSearchEnd = n - 20;
  const highs = pivotHighs(data, swingHighSearchStart, swingHighSearchEnd, 10);
  
  if (highs.length === 0) {
    return [];
  }
  
  let validPatterns = [];
  
  for (const shIdx of highs) {
    const res = evaluateDoubleBottom(data, shIdx, n);
    if (res && res.isValid) {
      validPatterns.push(res);
    }
  }
  
  // Overlap filtering: if first bottoms are within 30 candles of each other, keep the one with higher score
  let filtered = [];
  for (const p of validPatterns) {
    let overlapIdx = filtered.findIndex(f => Math.abs(f.indices.firstBottom - p.indices.firstBottom) < 30);
    if (overlapIdx !== -1) {
      const existing = filtered[overlapIdx];
      const p1Breakout = p.checks.breakoutValid ? 1 : 0;
      const p2Breakout = existing.checks.breakoutValid ? 1 : 0;
      
      if (p1Breakout > p2Breakout) {
        filtered[overlapIdx] = p;
      } else if (p1Breakout === p2Breakout) {
        if (p.score > existing.score) {
          filtered[overlapIdx] = p;
        } else if (p.score === existing.score && p.metrics.depthPct > existing.metrics.depthPct) {
          filtered[overlapIdx] = p;
        }
      }
    } else {
      filtered.push(p);
    }
  }
  
  // Sort by firstBottom time ascending
  filtered.sort((a, b) => a.indices.firstBottom - b.indices.firstBottom);
  
  return filtered;
}
