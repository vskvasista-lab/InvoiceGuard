import './supplied.css';
import {api,post,samples} from './core.jsx';

    (function () {
      'use strict';

      function notify(msg, tone = 'lime') {
        const stack = document.getElementById('toastStack');
        if (!stack) return;
        const toneMap = {
          lime: 'border-lime-400/40 bg-slate-900/95 text-lime-200',
          amber: 'border-amber-400/40 bg-slate-900/95 text-amber-200',
          info: 'border-slate-600/70 bg-slate-900/95 text-slate-200'
        };
        const el = document.createElement('div');
        el.className = `pointer-events-auto rounded-xl border px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md transition-all duration-300 ${toneMap[tone] || toneMap.lime}`;
        el.textContent = msg;
        stack.appendChild(el);
        setTimeout(() => {
          el.style.opacity = '0';
          setTimeout(() => el.remove(), 280);
        }, 2800);
      }

      // Mobile Sidebar
      const navSidebar = document.getElementById('navSidebar');
      const mobileOverlay = document.getElementById('mobileOverlay');
      const mobileNavBtn = document.getElementById('mobileNavBtn');
      const navOpenSvg = document.getElementById('navOpenSvg');
      const navCloseSvg = document.getElementById('navCloseSvg');

      function toggleDrawer(open) {
        if (!navSidebar || !mobileOverlay) return;
        navSidebar.classList.toggle('-translate-x-full', !open);
        mobileOverlay.classList.toggle('hidden', !open);
        navOpenSvg?.classList.toggle('hidden', open);
        navCloseSvg?.classList.toggle('hidden', !open);
      }

      mobileNavBtn?.addEventListener('click', () => {
        const closed = navSidebar?.classList.contains('-translate-x-full');
        toggleDrawer(Boolean(closed));
      });
      mobileOverlay?.addEventListener('click', () => toggleDrawer(false));

      const destinations=['/','/history','/investigate','/guide'];
      document.querySelectorAll('.side-link').forEach((button,i)=>button.addEventListener('click',()=>location.assign(destinations[i])));

      // Whole-Page Background Texture Switcher & Pause
      const pageShell = document.getElementById('pageShell');
      const modeBtns = Array.from(document.querySelectorAll('.bg-mode-btn'));
      const pauseTextureBtn = document.getElementById('pauseTextureBtn');
      const grainOverlay = document.getElementById('grainOverlay');
      let paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      pageShell.classList.toggle('texture-paused',paused);

      modeBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const mode = btn.getAttribute('data-mode') || 'mesh';
          pageShell?.classList.remove('texture-mode-mesh', 'texture-mode-scanlines', 'texture-mode-crosshatch');
          pageShell?.classList.add(`texture-mode-${mode}`);
          modeBtns.forEach((b) => {
            b.className = 'bg-mode-btn rounded-lg px-2.5 py-1.5 font-medium text-slate-400 transition hover:text-slate-200';
          });
          btn.className = 'bg-mode-btn rounded-lg bg-lime-400/20 px-2.5 py-1.5 font-semibold text-lime-300 transition';
          notify(`Background texture: ${mode}`, 'lime');
        });
      });

      pauseTextureBtn?.addEventListener('click', () => {
        paused = !paused;
        pageShell?.classList.toggle('texture-paused', paused);
        if (grainOverlay) grainOverlay.style.opacity = paused ? '0' : '0.03';
        pauseTextureBtn.textContent = paused ? '▶' : 'II';
        notify(paused ? 'Background paused' : 'Background resumed', 'info');
      });

      // Workspace Switcher & File Input
      document.getElementById('cycleWorkspaceBtn').onclick=()=>location.assign('/investigate');
      let selectedFile=null;
      const invoiceFileInput = document.getElementById('invoiceFileInput');
      const invoiceDropzone = document.getElementById('invoiceDropzone');

      function applyUploadedFile(file) {
        if (!file || running) return;
        selectionChanged();
        choose.value='';
        choose.disabled=false;
        selectedFile=null;
        sessionStorage.removeItem('ig.invoice');
        selectionReady=false;
        setText('invoiceFileTitle', file.name);
        if (!file.name.toLowerCase().endsWith('.csv') || file.size>65536 || !sessionStorage.getItem('ig.token')) {
          status.textContent=sessionStorage.getItem('ig.token')?'Choose a CSV up to 64 KiB.':'Sign in and choose the CSV again.';
          setText('fileSizeBadge','Upload pending');
          signIn.hidden=!!sessionStorage.getItem('ig.token');
          return;
        }
        selectedFile=file;
        status.textContent='Ready to check '+file.name;
        const titleEl = document.getElementById('invoiceFileTitle');
        const extEl = document.getElementById('invoiceExtBadge');
        const sizeEl = document.getElementById('fileSizeBadge');
        const ext = (file.name.split('.').pop() || 'CSV').toUpperCase();
        const kb = Math.max(1, Math.round(file.size / 1024));
        if (titleEl) titleEl.textContent = file.name;
        if (extEl) extEl.textContent = ext.slice(0, 4);
        if (sizeEl) sizeEl.textContent = `${kb} KB · Loaded just now`;
        notify(`Loaded ${file.name}`, 'lime');
      }

      document.getElementById('selectFileBtn')?.addEventListener('click', () => invoiceFileInput?.click());
      invoiceFileInput?.addEventListener('change', (e) => {
        const file = e.target?.files?.[0];
        if (file) applyUploadedFile(file);
      });

      invoiceDropzone?.addEventListener('dragover', (e) => {
        e.preventDefault();
        invoiceDropzone.classList.add('drag-active');
      });
      invoiceDropzone?.addEventListener('dragleave', () => {
        invoiceDropzone.classList.remove('drag-active');
      });
      invoiceDropzone?.addEventListener('drop', (e) => {
        e.preventDefault();
        invoiceDropzone.classList.remove('drag-active');
        const file = e.dataTransfer?.files?.[0];
        if (file) applyUploadedFile(file);
      });

      let running=false;
      let requestId;
      let previousPayload;
      let liveRun=null;
      let resumeId=null;
      let selectionReady=false;
      const byId=id=>document.getElementById(id);
      const setText=(id,value)=>{byId(id).textContent=value;};
      const choose=byId('uploadedInvoice');
      byId('goalField').value=sessionStorage.getItem('ig.goal') || byId('goalField').value;
      const signIn=byId('inlineSignIn');
      const status=byId('pipelineStatusLine');
      status.setAttribute('aria-live','polite');
      function showStages(run){
        const events=run?.events || [];
        const agents=['intake','investigation','verification'];
        document.querySelectorAll('.pipeline-stage').forEach((card,i)=>{
          const agent=agents[i];
          const last=events.filter(e=>e.agent===agent).at(-1);
          const active=run?.status==='running' && !!last && last.type!=='handoff' && last.type!=='stopped';
          const complete=last?.type==='handoff';
          card.classList.toggle('is-running',active);
          card.classList.toggle('is-complete',complete);
          card.querySelector('.stage-timing').textContent=complete?'Complete':active?'Working':last?'Stopped':run && run.status!=='running'?'Not run':'Waiting';
          card.querySelector('.stage-subtext').textContent=last?.payload?.message || last?.payload?.name || agent+' agent';
          card.querySelector('.stage-progress-fill').style.transform='scaleX('+(complete?1:active?0.5:0)+')';
          byId('stageArrow'+(i+1))?.classList.toggle('is-active',active);
        });
      }
      function resetPanels(){
        showStages(null);
        setText('reviewHeadline','Checking invoice');setText('reviewBadgeText','Pending');
        for(const id of ['reviewSubtext','reviewFormulaBadge','reviewAmountBadge','reviewStatusNote','reviewRecommendationText','recordsDeltaBadge','heroExposureVal'])setText(id,'');
        for(const id of ['valBilled','valReceived','docInvLabel','docPoLabel','docGrnLabel'])setText(id,'—');
        for(const id of ['barBilled','barReceived'])byId(id).style.width='0';
        setText('receiptRatio','—');
        setText('chartStreamLabel','Awaiting invoice check');
        setText('varianceRows','');
        setText('panelBars','Awaiting invoice check');
        byId('invoiceFindings').replaceChildren();
        setText('studioDescription','Results appear here when you check the selected invoice.');
        byId('auditDrawer').querySelector('.drawer-inner').replaceChildren();
        for(const b of document.querySelectorAll('.doc-inspector-btn,#openGrnShortcut,#flagBtn,#acceptBtn'))b.disabled=true;
      }
      function renderRun(run){
        liveRun=run;showStages(run);
        setText('studioMode','3-Way Invoice Reconciliation');
        setText('studioDescription','Investigation for '+run.invoice_id+'. Open activity to inspect its saved plan and tool trace.');

        status.textContent=run.invoice_id+' · '+run.status.replaceAll('_',' ');
        const calc=run.snapshot?.calculation;
        if(calc){
          renderResult(run);
          for(const b of document.querySelectorAll('.doc-inspector-btn,#openGrnShortcut')){
            const table={inv:'invoices',po:'purchase_orders',grn:'delivery_records'}[b.dataset.docKey || 'grn'];
            b.disabled=!calc.evidenceIds.some(k=>k.startsWith(table+'/') && run.snapshot.evidence[k]);
          }
        }else{
          setText('reviewHeadline',run.status==='running'?'Investigation in progress':run.status.replaceAll('_',' '));
          setText('reviewSubtext',run.message || 'Waiting for verified evidence.');
          setText('reviewBadgeText',run.status.replaceAll('_',' '));
        }
        const reviewable=run.status==='awaiting_review' && !run.decision;
        byId('acceptBtn').disabled=!reviewable;byId('flagBtn').disabled=!reviewable;
        const audit=byId('auditDrawer').querySelector('.drawer-inner');
        const log=document.createElement('pre');log.className='whitespace-pre-wrap break-words p-5 text-xs text-slate-300';
        log.textContent=JSON.stringify({plan:run.snapshot.plan,findings:run.snapshot.findings,verification:run.snapshot.feedback,events:run.events},null,2);
        audit.replaceChildren(log);
      }
      async function watchRun(id){
        resumeId=id;
        for(;;){
          const run=await api('/runs/'+id);
          renderRun(run);
          if(run.status!=='running'){resumeId=null;requestId=null;break;}
          await new Promise(resolve=>setTimeout(resolve,750));
        }
      }
      async function startLiveCheck() {
        if(running)return;
        const goal=document.getElementById('goalField').value.trim();
        if(goal.length<5 || goal.length>1000){notify('Enter a goal between 5 and 1000 characters.','amber');return;}
        sessionStorage.setItem('ig.goal',goal);

        if(!sessionStorage.getItem('ig.token')) {
          signIn.hidden=false;status.textContent='Sign in to start an investigation.';signIn.focus();return;
        }
        if((!selectedFile || selectionReady) && !choose.value){status.textContent='Choose an invoice or upload a CSV.';choose.focus();return;}
        running=true;choose.disabled=true;
        const button=document.getElementById('startCheckText');
        button.textContent='Checking…';
        byId('startCheckBtn').disabled=true;byId('replayCheckBtn').disabled=true;
        signIn.hidden=true;
        if(!resumeId){liveRun=null;resetPanels();}
        status.textContent='Starting investigation…';
        byId('step2-title').scrollIntoView({behavior:'smooth',block:'center'});
        try {
          if(resumeId){await watchRun(resumeId);return;}
          let invoiceId=choose.value;
          if(selectedFile){
            if(!selectionReady){
              // Downloadable sample CSVs reference the seeded order and delivery records.
              await post('/samples');
              const upload=await post('/uploads',{csv:await selectedFile.text()});
              for(const id of upload.ids)addInvoiceOption(id);
              choose.value=upload.ids.length===1?upload.ids[0]:'';
              selectionReady=true;
              if(upload.ids.length>1){status.textContent='Choose an uploaded invoice and click Check invoice.';setText('reviewHeadline','Choose an invoice');choose.focus();return;}
            }
            invoiceId=choose.value;
          }else if(samples.some(sample=>sample.id===invoiceId)) {
            await post('/samples');
          }

          sessionStorage.setItem('ig.invoice',invoiceId);
          const payload={invoiceId,goal};
          if(!requestId || JSON.stringify(payload)!==previousPayload){previousPayload=JSON.stringify(payload);requestId=crypto.randomUUID();}
          const run=await post('/runs',{...payload,requestId});
          await watchRun(run.id);
        }catch(e){status.textContent=e.message;setText('reviewHeadline','Check interrupted');setText('reviewSubtext',e.message);notify(e.message,'amber');}
        finally{running=false;choose.disabled=false;button.textContent=resumeId?'Resume check':'Check invoice';byId('startCheckBtn').disabled=false;byId('replayCheckBtn').disabled=false;}
      }
      window.addEventListener('ig:expired',()=>{sessionStorage.removeItem('ig.token');sessionStorage.removeItem('ig.email');signIn.hidden=false;signIn.focus()});
      for(const id of ['startCheckBtn','replayCheckBtn'])document.getElementById(id).onclick=startLiveCheck;
      async function decide(action){
        if(liveRun?.status!=='awaiting_review' || liveRun.decision){notify('Run an invoice check before recording a decision.','info');return;}
        const id=liveRun.id;
        const note=action==='clarify'?window.prompt('What needs clarification?')?.trim():'';
        if(action==='clarify' && !note)return;
        try{
          byId('flagBtn').disabled=true;byId('acceptBtn').disabled=true;
          await post('/runs/'+id+'/review',{action,note});
          const updated=await api('/runs/'+id);
          if(liveRun?.id===id)renderRun(updated);
        }catch(e){if(liveRun?.id===id)renderRun(liveRun);notify(e.message,'amber');}
      }
      byId('flagBtn').onclick=()=>decide('clarify');
      byId('acceptBtn').onclick=()=>decide('approve');

      // Document Modal
      const docModal = document.getElementById('docModal');
      const docsMap = {};

      function showDocModal(key) {
        const item = docsMap[key];
        if(!item)return;
        const tag = document.getElementById('docModalTag');
        const title = document.getElementById('docModalTitle');
        const content = document.getElementById('docModalContent');
        if (tag) tag.textContent = item.tag;
        if (title) title.textContent = item.title;
        if (content) content.innerHTML = item.body;
        docModal?.classList.remove('hidden');
        docModal?.classList.add('flex');
      }

      function hideDocModal() {
        docModal?.classList.add('hidden');
        docModal?.classList.remove('flex');
      }

      document.querySelectorAll('.doc-inspector-btn').forEach((btn) => {
        btn.addEventListener('click', () => showDocModal(btn.getAttribute('data-doc-key') || 'inv'));
      });
      document.getElementById('openGrnShortcut')?.addEventListener('click', () => showDocModal('grn'));
      document.getElementById('closeDocModal')?.addEventListener('click', hideDocModal);
      document.getElementById('doneDocModal')?.addEventListener('click', hideDocModal);
      docModal?.addEventListener('click', (e) => {
        if (e.target === docModal) hideDocModal();
      });

      // Graph Tabs & Readout
      const tabWave = document.getElementById('tabWave');
      const tabBars = document.getElementById('tabBars');
      const panelWave = document.getElementById('panelWave');
      const panelBars = document.getElementById('panelBars');

      tabWave?.addEventListener('click', () => {
        panelWave?.classList.remove('hidden');
        panelBars?.classList.add('hidden');
        if (tabWave) tabWave.className = 'rounded-lg bg-lime-400/20 px-3 py-1 font-semibold text-lime-300 transition';
        if (tabBars) tabBars.className = 'rounded-lg px-3 py-1 font-medium text-slate-400 transition hover:text-slate-200';
      });

      tabBars?.addEventListener('click', () => {
        panelBars?.classList.remove('hidden');
        panelWave?.classList.add('hidden');
        if (tabBars) tabBars.className = 'rounded-lg bg-lime-400/20 px-3 py-1 font-semibold text-lime-300 transition';
        if (tabWave) tabWave.className = 'rounded-lg px-3 py-1 font-medium text-slate-400 transition hover:text-slate-200';
      });

      // Audit Drawer
      const auditToggleBtn = document.getElementById('auditToggleBtn');
      const auditDrawer = document.getElementById('auditDrawer');
      const auditArrowSvg = document.getElementById('auditArrowSvg');

      function setAuditOpen(open) {
        if (!auditToggleBtn || !auditDrawer || !auditArrowSvg) return;
        auditToggleBtn.setAttribute('aria-expanded', String(open));
        auditDrawer.classList.toggle('open', open);
        auditArrowSvg.classList.toggle('rotate-180', open);
      }

      auditToggleBtn?.addEventListener('click', () => {
        const isOpen = auditToggleBtn.getAttribute('aria-expanded') === 'true';
        setAuditOpen(!isOpen);
      });

      document.getElementById('jumpToAuditBtn')?.addEventListener('click', () => {
        setAuditOpen(true);
        auditToggleBtn?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });

      // Animate Records Bars & Values on Hover + Initial Load
      const barBilledEl = document.getElementById('barBilled');
      const barReceivedEl = document.getElementById('barReceived');
      const valBilledEl = document.getElementById('valBilled');
      const valReceivedEl = document.getElementById('valReceived');
      function animateRecordsBars(billed, delivered) {
        const maximum=Math.max(1,billed,delivered ?? 0);
        valBilledEl.textContent=String(billed);
        valReceivedEl.textContent=delivered===null?'Unknown':String(delivered);
        barBilledEl.style.width=(100*billed/maximum)+'%';
        barReceivedEl.style.width=(100*(delivered ?? 0)/maximum)+'%';
      }

      function fmtInr(paise) {
        if (paise === null || paise === undefined) return 'Unknown';
        return '₹' + (paise / 100).toLocaleString('en-IN',{maximumFractionDigits:2});
      }

      function escHtml(s) {
        return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      }

      function renderResult(latest){
          const calc = latest.snapshot?.calculation;
          const ev = latest.snapshot?.evidence || {};

          if (calc) {
            const billed = calc.billed;
            const delivered = calc.delivered ?? null;
            setText('receiptRatio',delivered===null?'Unknown':Math.round(delivered/billed*1000)/10+'%');
            setText('chartStreamLabel',latest.invoice_id);
            const components=[['Excess quantity',calc.excessQuantityPaise],['Price variance',calc.priceVariancePaise]];
            byId('varianceRows').replaceChildren(...components.map(([label,amount])=>{
              const row=document.createElement('p');
              row.textContent=label+' · '+fmtInr(amount);
              return row;
            }));
            byId('panelBars').replaceChildren(...[['Billed',billed],['Received',delivered]].map(([label,value])=>{
              const row=document.createElement('div');
              row.textContent=label+' · '+(value ?? 'Unknown');
              if(value!==null){
                const bar=document.createElement('div');
                bar.className='mt-1 h-2 rounded bg-lime-400/70';
                bar.style.width=(100*value/Math.max(1,billed,delivered ?? 0))+'%';
                row.append(bar);
              }
              return row;
            }));
            const findings=calc.findings.map(f=>f.kind.replaceAll('_',' '));
            byId('invoiceFindings').replaceChildren(...(findings.length?findings:['No exceptions found']).map(label=>{
              const item=document.createElement('li');
              item.textContent=label;
              return item;
            }));

            const exposureText = calc.amountPaise === null ? 'Undetermined' : fmtInr(calc.amountPaise);
            const heroExp = document.getElementById('heroExposureVal');
            if (heroExp) heroExp.textContent = exposureText;

            const badge = document.getElementById('reviewBadgeText');
            const headline = document.getElementById('reviewHeadline');
            const subtext = document.getElementById('reviewSubtext');
            const amountBadge = document.getElementById('reviewAmountBadge');
            const formulaBadge = document.getElementById('reviewFormulaBadge');
            const recText = document.getElementById('reviewRecommendationText');
            const statusNote = document.getElementById('reviewStatusNote');

            const kinds = (calc.findings || []).map(f => f.kind);
            if (badge) {
              badge.textContent = latest.decision ? `Reviewed · ${latest.decision.action}` : latest.status === 'awaiting_review' ? 'Needs your review' : latest.status === 'needs_clarification' ? 'Needs clarification' : latest.status;
            }
            if (headline) {
              if (!kinds.length) headline.textContent = `${latest.invoice_id} passed the reconciliation checks.`;
              else if (kinds.includes('missing_delivery')) headline.textContent = `${latest.invoice_id} is missing delivery proof.`;
              else if (kinds.includes('possible_duplicate')) headline.textContent = `${latest.invoice_id} flagged as possible duplicate.`;
              else if (kinds.includes('quantity_mismatch') && delivered !== null && billed > delivered) headline.textContent = `${billed - delivered} units need clarification.`;
              else headline.textContent = `${latest.invoice_id} has ${kinds.length} exception(s).`;
            }
            if (subtext) {
              subtext.innerHTML = delivered === null
                ? `The invoice bills <span class="font-semibold text-slate-200">${billed} units</span>. No verified delivery record was found.`
                : `The invoice bills <span class="font-semibold text-slate-200">${billed} units</span>. Your delivery record confirms <span class="font-semibold text-slate-200">${delivered}</span>.`;
            }
            if (amountBadge) amountBadge.textContent = calc.amountPaise === null ? 'Undetermined exposure' : `${fmtInr(calc.amountPaise)} to review`;
            if (formulaBadge) {
              formulaBadge.textContent = calc.clarification || !calc.excessQuantityPaise || calc.priceVariancePaise ? '' : delivered === null
                ? `${billed} units × ${fmtInr(calc.billedUnitPaise)}`
                : `(${billed} − ${delivered}) × ${fmtInr(calc.billedUnitPaise)}`;
            }
            if (recText) recText.textContent = '→ ' + (latest.message || 'Open the investigation for full verification details.');
            if (statusNote) statusNote.textContent = `Live result from ${latest.invoice_id}` + (latest.decision ? ` · Decision: ${latest.decision.action}` : '');

            const deltaBadge = document.getElementById('recordsDeltaBadge');
            if (deltaBadge) deltaBadge.textContent = delivered === null ? 'DELTA: ?' : `DELTA: ${delivered - billed}`;

            const invEntry = Object.entries(ev).find(([k]) => k==='invoices/'+latest.invoice_id);
            const poEntry = Object.entries(ev).find(([k]) => k.startsWith('purchase_orders/'));
            const receipts = Object.entries(ev).filter(([k]) => k.startsWith('delivery_records/') && calc.evidenceIds.includes(k)).map(([,row])=>row);

            const invLabel = document.getElementById('docInvLabel');
            const poLabel = document.getElementById('docPoLabel');
            const grnLabel = document.getElementById('docGrnLabel');
            if (invLabel && invEntry) invLabel.textContent = invEntry[1].id;
            if (poLabel && poEntry) poLabel.textContent = poEntry[1].id;
            if (grnLabel) grnLabel.textContent = receipts.length ? receipts.map(row=>row.id).join(', ') : 'Unavailable';

            if (invEntry) {
              const r = invEntry[1];
              docsMap.inv = { tag: 'INVOICE', title: `Invoice · ${escHtml(r.id)}`, body: `<div class="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"><div>Item: ${escHtml(r.item)}</div><div>Billed Qty: <span class="text-lime-300">${r.quantity} units @ ${fmtInr(r.unit_paise)}</span></div><div>Total: ${fmtInr(r.quantity * r.unit_paise)}</div></div>` };
            }
            if (poEntry) {
              const r = poEntry[1];
              docsMap.po = { tag: 'PURCHASE ORDER', title: `Order · ${escHtml(r.id)}`, body: `<div class="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"><div>Item: ${escHtml(r.item)}</div><div>Authorized Qty: ${r.quantity} units @ ${fmtInr(r.unit_paise)}</div><div>Cap: ${fmtInr(r.quantity * r.unit_paise)}</div></div>` };
            }
            docsMap.grn = {tag:'DELIVERY NOTE',title:'Delivery records',body:receipts.map(row=>
              '<p>'+escHtml(row.id)+' · '+escHtml(row.item)+' · '+row.quantity+' units</p>').join('')};

            animateRecordsBars(billed, delivered);
          }

      }

      function selectionChanged(){
        liveRun=null;resumeId=null;requestId=null;
        resetPanels();
        setText('reviewHeadline','Awaiting invoice check');
        setText('reviewBadgeText','Ready');
        setText('pipelineStatusLine','Choose Check invoice to start.');
        setText('startCheckText','Check invoice');
      }
      const saved=sessionStorage.getItem('ig.invoice');
      choose.replaceChildren(...samples.map(sample=>new Option(sample.id+' · '+sample.title,sample.id)));
      if(saved && !samples.some(sample=>sample.id===saved))choose.add(new Option(saved,saved));
      choose.value=saved || '';
      choose.prepend(new Option('Select an invoice',''));
      choose.value=saved || '';
      function addInvoiceOption(id){
        if(!Array.from(choose.options).some(option=>option.value===id))choose.add(new Option(id,id));
      }
      function displaySelection(){
        selectionChanged();
        setText('invoiceFileTitle',choose.value || 'Choose a CSV or invoice');
        setText('fileSizeBadge',selectedFile?selectedFile.name:samples.some(sample=>sample.id===choose.value)?'Sample invoice · INR':'Workspace · INR');
        if(choose.value)sessionStorage.setItem('ig.invoice',choose.value);
        else sessionStorage.removeItem('ig.invoice');
      }
      choose.addEventListener('change',()=>{
        selectedFile=null;selectionReady=false;invoiceFileInput.value='';
        displaySelection();
      });
      displaySelection();
      if(sessionStorage.getItem('ig.token')){
        api('/invoices').then(rows=>{
          for(const row of rows)addInvoiceOption(row.id);
        }).catch(error=>notify(error.message,'amber'));
      }
    })();
  