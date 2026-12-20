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
        historyPacked:packHistory(history.slice(-15)),
        futurePacked:packHistory(future.slice(-15)),
        historyImages:historyImagePool,
        palette,savedColors
      };
    }

    async function saveNow(){
      if(restoring || !image.src) return false;
      if(window.colorlessSaveStatus)window.colorlessSaveStatus.saving();
      try{
        const existing=await getProject();
        if(!existing) return false;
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
        if(p.src && p.src!==image.src){
          await new Promise(resolve=>{
            const done=()=>resolve();
            image.addEventListener('load',done,{once:true});
            image.src=p.src;
            if(image.complete)resolve();
          });
        }
        if(p.original) original=p.original;
        if(p.filter!==undefined) image.style.filter=p.filter||'';
        if(p.grid) grid={...grid,...p.grid};
        if(p.crop) crop={...crop,...p.crop,drag:null};
        if(Array.isArray(p.historyPacked)&&p.historyPacked.length){
          history=unpackHistory(p.historyPacked,p.historyImages||[]).slice(-40);
          future=unpackHistory(p.futurePacked||[],p.historyImages||[]).slice(-40);
        }else{
          if(Array.isArray(p.history)&&p.history.length) history=p.history.slice(-40);
          if(Array.isArray(p.future)) future=p.future.slice(-40);
        }
        if(Array.isArray(p.palette))try{localStorage.setItem('colorlessPalette',JSON.stringify(p.palette))}catch(e){}
        if(Array.isArray(p.savedColors)){
          try{localStorage.setItem('colorlessSavedColors',JSON.stringify(p.savedColors))}catch(e){}
          if(typeof renderSaved==='function')renderSaved();
        }
        if(typeof syncGrid==='function')syncGrid();
        if(typeof drawGrid==='function')drawGrid();
        if(typeof updateHistoryButtons==='function')updateHistoryButtons();
        if(p.activePanel && typeof showPanel==='function'){
          showPanel(p.activePanel);
          // Crop setup is asynchronous; restore its saved selection after its image loads.
          if(p.activePanel==='crop'){
            const saved=clone(p.crop||crop);
            const applySaved=()=>{
              crop={...crop,...saved,active:true,drag:null};
              if(typeof renderCrop==='function')renderCrop();
            };
            if(cropImg && !cropImg.complete) cropImg.addEventListener('load',applySaved,{once:true});
            else setTimeout(applySaved,80);
          }
        }
        localStorage.setItem('colorlessImage',image.src);
      }catch(e){console.warn('COLORLESS project restore failed',e)}
      finally{restoring=false}
    }

    // Persist a checkpoint after the existing editor has completed each operation.
    const basePush=push;
    push=function(){basePush();scheduleSave(500)};
    ['click','input','change','pointerup','touchend'].forEach(type=>{
      document.addEventListener(type,e=>{
        if(e.target.closest && e.target.closest(
          '#undoBtn,#redoBtn,[data-tool="reset"],#cols,#rows,#gridOpacity,#gridColor,'+
          '#numberGrid,#thirdsGrid,#goldenGrid,#hideGrid,#normalView,#grayView,#valueView,'+
          '#applySimplify,[data-tool],[data-ratio],#centerCrop,#applyCrop,#cancelCrop,#saveColorBtn,#savePaletteBtn'
        )) scheduleSave(450);
      },true);
    });
    document.addEventListener('pointerup',()=>{if(crop.active)scheduleSave(250)},true);
    image.addEventListener('load',()=>scheduleSave(500));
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
      await saveNow();
      location.assign('index.html');
    },true);

    await restoreProject();
    window.COLORLESSProjectSave=saveNow;
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();