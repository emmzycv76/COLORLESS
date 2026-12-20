/* COLORLESS: durable project + edit-history persistence.
   IndexedDB is the source of truth; localStorage only carries the active project ID. */
(function(){
  function boot(){
    let tries=0;
    const wait=()=>{
      tries++;
      try{
        if(window.COLORLESSStorage && document.getElementById('editorImage') &&
           typeof grid!=='undefined' && typeof history!=='undefined' &&
           typeof future!=='undefined' && typeof crop!=='undefined') return start();
      }catch(e){}
      if(tries<120) setTimeout(wait,100);
    };
    wait();
  }

  async function start(){
    const image=document.getElementById('editorImage');
    let projectId='';
    let restoring=false;
    let saveTimer=null;
    let activePanel='';

    try{projectId=localStorage.getItem('colorlessProjectId')||''}catch(e){}
    if(!projectId || !image.src) return;

    const clone=(v)=>JSON.parse(JSON.stringify(v));
    const getProject=()=>COLORLESSStorage.getProject(projectId);

    // Include the crop selection in every undo/redo checkpoint.
    const baseSnapshot=snapshot;
    snapshot=function(){
      const s=baseSnapshot();
      s.crop=clone(crop);
      return s;
    };
    const baseRestore=restore;
    restore=function(s){
      baseRestore(s);
      if(s && s.crop){
        crop={...crop,...clone(s.crop),drag:null};
        if(crop.active && typeof renderCrop==='function') renderCrop();
      }
    };

    // Keep an in-progress crop selection when switching tools or reopening a project.
    const baseStartCrop=startCrop;
    startCrop=function(){
      const saved=clone(crop);
      baseStartCrop();
      const applySaved=()=>{
        crop={...crop,...saved,active:true,drag:null};
        if(typeof renderCrop==='function')renderCrop();
        scheduleSave(0);
      };
      if(cropImg && !cropImg.complete)cropImg.addEventListener('load',applySaved,{once:true});
      else setTimeout(applySaved,80);
    };

    let historyImagePool=[];
    let historyImageRefs=new Map();
    function packHistory(items){
      return items.map(item=>{
        const state=clone(item);
        const src=state.src||'';
        let ref=historyImageRefs.get(src);
        if(ref===undefined){ref=historyImagePool.length;historyImageRefs.set(src,ref);historyImagePool.push(src)}
        delete state.src;
        state.srcRef=ref;
        return state;
      });
    }
    function unpackHistory(items,pool){
      if(!Array.isArray(items))return [];
      return items.map(item=>{
        const state=clone(item);
        const ref=state.srcRef;
        delete state.srcRef;
        if(Number.isInteger(ref)&&pool[ref]!==undefined)state.src=pool[ref];
        return state;
      }).filter(state=>!!state.src);
    }

    function capture(){
      let palette=[],savedColors=[];
      historyImagePool=[];
      historyImageRefs=new Map();
      try{palette=JSON.parse(localStorage.getItem('colorlessPalette')||'[]')}catch(e){}
      try{savedColors=JSON.parse(localStorage.getItem('colorlessSavedColors')||'[]')}catch(e){}
      try{
        activePanel=Object.keys(panels).find(k=>!panels[k].hidden)||'';
      }catch(e){}
      return {
        src:image.src,
        original:typeof original==='string'&&original?original:image.src,
        filter:image.style.filter||'',
        grid:clone(grid),
        crop:clone(crop),
        activePanel,
        historyPacked:packHistory(history.slice(-20)),
        futurePacked:packHistory(future.slice(-20)),
        historyImages:historyImagePool,
        palette,savedColors
      };
    }

    async function saveNow(){
      if(restoring || !image.src) return false;
      if(window.colorlessSaveStatus)window.colorlessSaveStatus.saving();
      try{
        const existing=await getProject();
        if(!existing) throw new Error('This saved project could not be found');
        const state=capture();
        await COLORLESSStorage.saveProject({...existing,...state,id:projectId,updatedAt:Date.now()});
        try{localStorage.setItem('colorlessImage',state.src)}catch(e){}
        if(window.colorlessSaveStatus)window.colorlessSaveStatus.saved();
        return true;
      }catch(e){
        console.warn('COLORLESS autosave failed',e);
        if(window.colorlessSaveStatus)window.colorlessSaveStatus.failed();
        return false
      }
    }

    function scheduleSave(delay=350){
      if(restoring)return;
      clearTimeout(saveTimer);
      saveTimer=setTimeout(saveNow,delay);
    }

    async function restoreProject(){
      const p=await getProject();
      if(!p)return;
      restoring=true;
      try{
        const waitForImage=(nextSrc)=>new Promise(resolve=>{
          const done=()=>{image.removeEventListener('load',done);image.removeEventListener('error',done);resolve()};
          image.addEventListener('load',done,{once:true});
          image.addEventListener('error',done,{once:true});
          if(nextSrc)image.src=nextSrc;
          if(image.complete&&image.naturalWidth)done();
        });
        if(p.src && p.src!==image.src){
          await waitForImage(p.src);
        }else if(!image.complete||!image.naturalWidth){
          await waitForImage();
        }
        if(p.original) original=p.original;
        if(p.filter!==undefined) image.style.filter=p.filter||'';
        if(p.grid) grid={...grid,...p.grid};
        if(p.crop) crop={...crop,...p.crop,drag:null};
        if(Array.isArray(p.historyPacked)&&p.historyPacked.length){
          history=unpackHistory(p.historyPacked,p.historyImages||[]).slice(-20);
          future=unpackHistory(p.futurePacked||[],p.historyImages||[]).slice(-20);
        }else{
          if(Array.isArray(p.history)&&p.history.length) history=p.history.slice(-20);
          if(Array.isArray(p.future)) future=p.future.slice(-20);
        }
        if(Array.isArray(p.palette))try{localStorage.setItem('colorlessPalette',JSON.stringify(p.palette))}catch(e){}
        if(Array.isArray(p.savedColors)){
          try{localStorage.setItem('colorlessSavedColors',JSON.stringify(p.savedColors))}catch(e){}
          if(typeof renderSaved==='function')renderSaved();
        }
        if(typeof syncGrid==='function')syncGrid();
        if(typeof drawGrid==='function')drawGrid();
        if(typeof updateHistoryButtons==='function')updateHistoryButtons();
        if(p.activePanel){
          // Restore panel visibility without triggering showPanel's tool defaults.
          Object.entries(panels).forEach(([name,panel])=>{panel.hidden=name!==p.activePanel});
          if(p.activePanel==='crop' && typeof startCrop==='function')startCrop();
          // startCrop temporarily hides the grid while preparing its canvas.
          if(p.grid)grid={...grid,...p.grid};
          if(typeof syncGrid==='function')syncGrid();
          if(typeof drawGrid==='function')drawGrid();
        }
        localStorage.setItem('colorlessImage',image.src);
      }catch(e){console.warn('COLORLESS project restore failed',e)}
      finally{restoring=false}
    }

    // History is a timeline: the last history item is the current state.
    // Existing tools call push() before mutating; commitSnapshot() records the result.
    let commitTimer=null;
    const basePush=push;
    push=function(){
      if(!history.length)basePush();
      else future=[];
      if(typeof updateHistoryButtons==='function')updateHistoryButtons();
    };

    function commitSnapshot(){
      if(restoring)return;
      const next=snapshot();
      const previous=history[history.length-1];
      const changed=!previous || previous.src!==next.src ||
        previous.filter!==next.filter ||
        JSON.stringify(previous.grid)!==JSON.stringify(next.grid) ||
        JSON.stringify(previous.crop)!==JSON.stringify(next.crop);
      if(changed){
        history.push(next);
        if(history.length>20)history.shift();
        future=[];
        updateHistoryButtons();
      }
      scheduleSave(120);
    }
    function scheduleCommit(delay=250){
      clearTimeout(commitTimer);
      commitTimer=setTimeout(commitSnapshot,delay);
    }

    // Replace the old redo logic: redo must replay the state after the edit.
    undoBtn.onclick=()=>{
      if(history.length>1){
        future.push(history.pop());
        if(future.length>20)future.shift();
        restore(history[history.length-1]);
        updateHistoryButtons();
        scheduleSave(0);
      }
    };
    redoBtn.onclick=()=>{
      if(future.length){
        const next=future.pop();
        history.push(next);
        restore(next);
        updateHistoryButtons();
        scheduleSave(0);
      }
    };

    const watched='#undoBtn,#redoBtn,[data-tool],#cols,#rows,#gridOpacity,#gridColor,'+
      '#numberGrid,#thirdsGrid,#goldenGrid,#hideGrid,#normalView,#grayView,#valueView,'+
      '#applySimplify,[data-ratio],#centerCrop,#applyCrop,#cancelCrop,#saveColorBtn,#savePaletteBtn';
    document.addEventListener('click',e=>{
      if(e.target.closest&&e.target.closest(watched))scheduleCommit(0);
    });
    document.addEventListener('input',e=>{
      if(e.target.closest&&e.target.closest(watched))scheduleCommit(300);
    });
    document.addEventListener('change',e=>{
      if(e.target.closest&&e.target.closest(watched))scheduleCommit(0);
    });
    document.addEventListener('pointerup',()=>{if(crop.active)scheduleCommit(0)});
    image.addEventListener('load',()=>scheduleCommit(0));
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveNow()});
    window.addEventListener('pagehide',()=>{saveNow()});

    // Save before returning to the project library, including the brand link.
    document.addEventListener('click',async e=>{
      const target=e.target.closest&&e.target.closest('a,button');
      if(!target)return;
      const href=target.getAttribute('href')||'';
      const label=(target.textContent||'').trim().toLowerCase();
      const home=/^(?:\.\/)?index\.html(?:[?#].*)?$/.test(href)||target.dataset.back==='true'||label==='← back'||label==='back';
      if(!home)return;
      e.preventDefault();e.stopImmediatePropagation();
      clearTimeout(saveTimer);
      target.disabled=true;
      const saved=await saveNow();
      if(!saved){
        target.disabled=false;
        alert('COLORLESS could not save your latest changes. Please try again before leaving this project.');
        return;
      }
      location.assign('index.html');
    },true);

    await restoreProject();
    window.COLORLESSProjectSave=saveNow;
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();