(function(global){
  // Minimal digit view that displays percentages for 0-9 and confidence
  function DigitView(containerId){
    const container = (containerId && document.getElementById(containerId)) || createOverlay();
    const list = document.createElement('div'); list.style.display='grid'; list.style.gridTemplateColumns='repeat(5,1fr)'; list.style.gap='6px';
    container.appendChild(list);
    const items = [];
    for(let i=0;i<10;i++){
      const el = document.createElement('div'); el.style.padding='8px'; el.style.background='rgba(0,0,0,0.6)'; el.style.color='#fff'; el.style.borderRadius='6px'; el.style.fontSize='13px'; el.innerText = i+': --'; list.appendChild(el); items.push(el);
    }
    const conf = document.createElement('div'); conf.style.marginTop='8px'; conf.style.color='#fff'; conf.innerText='Confidence: --'; container.appendChild(conf);
    const topLine = document.createElement('div'); topLine.style.marginTop='4px'; topLine.style.color='#e5e7eb'; topLine.style.fontSize='12px'; topLine.innerText='Top digits: --'; container.appendChild(topLine);

    function update(state){
      try{
        const probs = (state && state.digit && state.digit.probs) || null;
        const confidence = (state && state.digit && state.digit.confidence) || (state && state.confidence && state.confidence.score) || 0;
        if(!probs){
          try{ console.debug('[DigitView] update received state without digit.probs', state); }catch(e){}
        }
        if(probs){ 
          const threshold = (state && state.digit && typeof state.digit.thresholdDigit === 'number') ? state.digit.thresholdDigit : ((state && state.threshold && typeof state.threshold === 'number') ? state.threshold : null);
          // update per-digit rows in fixed 0-9 order
          for(let i=0;i<10;i++){ 
            const txt = i+': '+(Math.round((probs[i]||0)*10000)/100)+'%';
            if(threshold === i) items[i].innerText = txt + '  ← THRESH'; else items[i].innerText = txt;
          }
          // build a sorted summary line so the trader can see best digits at a glance
          try{
            const ranked = probs.map((p,i)=>({p: Number(p)||0, i}))
              .sort((a,b)=>b.p-a.p)
              .slice(0,3);
            const summary = ranked.map(r=> `${r.i} (${(r.p*100).toFixed(1)}%)`).join('  ·  ');
            topLine.innerText = ranked.length ? ('Top digits: '+summary) : 'Top digits: --';
          }catch(_){
            topLine.innerText = 'Top digits: --';
          }
        } else {
          topLine.innerText = 'Top digits: --';
        }
        conf.innerText = 'Confidence: '+Math.round(confidence*100)+'%';
      }catch(e){}
    }

    function createOverlay(){ const o = document.createElement('div'); o.id = 'digit-view-overlay'; o.style.position='fixed'; o.style.right='10px'; o.style.top='10px'; o.style.zIndex=2147483646; o.style.padding='10px'; o.style.background='rgba(11,23,40,0.75)'; o.style.borderRadius='8px'; document.body.appendChild(o); return o; }

    return { update };
  }

  global.DigitView = DigitView;
})(window);
