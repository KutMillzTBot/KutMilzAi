(function(global){
  // ACCU analyzer: uses raw price series to compute directional signals and confidence
  function AccuAnalyzer(opts){
    opts = Object.assign({window:128}, opts||{});
    let series = [];

    function addTick(tick){ if(!tick || typeof tick.price !== 'number') return; series.push({p: Number(tick.price), ts: tick.ts||Date.now()}); while(series.length>opts.window) series.shift(); }

    function compute(){
      const n = series.length;
      if(n<2) return { direction: 'NEUTRAL', score:0, confidence:0 };
      let up=0, down=0, changes=[];
      for(let i=1;i<n;i++){ const d = series[i].p - series[i-1].p; changes.push(d); if(d>0) up++; else if(d<0) down++; }
      const dir = up>down? 'UP': (down>up? 'DOWN':'NEUTRAL');
      const dirConsistency = Math.max(up,down)/Math.max(1, up+down);
      const mean = changes.reduce((a,b)=>a+b,0)/changes.length;
      const variance = changes.reduce((a,b)=>a+Math.pow(b-mean,2),0)/changes.length;
      const std = Math.sqrt(variance);
      const rawScore = dirConsistency * (1/(1+std));
      const confidence = Math.min(1, Math.max(0, rawScore));
      return { direction: dir, score: Number(rawScore.toFixed(4)), confidence };
    }

    return { addTick, compute };
  }

  global.AccuAnalyzer = AccuAnalyzer;
})(window);
