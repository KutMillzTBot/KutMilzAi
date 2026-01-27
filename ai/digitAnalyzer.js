(function(global){
  // DigitAnalyzer: computes raw and weighted probabilities per digit (0-9)
  function DigitAnalyzer(opts){
    opts = Object.assign({recentWindow:200, momentumWindow:50, outputWindow:100, batchSize:20, batchRotate:true, maxMemory:5000}, opts||{});
    const counts = new Array(10).fill(0);
    const buffer = []; // {digit, ts}
    let batchOffset = 0;

    function addTick(tick){
      if(!tick) return;
      const rawDigit = (typeof tick.digit === 'number')
        ? (tick.digit|0)
        : (Math.floor(Math.abs(Number(tick.price||0))) % 10);
      // defensively clamp into [0,9] so bad upstream data can't corrupt arrays
      const d = Math.max(0, Math.min(9, rawDigit));
      const entry = { digit: d, ts: tick.ts || Date.now(), price: tick.price };
      buffer.push(entry);
      counts[d]++;
      // trim
      while(buffer.length > opts.recentWindow){ const rem = buffer.shift(); counts[rem.digit]--; }
    }

    function compute(){
      // If MarketMemory exists and batchRotate is enabled, pick a rotating batch of digits to analyze
      let sample = null; // will be array of {digit, ts}
      try{
        if(opts.batchRotate && window.MarketMemory && typeof window.MarketMemory.getDigits === 'function'){
          const all = window.MarketMemory.getDigits(opts.maxMemory);
          const total = all.length;
          if(total > 0){
            const numSets = Math.max(1, Math.ceil(total / opts.batchSize));
            const setIndex = batchOffset % numSets;
            const start = setIndex * opts.batchSize;
            let slice = all.slice(start, start + opts.batchSize);
            if(slice.length < opts.batchSize){
              slice = slice.concat(all.slice(0, Math.max(0, opts.batchSize - slice.length)));
            }
            sample = slice;
            batchOffset = (batchOffset + 1) % numSets;
          }
        }
      }catch(e){ sample = null; }

      // fallback to internal buffer if no MarketMemory sample available
      if(!sample || sample.length === 0){ sample = buffer.slice(-opts.batchSize); }

      const n = Math.max(1, sample.length);
      const rawCounts = new Array(10).fill(0);
      for(const s of sample){ rawCounts[s.digit]++; }
      const rawFreq = rawCounts.map(c=> c / n);

      // recentWindow freq (last outputWindow entries from internal buffer)
      const recent = buffer.slice(-opts.outputWindow);
      const recentCounts = new Array(10).fill(0);
      for(const r of recent) recentCounts[r.digit]++;
      const recentFreq = recentCounts.map(c=> c / Math.max(1,recent.length));

      // momentum bias computed over the sample (split in half)
      const momentum = new Array(10).fill(0);
      const mWin = Math.min(opts.momentumWindow, sample.length);
      if(mWin >= 2){
        const slice = sample.slice(-mWin);
        const half = Math.floor(mWin/2);
        const first = slice.slice(0, half);
        const last = slice.slice(half);
        const fCounts = new Array(10).fill(0);
        const lCounts = new Array(10).fill(0);
        first.forEach(x=>fCounts[x.digit]++);
        last.forEach(x=>lCounts[x.digit]++);
        for(let i=0;i<10;i++){
          const f = fCounts[i]/Math.max(1,first.length);
          const l = lCounts[i]/Math.max(1,last.length);
          momentum[i] = l - f;
        }
      }

      // volatility sensitivity: query MarketMemory if present
      let volImpact = 1.0;
      try{
        if(window.MarketMemory && typeof window.MarketMemory.getVolatility === 'function'){
          const vRaw = window.MarketMemory.getVolatility();
          // clamp volatility into [0,1] to avoid pathological scaling
          const v = Math.max(0, Math.min(1, Number(vRaw) || 0));
          volImpact = 1 + v;
        }
      }catch(e){}

      // combine into final probability per digit based on sample
      const probs = new Array(10).fill(0);
      // slightly increase momentum influence and rebalance weights to favor raw+recent
      for(let i=0;i<10;i++){
        const raw = rawFreq[i];
        const rw = (raw * 0.45) + (recentFreq[i] * 0.3) + (Math.max(0, momentum[i]) * 0.25);
        probs[i] = rw * volImpact;
      }

      const sum = probs.reduce((a,b)=>a+b,0) || 1;
      // apply small smoothing then normalize for stable display
      const smooth = probs.map(p => (p + 1e-6) / sum);
      const display = smooth.map(p=> p / smooth.reduce((a,b)=>a+b,0));

      // confidence weight: incorporate sample size, momentum consistency, top-gap and persistence
      const volumeFactor = Math.min(1, n / (opts.batchSize || 20));
      const momentumScore = (momentum.reduce((a,b)=>a+Math.max(0,b),0) / 10) || 0;
      // top gap between best and runner-up
      const sorted = display.map((p,i)=>({p,i})).sort((a,b)=>b.p-a.p);
      const topGap = sorted.length >=2 ? Math.max(0, sorted[0].p - sorted[1].p) : 0;
      // persistence: how often top digit appears in sample
      const topDigit = sorted[0].i;
      const persistence = (rawCounts[topDigit] || 0) / Math.max(1, n);
      const confidence = Math.min(1, volumeFactor * (0.45 + 0.3 * momentumScore + 0.2 * topGap + 0.15 * persistence));

      // threshold support: read global configured threshold if present
      let thresholdDigit = null;
      try{ const t = (typeof window.BOT_DIGIT_THRESHOLD !== 'undefined') ? Number(window.BOT_DIGIT_THRESHOLD) : (opts.thresholdDigit != null ? opts.thresholdDigit : null); if(Number.isFinite(t) && t>=0 && t<=9) thresholdDigit = t; }catch(e){}
      const thresholdProb = (thresholdDigit !== null) ? display[thresholdDigit] : null;

      // emit audit log for alignment with other AI/legacy modules
      try{ if(window.AuditLogger && typeof window.AuditLogger.log === 'function'){
        window.AuditLogger.log({ event:'DIGIT_PREDICTION', ts: Date.now(), probs: display, probsRaw: probs, confidence, sampleSize: n, source: 'DigitAnalyzer', thresholdDigit, thresholdProb });
      }}catch(e){}

      return { rawFreq, recentFreq, momentum, probsRaw: probs, probs: display, confidence, thresholdDigit, thresholdProb };
    }

    return { addTick, compute };
  }

  global.DigitAnalyzer = DigitAnalyzer;
})(window);
