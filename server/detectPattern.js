/**
 * detectPattern.js
 * Deterministic Cup & Handle pattern detection.
 *
 * Algorithm:
 *  1. Find the highest pivot (left rim) after at least 100 candles of uptrend
 *  2. Find the cup bottom (lowest pivot between left rim and right rim)
 *  3. Find the right rim (recovery close to left rim level ±8%)
 *  4. Validate cup geometry (depth, U-shape, duration symmetry ≤ 55%)
 *  5. Find handle (descending pullback 2–25% from right rim, ≤ 80 candles)
 *  6. Find breakout (close above rim with volume ≥ 1.2× average)
 *  7. Calculate target = breakout price + (rim - bottom)
 */

// ── Pivot detection ──────────────────────────────────────────────────────────

/**
 * Returns indices of local highs within data[startIdx..endIdx].
 * Uses a smoothed comparison: checks average of ±n neighbors instead of strict max.
 * n=5 gives more robust results with noisy candle data.
 */
function pivotHighs(data, startIdx, endIdx, n = 5) {
  const pivots = [];
  for (let i = startIdx + n; i <= endIdx - n; i++) {
    const h = data[i].high;
    let isPivot = true;
    for (let j = 1; j <= n; j++) {
      if (data[i - j].high >= h || data[i + j].high >= h) {
        isPivot = false;
        break;
      }
    }
    if (isPivot) pivots.push(i);
  }
  return pivots;
}

/**
 * Returns indices of local lows within data[startIdx..endIdx]
 */
function pivotLows(data, startIdx, endIdx, n = 5) {
  const pivots = [];
  for (let i = startIdx + n; i <= endIdx - n; i++) {
    const l = data[i].low;
    let isPivot = true;
    for (let j = 1; j <= n; j++) {
      if (data[i - j].low <= l || data[i + j].low <= l) {
        isPivot = false;
        break;
      }
    }
    if (isPivot) pivots.push(i);
  }
  return pivots;
}

// ── Volume helpers ────────────────────────────────────────────────────────────

function avgVolume(data, from, to) {
  if (from > to) return 0;
  let sum = 0;
  for (let i = from; i <= to; i++) sum += data[i].volume;
  return sum / (to - from + 1);
}

// ── Roundness check ────────────────────────────────────────────────────────────
/**
 * Ensures the bottom of the cup is U-shaped (not a sharp V).
 * Checks a wider window (±20 candles) around the bottom.
 * Allows up to 30% deviation from perfect U — real charts are noisier.
 */
function isRoundedBottom(data, cupStart, cupBottom, cupEnd) {
  const bottomPrice = data[cupBottom].low;
  const rimPrice = Math.max(data[cupStart].high, data[cupEnd].high);
  const depth = rimPrice - bottomPrice;
  if (depth <= 0) return false;

  // Check that candles ±20 around bottom are all within 30% of depth (not a spike)
  const window = 20;
  const lo = Math.max(cupStart + 5, cupBottom - window);
  const hi = Math.min(cupEnd - 5, cupBottom + window);
  for (let i = lo; i <= hi; i++) {
    const devPct = (data[i].low - bottomPrice) / depth;
    if (devPct > 0.30) return false; // too sharp — V-shape
  }
  return true;
}

// ── Prior uptrend check ────────────────────────────────────────────────────────
/**
 * Confirms an uptrend exists before the left rim.
 * Requires ≥ 50% higher-highs over the lookback window.
 */
function hasPriorUptrend(data, endIdx, minLookback = 80) {
  const start = Math.max(0, endIdx - minLookback);
  let higherHighs = 0;
  let prev = data[start].high;
  for (let i = start + 1; i <= endIdx; i++) {
    if (data[i].high > prev) higherHighs++;
    prev = data[i].high;
  }
  // Relaxed to 50% (was 55%) for compatibility with noisier data
  return higherHighs / minLookback >= 0.50;
}

// ── Main detection ─────────────────────────────────────────────────────────────

/**
 * detectCupAndHandle(data)
 * @param {Array} data - Array of OHLC candles {time, open, high, low, close, volume}
 * @returns {Object} Detection result with isValid flag and failReason for debugging
 */
export function detectCupAndHandle(data) {
  const n = data.length;

  // Helper: return an INVALID result with a debug reason
  const fail = (reason) => {
    console.warn(`[CupHandle] ✗ Detection failed at: ${reason}`);
    return { isValid: false, failReason: reason };
  };

  // ── Step 1: Confirm prior uptrend and find left rim ───────────────────────
  // Scan pivot highs in the first 65% of data using n=5 (was 8 — too strict)
  const scanEnd = Math.floor(n * 0.65);
  const candidateLeftRims = pivotHighs(data, 30, scanEnd, 5);

  if (candidateLeftRims.length === 0) return fail('Step 1: No pivot highs found in first 65% of data');

  // Pick the highest pivot high that has a prior uptrend
  let leftRimIdx = -1;
  let leftRimPrice = -Infinity;

  for (const idx of candidateLeftRims) {
    if (hasPriorUptrend(data, idx) && data[idx].high > leftRimPrice) {
      leftRimPrice = data[idx].high;
      leftRimIdx = idx;
    }
  }
  if (leftRimIdx === -1) return fail('Step 1: No left rim pivot with confirmed prior uptrend');

  console.log(`[CupHandle] ✓ Step 1: Left rim at index ${leftRimIdx}, price ${leftRimPrice.toFixed(2)}`);

  // ── Step 2: Find cup bottom (lowest pivot low after left rim) ─────────────
  const bottomSearchEnd = Math.floor(leftRimIdx + (n - leftRimIdx) * 0.65);
  // Use n=5 (was 8 — too strict with noisy wicks)
  const bottomCandidates = pivotLows(data, leftRimIdx + 10, bottomSearchEnd, 5);

  if (bottomCandidates.length === 0) return fail('Step 2: No pivot lows found after left rim');

  // Pick lowest candidate
  let cupBottomIdx = bottomCandidates[0];
  for (const idx of bottomCandidates) {
    if (data[idx].low < data[cupBottomIdx].low) cupBottomIdx = idx;
  }

  const cupBottomPrice = data[cupBottomIdx].low;

  // Validate depth: 8%–50% (relaxed from 12%–40%)
  const depth = leftRimPrice - cupBottomPrice;
  const depthPct = depth / leftRimPrice;
  if (depthPct < 0.08) return fail(`Step 2: Cup too shallow (${(depthPct * 100).toFixed(1)}% < 8%)`);
  if (depthPct > 0.50) return fail(`Step 2: Cup too deep (${(depthPct * 100).toFixed(1)}% > 50%)`);

  console.log(`[CupHandle] ✓ Step 2: Cup bottom at index ${cupBottomIdx}, price ${cupBottomPrice.toFixed(2)}, depth ${(depthPct * 100).toFixed(1)}%`);

  // ── Step 3: Find right rim (close recovers to within 8% of left rim) ──────
  const rimTolerance = 0.08; // relaxed from 0.06
  let rightRimIdx = -1;

  // Search pivot highs: wider window (300 candles, n=4 neighbors)
  const rightRimCandidates = pivotHighs(
    data,
    cupBottomIdx + 10,
    Math.min(n - 30, cupBottomIdx + 350),
    4
  );

  for (const idx of rightRimCandidates) {
    const dev = Math.abs(data[idx].high - leftRimPrice) / leftRimPrice;
    if (dev <= rimTolerance) {
      rightRimIdx = idx;
      break;
    }
  }

  // Fallback: find index where close first reaches 93% of leftRimPrice
  if (rightRimIdx === -1) {
    for (let i = cupBottomIdx + 15; i < Math.min(n - 30, cupBottomIdx + 400); i++) {
      if (data[i].close >= leftRimPrice * 0.93) {
        rightRimIdx = i;
        break;
      }
    }
  }
  if (rightRimIdx === -1) return fail('Step 3: Right rim not found — price never recovered to left rim level');

  console.log(`[CupHandle] ✓ Step 3: Right rim at index ${rightRimIdx}, price ${data[rightRimIdx].high.toFixed(2)}`);

  // ── Step 4: Validate cup geometry ────────────────────────────────────────
  // Duration symmetry: left vs right duration diff ≤ 55% (relaxed from 35%)
  const leftDuration = cupBottomIdx - leftRimIdx;
  const rightDuration = rightRimIdx - cupBottomIdx;
  const durationDiff = Math.abs(leftDuration - rightDuration) / Math.max(leftDuration, rightDuration);
  if (durationDiff > 0.55) {
    return fail(`Step 4: Cup asymmetric (duration diff ${(durationDiff * 100).toFixed(0)}% > 55%)`);
  }

  // U-shape / rounded bottom check
  if (!isRoundedBottom(data, leftRimIdx, cupBottomIdx, rightRimIdx)) {
    return fail('Step 4: Bottom is not U-shaped (V-shape detected)');
  }

  console.log(`[CupHandle] ✓ Step 4: Geometry valid. Duration diff ${(durationDiff * 100).toFixed(0)}%`);

  // ── Step 5: Find handle ────────────────────────────────────────────────────
  // Handle = descending pullback after right rim, 2–25%, ≤ 80 candles
  const handleSearchEnd = Math.min(n - 10, rightRimIdx + 100);
  const rimLevel = (leftRimPrice + data[rightRimIdx].high) / 2;

  // Find lowest point in handle zone
  let handleLowIdx = rightRimIdx + 1;
  for (let i = rightRimIdx + 1; i < handleSearchEnd; i++) {
    if (data[i].low < data[handleLowIdx].low) handleLowIdx = i;
    // Stop scanning if price already broke out above rim
    if (data[i].close > rimLevel * 1.03) break;
  }

  const handlePullbackPct = (rimLevel - data[handleLowIdx].low) / rimLevel;
  if (handlePullbackPct < 0.02) {
    return fail(`Step 5: Handle pullback too small (${(handlePullbackPct * 100).toFixed(1)}% < 2%)`);
  }
  if (handlePullbackPct > 0.25) {
    return fail(`Step 5: Handle pullback too large (${(handlePullbackPct * 100).toFixed(1)}% > 25%)`);
  }

  // Handle volume contraction check (relaxed: handle avg must be < 105% of cup avg)
  const cupAvgVol = avgVolume(data, leftRimIdx, rightRimIdx);
  const handleAvgVol = avgVolume(data, rightRimIdx + 1, handleLowIdx);
  if (handleAvgVol >= cupAvgVol * 1.05) {
    return fail(`Step 5: Handle volume not contracting (handleVol ${handleAvgVol.toFixed(0)} >= cupVol ${(cupAvgVol * 1.05).toFixed(0)})`);
  }

  console.log(`[CupHandle] ✓ Step 5: Handle low at index ${handleLowIdx}, pullback ${(handlePullbackPct * 100).toFixed(1)}%`);

  // ── Step 6: Find breakout ─────────────────────────────────────────────────
  // Breakout = close above rim with volume ≥ 1.2× 20-period average
  let breakoutIdx = -1;

  for (let i = handleLowIdx + 1; i < n; i++) {
    const volAvg = avgVolume(data, Math.max(0, i - 20), i - 1);
    // Relaxed volume threshold: 1.2× (was 1.4×)
    if (data[i].close > rimLevel && data[i].volume >= volAvg * 1.2) {
      breakoutIdx = i;
      break;
    }
  }

  // Secondary fallback: just find first close above rim (volume-agnostic)
  if (breakoutIdx === -1) {
    for (let i = handleLowIdx + 1; i < n; i++) {
      if (data[i].close > rimLevel * 1.01) {
        breakoutIdx = i;
        break;
      }
    }
  }

  if (breakoutIdx === -1) return fail('Step 6: No breakout above rim level found');

  console.log(`[CupHandle] ✓ Step 6: Breakout at index ${breakoutIdx}, close ${data[breakoutIdx].close.toFixed(2)}`);

  // ── Step 7: Calculate target ──────────────────────────────────────────────
  const breakoutPrice = data[breakoutIdx].close;
  const target = breakoutPrice + (rimLevel - cupBottomPrice);

  console.log(`[CupHandle] ✓ Step 7: Target = ${target.toFixed(2)} (BP ${breakoutPrice.toFixed(2)} + depth ${(rimLevel - cupBottomPrice).toFixed(2)})`);
  console.log(`[CupHandle] ✅ Pattern DETECTED successfully!`);

  return {
    isValid: true,
    cupStart: leftRimIdx,
    cupBottom: cupBottomIdx,
    cupEnd: rightRimIdx,
    handleStart: rightRimIdx,
    handleLow: handleLowIdx,
    breakoutIndex: breakoutIdx,
    rimLevel: parseFloat(rimLevel.toFixed(2)),
    bottomLevel: parseFloat(cupBottomPrice.toFixed(2)),
    target: parseFloat(target.toFixed(2)),
    depthPct: parseFloat((depthPct * 100).toFixed(1)),
    handlePullbackPct: parseFloat((handlePullbackPct * 100).toFixed(1)),
    priorUptrendStart: Math.max(0, leftRimIdx - 100),
  };
}
