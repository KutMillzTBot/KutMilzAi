(function(global){
  // Generic confidence engine used by multiple analyzers
  function ConfidenceEngine(){
    function evaluate({volume=0, agreement=0, noise=0, consistency=0}){
      // volume: 0..1, agreement: 0..1 (how many models agree), noise: 0..1 (higher = worse), consistency: 0..1
      const v = Math.max(0, Math.min(1, volume));
      const a = Math.max(0, Math.min(1, agreement));
      const n = Math.max(0, Math.min(1, noise));
      const c = Math.max(0, Math.min(1, consistency));

      // base score favors volume + agreement + consistency, penalize noise
      let score = (0.45 * v) + (0.35 * a) + (0.2 * c) - (0.5 * n);
      score = Math.max(0, Math.min(1, score));

      const grade = score < 0.35 ? 'LOW' : (score < 0.7 ? 'MID' : 'HIGH');
      return { score: Number(score.toFixed(3)), grade };
    }

    return { evaluate };
  }

  global.ConfidenceEngine = ConfidenceEngine;
})(window);
