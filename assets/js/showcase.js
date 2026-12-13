// CutMint showcase: instant-demo wiring + lazy ambient canvas (skipped on reduced-motion/saveData/2G).
(function(){
  var start=document.getElementById('scStart'), tpl=document.getElementById('scTemplate');
  function toEditor(){var e=document.getElementById('editor'); if(e) e.scrollIntoView({behavior:'smooth'});}
  if(start) start.addEventListener('click',function(){toEditor(); setTimeout(function(){var f=document.getElementById('filePick'); if(f) f.click();},450);});
  if(tpl) tpl.addEventListener('click',function(){toEditor(); setTimeout(function(){var b=document.querySelector('[data-template="shorts"]'); if(b) b.click();},450);});
  var reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  var save=navigator.connection&&(navigator.connection.saveData||/2g/.test(navigator.connection.effectiveType||''));
  if(reduce||save) return;
  function init(){
    var cv=document.querySelector('.showcase canvas.sc-bg'); if(!cv) return;
    var ctx=cv.getContext('2d'), W,H,bars=[],raf=null,t=0;
    function size(){var r=cv.parentElement.getBoundingClientRect();W=cv.width=Math.min(r.width,1400);H=cv.height=r.height;
      bars=[];var n=Math.floor(W/26);for(var i=0;i<n;i++)bars.push(Math.random());}
    size(); addEventListener('resize',size);
    function frame(){t+=0.012;ctx.clearRect(0,0,W,H);
      for(var i=0;i<bars.length;i++){var h=(0.25+0.75*Math.abs(Math.sin(t+i*0.35)))*bars[i]*H*0.55;
        ctx.fillStyle='rgba(0,191,165,'+(0.10+0.20*bars[i])+')';
        ctx.beginPath();ctx.roundRect(i*26+6,H-h,13,h,6);ctx.fill();}
      raf=requestAnimationFrame(frame);}
    var io=new IntersectionObserver(function(es){es.forEach(function(e){
      if(e.isIntersecting&&!raf)frame(); else if(!e.isIntersecting&&raf){cancelAnimationFrame(raf);raf=null;}});});
    io.observe(cv);
  }
  if('requestIdleCallback' in window) requestIdleCallback(init,{timeout:2000}); else setTimeout(init,600);
})();
