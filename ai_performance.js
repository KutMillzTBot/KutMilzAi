(function(){
  // shim: load the existing ai_performance (1).js file if present
  try{
    var src = 'ai_performance (1).js';
    var s = document.createElement('script');
    s.src = src;
    s.onload = function(){ console.info('[ai_performance shim] loaded', src); };
    s.onerror = function(e){ console.warn('[ai_performance shim] failed to load', src, e); };
    document.head.appendChild(s);
  }catch(e){ console.warn('ai_performance shim error', e); }
})();
