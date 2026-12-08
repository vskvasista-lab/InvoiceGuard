import './supplied.css';
import {post} from './core.jsx';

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
        if (!file) return;
        if (!file.name.toLowerCase().endsWith('.csv') || file.size>65536) {notify('Choose a CSV up to 64 KiB.','amber');return;}
        if(!sessionStorage.getItem('ig.token')){notify('Sign in from Open live workspace before uploading a private invoice.','amber');return;}
        selectedFile=file;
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
      async function startLiveCheck() {
        if(running)return;
        const goal=document.getElementById('goalField').value.trim();
        if(goal.length<5 || goal.length>1000){notify('Enter a goal between 5 and 1000 characters.','amber');return;}
        sessionStorage.setItem('ig.goal',goal);
        sessionStorage.setItem('ig.invoice','INV-102');
        if(!sessionStorage.getItem('ig.token')) {
          location.assign('/login?next=investigate');return;
        }
        running=true;
        const button=document.getElementById('startCheckText');
        button.textContent='Starting…';
        try {
          let invoiceId='INV-102';
          if(selectedFile){
            const upload=await post('/uploads',{csv:await selectedFile.text()});
            invoiceId=upload.ids[0];
            if(upload.ids.length>1){sessionStorage.setItem('ig.invoice',invoiceId);location.assign('/investigate');return;}
          }else await post('/samples');
          const payload={invoiceId,goal};
          if(JSON.stringify(payload)!==previousPayload){previousPayload=JSON.stringify(payload);requestId=crypto.randomUUID();}
          const run=await post('/runs',{...payload,requestId});
          location.assign('/runs/'+run.id);
        }catch(e){notify(e.message,'amber');}finally{running=false;button.textContent='Check invoice';}
      }
      window.addEventListener('ig:expired',()=>{sessionStorage.removeItem('ig.token');sessionStorage.removeItem('ig.email');location.assign('/login?next=investigate')});
      for(const id of ['startCheckBtn','replayCheckBtn'])document.getElementById(id).onclick=startLiveCheck;
      for(const id of ['flagBtn','acceptBtn'])document.getElementById(id).onclick=()=>notify('Open a verified investigation to record a decision.','info');

      // Document Modal
      const docModal = document.getElementById('docModal');
      const docsMap = {
        inv: {
          tag: 'INVOICE',
          title: 'Invoice · INV-1042',
          body: '<div class="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"><div>Vendor: Apex Industrial Supplies</div><div>Billed Qty: <span class="text-lime-300">100 units @ ₹500</span></div><div>Total: ₹50,000</div></div>'
        },
        po: {
          tag: 'PURCHASE ORDER',
          title: 'Order · PO-208',
          body: '<div class="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"><div>PO Status: Approved</div><div>Authorized Qty: 100 units @ ₹500</div><div>Cap: ₹50,000</div></div>'
        },
        grn: {
          tag: 'DELIVERY NOTE',
          title: 'Delivery · GRN-087',
          body: '<div class="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"><div>Dock: Bay 04</div><div>Received Qty: <span class="text-amber-300">80 units</span></div><div>Shortfall: -20 units (₹10,000)</div></div>'
        }
      };

      function showDocModal(key) {
        const item = docsMap[key] || docsMap.inv;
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
      const chartReadout = document.getElementById('chartReadout');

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

      document.querySelectorAll('.wave-pt').forEach((pt) => {
        const info = pt.getAttribute('data-info');
        if (info && chartReadout) {
          pt.addEventListener('mouseenter', () => {
            chartReadout.textContent = info;
          });
          pt.addEventListener('click', () => {
            chartReadout.textContent = info;
            notify(info, 'lime');
          });
        }
      });

      document.querySelectorAll('.bar-col').forEach((col) => {
        const msg = col.getAttribute('data-bar-msg');
        if (msg) {
          col.addEventListener('click', () => notify(msg, 'info'));
        }
      });

      // Poll Voting & Hover Fill Expansion + Glow
      const baseVotes = [13, 7, 4];
      let votes = [...baseVotes];
      const choiceBtns = Array.from(document.querySelectorAll('.poll-choice-btn'));
      const opsPollCard = document.getElementById('opsPollCard');
      let hoveredVoteIdx = -1;
      let pollCardHovered = false;

      function refreshPoll(selected = -1) {
        const total = votes.reduce((a, b) => a + b, 0) || 1;
        const countEl = document.getElementById('voteCountLabel');
        if (countEl) countEl.textContent = `${total} votes`;

        choiceBtns.forEach((btn, idx) => {
          const basePct = Math.round((votes[idx] / total) * 100);
          const boost = hoveredVoteIdx === idx ? 14 : (pollCardHovered ? 5 : 0);
          const displayPct = Math.min(96, basePct + boost);
          const bar = btn.querySelector('.choice-bar');
          const pctLabel = btn.querySelector('.choice-pct');
          if (bar) bar.style.width = `${displayPct}%`;
          if (pctLabel) pctLabel.textContent = `${displayPct}%`;
          btn.classList.toggle('ring-1', idx === selected);
          btn.classList.toggle('ring-lime-400/60', idx === selected);
        });
      }

      opsPollCard?.addEventListener('mouseenter', () => {
        pollCardHovered = true;
        refreshPoll();
      });

      opsPollCard?.addEventListener('mouseleave', () => {
        pollCardHovered = false;
        hoveredVoteIdx = -1;
        refreshPoll();
      });

      choiceBtns.forEach((btn, idx) => {
        btn.addEventListener('mouseenter', () => {
          hoveredVoteIdx = idx;
          refreshPoll();
        });
        btn.addEventListener('mouseleave', () => {
          if (hoveredVoteIdx === idx) hoveredVoteIdx = -1;
          refreshPoll();
        });
        btn.addEventListener('click', () => {
          const voteIdx = Number(btn.getAttribute('data-vote-idx'));
          if (!Number.isNaN(voteIdx) && votes[voteIdx] !== undefined) {
            votes[voteIdx] += 1;
            refreshPoll(voteIdx);
            const hint = document.getElementById('voteHintText');
            if (hint) hint.textContent = `Vote recorded · Option ${voteIdx + 1}`;
            notify('Vote recorded', 'lime');
          }
        });
      });

      document.getElementById('resetVotesBtn')?.addEventListener('click', () => {
        votes = [...baseVotes];
        refreshPoll(-1);
        const hint = document.getElementById('voteHintText');
        if (hint) hint.textContent = 'Click an option to cast your vote';
        notify('Poll reset', 'info');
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
      const recordsSideCard = document.getElementById('recordsSideCard');
      const barBilledEl = document.getElementById('barBilled');
      const barReceivedEl = document.getElementById('barReceived');
      const valBilledEl = document.getElementById('valBilled');
      const valReceivedEl = document.getElementById('valReceived');
      let recordsAnimFrame = null;

      function animateRecordsBars() {
        if (!barBilledEl || !barReceivedEl) return;
        if (recordsAnimFrame) cancelAnimationFrame(recordsAnimFrame);

        barBilledEl.style.transition = 'none';
        barReceivedEl.style.transition = 'none';
        barBilledEl.style.width = '12%';
        barReceivedEl.style.width = '10%';

        const start = performance.now();
        const duration = 780;

        requestAnimationFrame(() => {
          barBilledEl.style.transition = 'width 0.8s cubic-bezier(0.22, 1, 0.36, 1), filter 0.3s ease';
          barReceivedEl.style.transition = 'width 0.8s cubic-bezier(0.22, 1, 0.36, 1), filter 0.3s ease';
          barBilledEl.style.width = '100%';
          barReceivedEl.style.width = '80%';
        });

        function step(now) {
          const t = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - t, 3);
          if (valBilledEl) valBilledEl.textContent = String(Math.round(eased * 100));
          if (valReceivedEl) valReceivedEl.textContent = String(Math.round(eased * 80));
          if (t < 1) {
            recordsAnimFrame = requestAnimationFrame(step);
          }
        }
        recordsAnimFrame = requestAnimationFrame(step);
      }

      recordsSideCard?.addEventListener('mouseenter', animateRecordsBars);

      // Initial Bar Animation
      window.addEventListener('DOMContentLoaded', () => {
        setTimeout(animateRecordsBars, 120);
      });
    })();
  