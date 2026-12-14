(() => {
  'use strict';

  const STORAGE_KEYS = {
    DRAFT: 'tak_invoice_draft_v2',
    HISTORY: 'tak_invoice_history_v1',
    SELLER: 'tak_invoice_seller_v1'
  };

  const DEFAULT_LOGO_SRC = 'assets/logo.jpg';

  const DEFAULT_SELLER = {
    name: 'The Art Kommune',
    addr1: '250, Ground Floor, Kailash Hills, East of Kailash',
    addr2: 'New Delhi 110065, India',
    mobile: '+91 98990 97791',
    gstin: '07BLJPS6061G2ZS',
    state: 'Delhi',
    stateCode: '07',
    email: 'theartkommune1@gmail.com',
    declaration:
      'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.',
    signatoryLabel: 'Authorised signatory',
    signDataUrl: ''
  };

  function todayISODate() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function createDefaultInvoice(sellerOverride) {
    return {
      invoiceNo: '',
      invoiceDate: todayISODate(),
      project: '',
      clientName: '',
      clientAddress: '',
      clientGstin: '',
      items: [
        {
          id: uid(),
          description: '',
          hsn: '',
          qty: '',
          rate: ''
        }
      ],
      taxMode: 'IGST', // 'IGST' | 'CGST_SGST' | 'GST' | 'NONE'
      gstRate: 18,
      taxBasis: 'exclusive', // 'exclusive' | 'inclusive'
      advanceMode: 'none', // 'none' | 'pct_subtotal' | 'pct_total' | 'fixed'
      advanceValue: 0,
      advanceTiming: 'after_tax', // 'after_tax' | 'before_tax'
      taxExtraWord: true,
      manualAmountWords: false,
      amountWords: '',
      seller: { ...DEFAULT_SELLER, ...(sellerOverride || {}) }
    };
  }

  function uid() {
    return Math.random().toString(36).slice(2, 10);
  }

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function formatINR(num) {
    const safe = Number.isFinite(Number(num)) ? Number(num) : 0;
    return new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(safe);
  }

  function formatDisplayDate(isoDate) {
    if (!isoDate) return '';
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function formatRateLabel(rate) {
    const r = round2(rate);
    return Number.isInteger(r) ? `${r}%` : `${r}%`;
  }

  // Convert numeric amount to Indian Rupees words (Crores / Lakhs / Thousands)
  function numberToIndianWords(amount) {
    const clean = round2(Math.max(0, Number(amount) || 0));
    const whole = Math.floor(clean);
    const paise = Math.round((clean - whole) * 100);

    const ones = [
      '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
      'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
      'Seventeen', 'Eighteen', 'Nineteen'
    ];
    const tens = [
      '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
    ];

    function twoDigits(n) {
      if (n === 0) return '';
      if (n < 20) return ones[n];
      const t = Math.floor(n / 10);
      const o = n % 10;
      return o ? `${tens[t]} ${ones[o]}` : tens[t];
    }

    function threeDigits(n) {
      if (n === 0) return '';
      const h = Math.floor(n / 100);
      const rem = n % 100;
      const parts = [];
      if (h > 0) parts.push(`${ones[h]} Hundred`);
      if (rem > 0) parts.push(twoDigits(rem));
      return parts.join(' ');
    }

    function integerToWords(n) {
      if (n === 0) return 'Zero';
      const crore = Math.floor(n / 10000000);
      const lakh = Math.floor((n % 10000000) / 100000);
      const thousand = Math.floor((n % 100000) / 1000);
      const rest = n % 1000;

      const parts = [];
      if (crore > 0) parts.push(`${integerToWords(crore)} Crore`);
      if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);
      if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
      if (rest > 0) parts.push(threeDigits(rest));
      return parts.join(' ').trim();
    }

    const rupeeText = `Indian Rupees ${integerToWords(whole)}`;
    if (paise > 0) {
      return `${rupeeText} and ${twoDigits(paise)} Paise Only`;
    }
    return `${rupeeText} Only`;
  }

  // Core GST / CGST / SGST & Auto-Advance Calculator
  function calculateTotals(invoice) {
    const itemsComputed = invoice.items.map((item) => {
      const qty = Math.max(0, Number(item.qty) || 0);
      const rate = Math.max(0, Number(item.rate) || 0);
      const amount = round2(qty * rate);
      return { ...item, qty, rate, amount };
    });

    const rawLineSum = round2(itemsComputed.reduce((sum, it) => sum + it.amount, 0));
    const effectiveRate = invoice.taxMode === 'NONE' ? 0 : Math.max(0, Number(invoice.gstRate) || 0);

    let baseSubtotal = rawLineSum;
    let baseTax = 0;

    if (invoice.taxBasis === 'inclusive' && effectiveRate > 0) {
      baseSubtotal = round2(rawLineSum / (1 + effectiveRate / 100));
      baseTax = round2(rawLineSum - baseSubtotal);
    } else {
      baseSubtotal = rawLineSum;
      baseTax = round2(baseSubtotal * (effectiveRate / 100));
    }

    const baseGrossTotal = round2(baseSubtotal + baseTax);
    const advanceMode = invoice.advanceMode || 'none';
    const advanceTiming = invoice.advanceTiming || 'after_tax';
    const rawAdvVal = Math.max(0, Number(invoice.advanceValue) || 0);

    let advanceAmount = 0;
    let advanceLabel = 'Less: Advance';

    if (advanceMode === 'pct_subtotal' && rawAdvVal > 0) {
      advanceAmount = round2(baseSubtotal * (rawAdvVal / 100));
      advanceLabel = `Less: Advance (${formatRateLabel(rawAdvVal)})`;
    } else if (advanceMode === 'pct_total' && rawAdvVal > 0) {
      advanceAmount = round2(baseGrossTotal * (rawAdvVal / 100));
      advanceLabel = `Less: Advance (${formatRateLabel(rawAdvVal)})`;
    } else if (advanceMode === 'fixed' && rawAdvVal > 0) {
      advanceAmount = round2(rawAdvVal);
      advanceLabel = 'Less: Advance';
    }

    const taxableSubtotal = baseSubtotal;
    let netTaxable = baseSubtotal;
    let totalTax = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    let gst = 0;
    let grandTotal = 0;

    if (advanceAmount > 0 && advanceTiming === 'before_tax') {
      advanceAmount = Math.min(advanceAmount, baseSubtotal);
      netTaxable = Math.max(0, round2(baseSubtotal - advanceAmount));

      if (invoice.taxMode === 'CGST_SGST') {
        cgst = round2(netTaxable * (effectiveRate / 200));
        sgst = round2(netTaxable * (effectiveRate / 200));
        totalTax = round2(cgst + sgst);
      } else if (invoice.taxMode === 'IGST') {
        totalTax = round2(netTaxable * (effectiveRate / 100));
        igst = totalTax;
      } else if (invoice.taxMode === 'GST') {
        totalTax = round2(netTaxable * (effectiveRate / 100));
        gst = totalTax;
      }
      grandTotal = round2(netTaxable + totalTax);
    } else {
      totalTax = invoice.taxBasis === 'inclusive' && effectiveRate > 0
        ? baseTax
        : round2(baseSubtotal * (effectiveRate / 100));

      if (invoice.taxMode === 'CGST_SGST') {
        if (invoice.taxBasis === 'inclusive') {
          cgst = round2(totalTax / 2);
          sgst = round2(totalTax - cgst);
        } else {
          cgst = round2(baseSubtotal * (effectiveRate / 200));
          sgst = round2(baseSubtotal * (effectiveRate / 200));
          totalTax = round2(cgst + sgst);
        }
      } else if (invoice.taxMode === 'IGST') {
        igst = totalTax;
      } else if (invoice.taxMode === 'GST') {
        gst = totalTax;
      } else {
        totalTax = 0;
      }

      const grossTotal = round2(baseSubtotal + totalTax);
      advanceAmount = Math.min(advanceAmount, grossTotal);
      grandTotal = Math.max(0, round2(grossTotal - advanceAmount));
    }

    return {
      itemsComputed,
      rawLineSum,
      taxableSubtotal,
      netTaxable,
      effectiveRate,
      totalTax,
      cgst,
      sgst,
      igst,
      gst,
      advanceMode,
      advanceTiming,
      advanceAmount,
      advanceLabel,
      grandTotal
    };
  }

  // Load saved state
  function loadSavedSeller() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SELLER);
      return raw ? { ...DEFAULT_SELLER, ...JSON.parse(raw) } : { ...DEFAULT_SELLER };
    } catch {
      return { ...DEFAULT_SELLER };
    }
  }

  function loadDraft() {
    const seller = loadSavedSeller();
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.DRAFT);
      if (!raw) return createDefaultInvoice(seller);
      const parsed = JSON.parse(raw);
      return {
        ...createDefaultInvoice(seller),
        ...parsed,
        seller: { ...seller, ...(parsed.seller || {}) },
        items: Array.isArray(parsed.items) && parsed.items.length
          ? parsed.items
          : createDefaultInvoice(seller).items
      };
    } catch {
      return createDefaultInvoice(seller);
    }
  }

  function saveDraft() {
    try {
      localStorage.setItem(STORAGE_KEYS.DRAFT, JSON.stringify(state));
      localStorage.setItem(STORAGE_KEYS.SELLER, JSON.stringify(state.seller));
    } catch {
      // Ignore storage quota errors (e.g. very large uploaded images)
    }
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.HISTORY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function saveHistory(list) {
    try {
      localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(list));
    } catch {
      alert('Could not save to browser storage (storage limit reached). You can export a JSON backup instead.');
    }
  }

  // Application State
  let state = loadDraft();
  let zoomMode = 'fit'; // 'fit' | number (e.g. 0.85, 1)

  // DOM References
  const el = {
    inpInvoiceNo: document.getElementById('inp-invoice-no'),
    inpInvoiceDate: document.getElementById('inp-invoice-date'),
    inpProject: document.getElementById('inp-project'),
    inpClientName: document.getElementById('inp-client-name'),
    inpClientAddress: document.getElementById('inp-client-address'),
    inpClientGstin: document.getElementById('inp-client-gstin'),

    itemsEditorList: document.getElementById('items-editor-list'),
    btnAddItem: document.getElementById('btn-add-item'),

    taxModeGroup: document.getElementById('tax-mode-group'),
    gstRatePills: document.getElementById('gst-rate-pills'),
    inpGstRate: document.getElementById('inp-gst-rate'),
    selTaxBasis: document.getElementById('sel-tax-basis'),
    chkTaxExtraWord: document.getElementById('chk-tax-extra-word'),

    advanceModeGroup: document.getElementById('advance-mode-group'),
    advDetails: document.getElementById('adv-details'),
    advancePctPills: document.getElementById('advance-pct-pills'),
    btnAdvCustomPct: document.getElementById('btn-adv-custom-pct'),
    inpAdvancePctCustom: document.getElementById('inp-advance-pct-custom'),
    lblAdvanceValue: document.getElementById('lbl-advance-value'),
    inpAdvanceValue: document.getElementById('inp-advance-value'),
    lblAdvanceUnit: document.getElementById('lbl-advance-unit'),
    selAdvanceTiming: document.getElementById('sel-advance-timing'),

    sumSubtotal: document.getElementById('sum-subtotal'),
    sumAdvBeforeLine: document.getElementById('sum-adv-before-line'),
    sumAdvBeforeLabel: document.getElementById('sum-adv-before-label'),
    sumAdvBeforeVal: document.getElementById('sum-adv-before-val'),
    sumNetTaxableLine: document.getElementById('sum-net-taxable-line'),
    sumNetTaxableVal: document.getElementById('sum-net-taxable-val'),
    sumTaxLine1: document.getElementById('sum-tax-line-1'),
    sumTaxLabel1: document.getElementById('sum-tax-label-1'),
    sumTaxVal1: document.getElementById('sum-tax-val-1'),
    sumTaxLine2: document.getElementById('sum-tax-line-2'),
    sumTaxLabel2: document.getElementById('sum-tax-label-2'),
    sumTaxVal2: document.getElementById('sum-tax-val-2'),
    sumAdvAfterLine: document.getElementById('sum-adv-after-line'),
    sumAdvAfterLabel: document.getElementById('sum-adv-after-label'),
    sumAdvAfterVal: document.getElementById('sum-adv-after-val'),
    sumTotal: document.getElementById('sum-total'),

    inpAmountWords: document.getElementById('inp-amount-words'),
    btnAutoWords: document.getElementById('btn-auto-words'),

    inpSellerName: document.getElementById('inp-seller-name'),
    inpSellerAddr1: document.getElementById('inp-seller-addr1'),
    inpSellerAddr2: document.getElementById('inp-seller-addr2'),
    inpSellerMobile: document.getElementById('inp-seller-mobile'),
    inpSellerGstin: document.getElementById('inp-seller-gstin'),
    inpSellerEmail: document.getElementById('inp-seller-email'),
    inpSellerState: document.getElementById('inp-seller-state'),
    inpSellerStateCode: document.getElementById('inp-seller-state-code'),
    inpDeclaration: document.getElementById('inp-declaration'),
    inpSignatoryLabel: document.getElementById('inp-signatory-label'),
    inpSignFile: document.getElementById('inp-sign-file'),
    btnClearSign: document.getElementById('btn-clear-sign'),

    // Preview sheet elements
    appShell: document.getElementById('app-shell'),
    btnMobileEdit: document.getElementById('btn-mobile-edit'),
    btnMobilePreview: document.getElementById('btn-mobile-preview'),
    mobileTotalPill: document.getElementById('mobile-total-pill'),
    previewPageCount: document.getElementById('preview-page-count'),
    previewStage: document.getElementById('preview-stage'),
    previewScaleWrap: document.getElementById('preview-scale-wrap'),
    previewPagesInner: document.getElementById('preview-pages-inner'),
    measureSandbox: document.getElementById('measure-sandbox'),

    // Toolbar & History Modal
    btnNew: document.getElementById('btn-new'),
    btnSave: document.getElementById('btn-save'),
    btnPrint: document.getElementById('btn-print'),
    btnPreviewPrint: document.getElementById('btn-preview-print'),
    btnHistory: document.getElementById('btn-history'),
    historyCount: document.getElementById('history-count'),
    historyModal: document.getElementById('history-modal'),
    historyList: document.getElementById('history-list'),
    btnCloseHistory: document.getElementById('btn-close-history'),
    btnExportJson: document.getElementById('btn-export-json'),
    inpImportJson: document.getElementById('inp-import-json'),

    // Zoom
    btnZoomOut: document.getElementById('btn-zoom-out'),
    btnZoomIn: document.getElementById('btn-zoom-in'),
    btnZoomFit: document.getElementById('btn-zoom-fit'),
    zoomLabel: document.getElementById('zoom-label')
  };

  function buildTaxLabel(prefix, rate) {
    const extraPart = state.taxExtraWord ? ' extra' : '';
    return `${prefix}${extraPart} (${formatRateLabel(rate)})`;
  }

  // Sync form inputs from state
  function syncFormInputs() {
    el.inpInvoiceNo.value = state.invoiceNo || '';
    el.inpInvoiceDate.value = state.invoiceDate || '';
    el.inpProject.value = state.project || '';
    el.inpClientName.value = state.clientName || '';
    el.inpClientAddress.value = state.clientAddress || '';
    el.inpClientGstin.value = state.clientGstin || '';

    el.inpGstRate.value = state.gstRate;
    el.selTaxBasis.value = state.taxBasis;
    el.chkTaxExtraWord.checked = Boolean(state.taxExtraWord);

    // Advance controls
    const advMode = state.advanceMode || 'none';
    const isPct = advMode === 'pct_subtotal' || advMode === 'pct_total';
    const advPresets = [10, 25, 30, 50];
    const currentAdvNum = Number(state.advanceValue) || 0;
    const isCustomAdvPct = isPct && currentAdvNum > 0 && !advPresets.includes(currentAdvNum);

    el.advanceModeGroup.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.advMode === advMode);
    });
    el.advDetails.classList.toggle('hidden', advMode === 'none');
    el.advancePctPills.classList.toggle('hidden', !isPct);
    el.advancePctPills.querySelectorAll('.pill-btn[data-adv-pct]').forEach((btn) => {
      btn.classList.toggle('active', isPct && Number(btn.dataset.advPct) === currentAdvNum);
    });
    el.btnAdvCustomPct.classList.toggle('active', isCustomAdvPct);
    if (document.activeElement !== el.inpAdvancePctCustom) {
      el.inpAdvancePctCustom.value = isPct && currentAdvNum > 0 ? currentAdvNum : '';
    }
    el.lblAdvanceValue.textContent = isPct ? 'Advance Percentage (%)' : 'Advance Amount (₹)';
    el.lblAdvanceUnit.textContent = isPct ? '%' : '₹';
    if (document.activeElement !== el.inpAdvanceValue) {
      el.inpAdvanceValue.value = state.advanceValue ? state.advanceValue : '';
    }
    el.selAdvanceTiming.value = state.advanceTiming || 'after_tax';

    // Active tax mode button
    el.taxModeGroup.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.taxMode === state.taxMode);
    });

    // Active GST rate pill
    el.gstRatePills.querySelectorAll('.pill-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.rate) === Number(state.gstRate));
    });

    // Disable rate controls when No Tax is active
    const noTax = state.taxMode === 'NONE';
    el.inpGstRate.disabled = noTax;
    el.selTaxBasis.disabled = noTax;
    el.gstRatePills.querySelectorAll('.pill-btn').forEach((b) => {
      b.disabled = noTax;
    });

    // Seller
    el.inpSellerName.value = state.seller.name || '';
    el.inpSellerAddr1.value = state.seller.addr1 || '';
    el.inpSellerAddr2.value = state.seller.addr2 || '';
    el.inpSellerMobile.value = state.seller.mobile || '';
    el.inpSellerGstin.value = state.seller.gstin || '';
    el.inpSellerEmail.value = state.seller.email || '';
    el.inpSellerState.value = state.seller.state || '';
    el.inpSellerStateCode.value = state.seller.stateCode || '';
    el.inpDeclaration.value = state.seller.declaration || '';
    el.inpSignatoryLabel.value = state.seller.signatoryLabel || '';

    renderItemsEditor();
  }

  function renderItemsEditor() {
    el.itemsEditorList.innerHTML = '';
    state.items.forEach((item, index) => {
      const card = document.createElement('div');
      card.className = 'item-editor-card';
      const sno = String(index + 1).padStart(2, '0');
      const lineAmt = round2((Number(item.qty) || 0) * (Number(item.rate) || 0));

      card.innerHTML = `
        <div class="item-editor-top">
          <span class="item-sno-badge">Item ${sno}</span>
          <div class="item-editor-controls">
            <button type="button" class="btn btn-xs btn-ghost" data-act="up" data-idx="${index}" title="Move up" ${index === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="btn btn-xs btn-ghost" data-act="down" data-idx="${index}" title="Move down" ${index === state.items.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="btn btn-xs btn-danger-ghost" data-act="remove" data-idx="${index}" title="Remove item" ${state.items.length === 1 ? 'disabled' : ''}>Remove</button>
          </div>
        </div>
        <div class="field">
          <label>Description</label>
          <textarea rows="2" data-field="description" data-idx="${index}" placeholder="Enter description...">${escapeHtml(item.description || '')}</textarea>
        </div>
        <div class="item-metrics-grid">
          <div class="field">
            <label>HSN</label>
            <input type="text" data-field="hsn" data-idx="${index}" value="${escapeAttr(item.hsn || '')}" placeholder="HSN / SAC" />
          </div>
          <div class="field">
            <label>Qty</label>
            <input type="number" step="any" min="0" data-field="qty" data-idx="${index}" value="${item.qty === '' || item.qty === undefined ? '' : item.qty}" placeholder="0" />
          </div>
          <div class="field">
            <label>Rate (INR)</label>
            <input type="number" step="any" min="0" data-field="rate" data-idx="${index}" value="${item.rate === '' || item.rate === undefined ? '' : item.rate}" placeholder="0.00" />
          </div>
          <div class="field">
            <label>Amount</label>
            <div class="item-amount-readout" data-amount-idx="${index}">${formatINR(lineAmt)}</div>
          </div>
        </div>
      `;
      el.itemsEditorList.appendChild(card);
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/"/g, '&quot;');
  }

  // Sheet HTML Builders (shared across single & multi-page letterhead sheets)
  function buildLetterheadHtml() {
    return `
      <div class="inv-header">
        <div class="inv-title-wrap">
          <h1 class="inv-title">Tax Invoice</h1>
          <div class="inv-title-accent"></div>
        </div>
        <div class="inv-logo-wrap">
          <img src="${DEFAULT_LOGO_SRC}" alt="The Art Kommune Logo" />
        </div>
      </div>
      <div class="inv-red-rule"></div>
    `;
  }

  function buildPartiesHtml() {
    const cleanClientGstin = (state.clientGstin || '').trim();
    const clientGstinHtml = cleanClientGstin
      ? `<div class="inv-client-gstin"><strong>GSTIN</strong> ${escapeHtml(cleanClientGstin)}</div>`
      : '';

    return `
      <div class="inv-parties-grid">
        <div class="inv-client-col">
          <div class="inv-label-red">NAME OF THE CLIENT</div>
          <div class="inv-client-name">${escapeHtml(state.clientName || '')}</div>
          <div class="inv-client-addr">${escapeHtml(state.clientAddress || '')}</div>
          ${clientGstinHtml}
        </div>
        <div class="inv-seller-col">
          <div>${escapeHtml(state.seller.addr1 || '')}</div>
          <div>
            <span>${escapeHtml(state.seller.addr2 || '')}</span>
            <span class="pipe-sep">|</span>
            <span>Mobile ${escapeHtml(state.seller.mobile || '')}</span>
          </div>
          <div class="inv-seller-gstin">
            <strong>GSTIN ${escapeHtml(state.seller.gstin || '')}</strong>
          </div>
          <div>
            <span>State ${escapeHtml(state.seller.state || '')}</span>
            <span class="pipe-sep">|</span>
            <span>State code ${escapeHtml(state.seller.stateCode || '')}</span>
          </div>
          <div>${escapeHtml(state.seller.email || '')}</div>
        </div>
      </div>
    `;
  }

  function buildMetaHtml() {
    return `
      <div class="inv-meta-grid">
        <div class="inv-meta-cell">
          <div class="inv-label-red">PROJECT</div>
          <div class="inv-meta-val">${escapeHtml(state.project || '')}</div>
        </div>
        <div class="inv-meta-cell">
          <div class="inv-label-red">INVOICE NO.</div>
          <div class="inv-meta-val">${escapeHtml(state.invoiceNo || '')}</div>
        </div>
        <div class="inv-meta-cell">
          <div class="inv-label-red">INVOICE DATE</div>
          <div class="inv-meta-val">${escapeHtml(formatDisplayDate(state.invoiceDate))}</div>
        </div>
      </div>
    `;
  }

  function buildContinuationHtml(pageNum, totalPages) {
    return `
      <div class="inv-cont-strip">
        <div class="inv-meta-cell">
          <div class="inv-label-red">CLIENT</div>
          <div class="inv-meta-val">${escapeHtml(state.clientName || '')}</div>
        </div>
        <div class="inv-meta-cell">
          <div class="inv-label-red">INVOICE NO.</div>
          <div class="inv-meta-val">${escapeHtml(state.invoiceNo || '')}</div>
        </div>
        <div class="inv-meta-cell">
          <div class="inv-label-red">INVOICE DATE</div>
          <div class="inv-meta-val">${escapeHtml(formatDisplayDate(state.invoiceDate))}</div>
        </div>
        <div class="inv-meta-cell">
          <div class="inv-label-red">PAGE</div>
          <div class="inv-meta-val">${pageNum} of ${totalPages}</div>
        </div>
      </div>
    `;
  }

  function buildTotalsRowsHtml(calc) {
    const totalsHtml = [];
    const hasAdvBefore = calc.advanceAmount > 0 && calc.advanceTiming === 'before_tax';
    const hasAdvAfter = calc.advanceAmount > 0 && calc.advanceTiming === 'after_tax';

    totalsHtml.push(`
      <div class="inv-total-row">
        <div class="inv-total-label">Subtotal</div>
        <div class="inv-total-val">${formatINR(calc.taxableSubtotal)}</div>
      </div>
    `);

    if (hasAdvBefore) {
      totalsHtml.push(`
        <div class="inv-total-row is-advance">
          <div class="inv-total-label">${escapeHtml(calc.advanceLabel)}</div>
          <div class="inv-total-val">-${formatINR(calc.advanceAmount)}</div>
        </div>
        <div class="inv-total-row is-sub-balance">
          <div class="inv-total-label">Taxable Balance</div>
          <div class="inv-total-val">${formatINR(calc.netTaxable)}</div>
        </div>
      `);
    }

    if (state.taxMode === 'IGST') {
      totalsHtml.push(`
        <div class="inv-total-row">
          <div class="inv-total-label">${escapeHtml(buildTaxLabel('IGST', calc.effectiveRate))}</div>
          <div class="inv-total-val">${formatINR(calc.igst)}</div>
        </div>
      `);
    } else if (state.taxMode === 'CGST_SGST') {
      const halfRate = round2(calc.effectiveRate / 2);
      totalsHtml.push(`
        <div class="inv-total-row">
          <div class="inv-total-label">${escapeHtml(buildTaxLabel('CGST', halfRate))}</div>
          <div class="inv-total-val">${formatINR(calc.cgst)}</div>
        </div>
        <div class="inv-total-row">
          <div class="inv-total-label">${escapeHtml(buildTaxLabel('SGST', halfRate))}</div>
          <div class="inv-total-val">${formatINR(calc.sgst)}</div>
        </div>
      `);
    } else if (state.taxMode === 'GST') {
      totalsHtml.push(`
        <div class="inv-total-row">
          <div class="inv-total-label">${escapeHtml(buildTaxLabel('GST', calc.effectiveRate))}</div>
          <div class="inv-total-val">${formatINR(calc.gst)}</div>
        </div>
      `);
    }

    if (hasAdvAfter) {
      totalsHtml.push(`
        <div class="inv-total-row is-advance">
          <div class="inv-total-label">${escapeHtml(calc.advanceLabel)}</div>
          <div class="inv-total-val">-${formatINR(calc.advanceAmount)}</div>
        </div>
      `);
    }

    totalsHtml.push(`
      <div class="inv-total-row is-grand">
        <div class="inv-total-label">Total amount (INR)</div>
        <div class="inv-total-val">${formatINR(calc.grandTotal)}</div>
      </div>
    `);
    return totalsHtml.join('');
  }

  function buildSummaryHtml(calc) {
    const signImgHtml = state.seller.signDataUrl
      ? `<img src="${escapeAttr(state.seller.signDataUrl)}" alt="Authorised Signature" />`
      : '';

    return `
      <div class="inv-totals-grid">
        <div class="inv-totals-blank"></div>
        <div class="inv-totals-rows">${buildTotalsRowsHtml(calc)}</div>
      </div>
      <div class="inv-words-box">
        <div class="inv-label-red">AMOUNT IN WORDS (INR)</div>
        <div class="inv-words-val">${escapeHtml(state.amountWords || '')}</div>
      </div>
      <div class="inv-sign-grid">
        <div class="inv-decl-col">
          <div class="inv-label-red">DECLARATION</div>
          <div class="inv-decl-text">${escapeHtml(state.seller.declaration || '')}</div>
        </div>
        <div class="inv-auth-col">
          <div class="inv-for-company">For ${escapeHtml(state.seller.name || 'The Art Kommune')}</div>
          <div class="inv-sign-img-slot">${signImgHtml}</div>
          <div class="inv-auth-label">${escapeHtml(state.seller.signatoryLabel || 'Authorised signatory')}</div>
        </div>
      </div>
    `;
  }

  function buildFooterHtml(pageNum, totalPages) {
    const fullAddr = [state.seller.addr1, state.seller.addr2].filter(Boolean).join(', ');
    const pageTag = totalPages > 1
      ? `<div class="inv-footer-page">Page ${pageNum} of ${totalPages}</div>`
      : '';
    return `
      <div class="inv-footer-wrap">
        <div class="inv-red-rule"></div>
        <div class="inv-footer-text">
          <div>
            Registered Office <span class="pipe-sep">|</span>
            <span>${escapeHtml(fullAddr)}</span>
          </div>
          <div class="inv-footer-gstin">
            <strong>GSTIN ${escapeHtml(state.seller.gstin || '')}</strong>
          </div>
          ${pageTag}
        </div>
      </div>
    `;
  }

  function buildItemRowsHtml(indexedItems) {
    if (!indexedItems.length) {
      return '<div class="inv-cont-note">Continued from previous page — Invoice Summary</div>';
    }
    return indexedItems
      .map(({ item, sno }) => `
        <div class="inv-item-row">
          <div class="col-sno">${sno}</div>
          <div class="col-desc">${escapeHtml(item.description || '')}</div>
          <div class="col-hsn">${escapeHtml(item.hsn || '')}</div>
          <div class="col-qty">${item.qty ? item.qty : ''}</div>
          <div class="col-rate">${item.rate ? formatINR(item.rate) : ''}</div>
          <div class="col-amt">${item.amount ? formatINR(item.amount) : ''}</div>
        </div>
      `)
      .join('');
  }

  function buildPageNode({
    pageNum,
    totalPages,
    indexedItems,
    includeSummary,
    calc,
    isPaginated,
    isMeasuring
  }) {
    const sheet = document.createElement('article');
    sheet.className = 'invoice-sheet';
    if (isPaginated) sheet.classList.add('is-paginated');
    if (isMeasuring) sheet.classList.add('is-measuring');

    const topMeta = pageNum === 1
      ? buildPartiesHtml() + buildMetaHtml()
      : buildContinuationHtml(pageNum, totalPages);

    const summaryBlock = includeSummary ? buildSummaryHtml(calc) : '';

    sheet.innerHTML = `
      ${buildLetterheadHtml()}
      ${topMeta}
      <div class="inv-table-wrap">
        <div class="inv-table-head">
          <div class="col-sno">S NO.</div>
          <div class="col-desc">DESCRIPTION</div>
          <div class="col-hsn">HSN</div>
          <div class="col-qty">QTY</div>
          <div class="col-rate">RATE (INR)</div>
          <div class="col-amt">AMOUNT (INR)</div>
        </div>
        <div class="inv-table-body">
          <div class="inv-watermark">
            <img src="${DEFAULT_LOGO_SRC}" alt="" style="opacity:0.13;width:58%;" />
          </div>
          <div class="inv-col-guides" aria-hidden="true">
            <div class="col-sno"></div>
            <div class="col-desc"></div>
            <div class="col-hsn"></div>
            <div class="col-qty"></div>
            <div class="col-rate"></div>
            <div class="col-amt"></div>
          </div>
          <div class="inv-rows-layer">${buildItemRowsHtml(indexedItems)}</div>
        </div>
        ${summaryBlock}
      </div>
      ${buildFooterHtml(pageNum, totalPages)}
    `;
    return sheet;
  }

  function measureMaxA4HeightPx() {
    const probe = document.createElement('div');
    probe.style.height = '294mm';
    el.measureSandbox.appendChild(probe);
    const h = probe.getBoundingClientRect().height || 1111;
    el.measureSandbox.removeChild(probe);
    return h - 2; // safety margin to prevent browser blank-page spillover
  }

  function renderPaginatedInvoice(calc) {
    const indexedItems = calc.itemsComputed.map((item, idx) => ({
      item,
      sno: String(idx + 1).padStart(2, '0')
    }));

    el.measureSandbox.innerHTML = '';
    const maxPageHeightPx = measureMaxA4HeightPx();

    // 1. Measure single-page layout first
    const fullProbe = buildPageNode({
      pageNum: 1,
      totalPages: 1,
      indexedItems,
      includeSummary: true,
      calc,
      isPaginated: false,
      isMeasuring: true
    });
    el.measureSandbox.appendChild(fullProbe);

    const fullHeight = fullProbe.getBoundingClientRect().height;
    let pagePlans;

    if (fullHeight <= maxPageHeightPx || indexedItems.length === 0) {
      pagePlans = [{ items: indexedItems, includeSummary: true }];
    } else {
      // 2. Multi-page pagination: measure item heights & summary height
      const rowNodes = Array.from(fullProbe.querySelectorAll('.inv-item-row'));
      const itemHeights = rowNodes.map((r) => r.getBoundingClientRect().height);

      const totalsEl = fullProbe.querySelector('.inv-totals-grid');
      const wordsEl = fullProbe.querySelector('.inv-words-box');
      const signEl = fullProbe.querySelector('.inv-sign-grid');
      const summaryHeight =
        (totalsEl ? totalsEl.getBoundingClientRect().height : 0) +
        (wordsEl ? wordsEl.getBoundingClientRect().height : 0) +
        (signEl ? signEl.getBoundingClientRect().height : 0);

      // Measure Page 1 and Page 2+ chrome base heights (with 0 items and no summary)
      const p1BaseNode = buildPageNode({
        pageNum: 1,
        totalPages: 2,
        indexedItems: [],
        includeSummary: false,
        calc,
        isPaginated: false,
        isMeasuring: true
      });
      p1BaseNode.querySelector('.inv-rows-layer').innerHTML = '';
      el.measureSandbox.appendChild(p1BaseNode);
      const p1BaseHeight = p1BaseNode.getBoundingClientRect().height;

      const pNBaseNode = buildPageNode({
        pageNum: 2,
        totalPages: 2,
        indexedItems: [],
        includeSummary: false,
        calc,
        isPaginated: false,
        isMeasuring: true
      });
      pNBaseNode.querySelector('.inv-rows-layer').innerHTML = '';
      el.measureSandbox.appendChild(pNBaseNode);
      const pNBaseHeight = pNBaseNode.getBoundingClientRect().height;

      const rowBuffer = 10;
      const pages = [];
      let cursor = 0;

      while (cursor < indexedItems.length) {
        const isFirst = pages.length === 0;
        const baseH = isFirst ? p1BaseHeight : pNBaseHeight;
        let usedH = baseH + rowBuffer;
        const bucket = [];

        while (cursor < indexedItems.length) {
          const h = itemHeights[cursor] || 30;
          if (bucket.length > 0 && usedH + h > maxPageHeightPx) {
            break;
          }
          bucket.push({ entry: indexedItems[cursor], height: h });
          usedH += h;
          cursor++;
        }
        pages.push({ items: bucket, usedH });
      }

      // Ensure Summary (Totals + Words + Signatory) fits on the last page
      const lastPage = pages[pages.length - 1];
      if (lastPage.usedH + summaryHeight <= maxPageHeightPx) {
        pagePlans = pages.map((p, idx) => ({
          items: p.items.map((x) => x.entry),
          includeSummary: idx === pages.length - 1
        }));
      } else if (lastPage.items.length > 1) {
        // Move up to 2 trailing items onto the final page so Summary + items share Page N cleanly
        const moved = [lastPage.items.pop()];
        let movedH = pNBaseHeight + rowBuffer + moved[0].height;
        while (lastPage.items.length > 1 && moved.length < 2 && movedH + summaryHeight <= maxPageHeightPx) {
          const candidate = lastPage.items[lastPage.items.length - 1];
          if (movedH + candidate.height + summaryHeight <= maxPageHeightPx) {
            moved.unshift(lastPage.items.pop());
            movedH += candidate.height;
          } else {
            break;
          }
        }
        if (movedH + summaryHeight <= maxPageHeightPx) {
          pages.push({ items: moved, usedH: movedH });
          pagePlans = pages.map((p, idx) => ({
            items: p.items.map((x) => x.entry),
            includeSummary: idx === pages.length - 1
          }));
        } else {
          // Put moved items back and append a dedicated final summary page
          lastPage.items.push(...moved);
          pagePlans = pages.map((p) => ({
            items: p.items.map((x) => x.entry),
            includeSummary: false
          }));
          pagePlans.push({ items: [], includeSummary: true });
        }
      } else {
        pagePlans = pages.map((p) => ({
          items: p.items.map((x) => x.entry),
          includeSummary: false
        }));
        pagePlans.push({ items: [], includeSummary: true });
      }
    }

    el.measureSandbox.innerHTML = '';

    // 3. Render final paginated sheets into preview
    const totalPages = pagePlans.length;
    const isPaginated = totalPages > 1;
    el.previewPagesInner.innerHTML = '';

    pagePlans.forEach((plan, idx) => {
      const pageNode = buildPageNode({
        pageNum: idx + 1,
        totalPages,
        indexedItems: plan.items,
        includeSummary: plan.includeSummary,
        calc,
        isPaginated,
        isMeasuring: false
      });
      el.previewPagesInner.appendChild(pageNode);
    });

    if (el.previewPageCount) {
      el.previewPageCount.textContent = totalPages > 1
        ? `Live A4 Invoice Preview · ${totalPages} Pages`
        : 'Live A4 Invoice Preview';
    }
  }

  // Render Preview & Calculator Summary
  function renderPreview() {
    const calc = calculateTotals(state);

    // Auto Amount in Words unless manually overridden
    if (!state.manualAmountWords) {
      state.amountWords = numberToIndianWords(calc.grandTotal);
      el.inpAmountWords.value = state.amountWords;
    }

    // Update Editor Calculator Summary Box
    el.sumSubtotal.textContent = `₹ ${formatINR(calc.taxableSubtotal)}`;

    if (state.taxMode === 'CGST_SGST') {
      const halfRate = round2(calc.effectiveRate / 2);
      el.sumTaxLine1.classList.remove('hidden');
      el.sumTaxLine2.classList.remove('hidden');
      el.sumTaxLabel1.textContent = `CGST (${formatRateLabel(halfRate)})`;
      el.sumTaxVal1.textContent = `₹ ${formatINR(calc.cgst)}`;
      el.sumTaxLabel2.textContent = `SGST (${formatRateLabel(halfRate)})`;
      el.sumTaxVal2.textContent = `₹ ${formatINR(calc.sgst)}`;
    } else if (state.taxMode === 'IGST' || state.taxMode === 'GST') {
      el.sumTaxLine1.classList.remove('hidden');
      el.sumTaxLine2.classList.add('hidden');
      el.sumTaxLabel1.textContent = `${state.taxMode} (${formatRateLabel(calc.effectiveRate)})`;
      el.sumTaxVal1.textContent = `₹ ${formatINR(calc.totalTax)}`;
    } else {
      el.sumTaxLine1.classList.add('hidden');
      el.sumTaxLine2.classList.add('hidden');
    }

    const hasAdvBefore = calc.advanceAmount > 0 && calc.advanceTiming === 'before_tax';
    const hasAdvAfter = calc.advanceAmount > 0 && calc.advanceTiming === 'after_tax';

    el.sumAdvBeforeLine.classList.toggle('hidden', !hasAdvBefore);
    el.sumNetTaxableLine.classList.toggle('hidden', !hasAdvBefore);
    if (hasAdvBefore) {
      el.sumAdvBeforeLabel.textContent = calc.advanceLabel;
      el.sumAdvBeforeVal.textContent = `-₹ ${formatINR(calc.advanceAmount)}`;
      el.sumNetTaxableVal.textContent = `₹ ${formatINR(calc.netTaxable)}`;
    }

    el.sumAdvAfterLine.classList.toggle('hidden', !hasAdvAfter);
    if (hasAdvAfter) {
      el.sumAdvAfterLabel.textContent = calc.advanceLabel;
      el.sumAdvAfterVal.textContent = `-₹ ${formatINR(calc.advanceAmount)}`;
    }

    el.sumTotal.textContent = `₹ ${formatINR(calc.grandTotal)}`;
    if (el.mobileTotalPill) {
      el.mobileTotalPill.textContent = `₹ ${formatINR(calc.grandTotal)}`;
    }

    renderPaginatedInvoice(calc);

    updateHistoryBadge();
    saveDraft();
    requestAnimationFrame(applyZoom);
  }

  function updateHistoryBadge() {
    el.historyCount.textContent = String(loadHistory().length);
  }

  // Zoom Handling
  function getStagePaddingX() {
    const cs = window.getComputedStyle(el.previewStage);
    return (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  }

  function getCurrentScale() {
    const sheetWidthPx = el.previewPagesInner.offsetWidth || 794;
    const stageWidth = Math.max(200, el.previewStage.clientWidth - getStagePaddingX());
    return Math.min(1, Math.max(0.28, stageWidth / sheetWidthPx));
  }

  function applyZoom() {
    const sheetWidthPx = el.previewPagesInner.offsetWidth || 794;
    const naturalHeight = el.previewPagesInner.offsetHeight || 1122;
    let scale = 1;

    if (zoomMode === 'fit') {
      if (el.previewStage.clientWidth <= 0) return;
      scale = getCurrentScale();
      el.zoomLabel.textContent = `Fit (${Math.round(scale * 100)}%)`;
    } else {
      scale = zoomMode;
      el.zoomLabel.textContent = `${Math.round(scale * 100)}%`;
    }

    el.previewPagesInner.style.transform = `scale(${scale})`;
    el.previewScaleWrap.style.width = `${Math.round(sheetWidthPx * scale)}px`;
    el.previewScaleWrap.style.height = `${Math.round(naturalHeight * scale)}px`;
  }

  // File Reader Helper
  function readImageFile(file, callback) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => callback(String(reader.result || ''));
    reader.readAsDataURL(file);
  }

  // Event Wiring
  function bindEvents() {
    const simpleFields = [
      [el.inpInvoiceNo, 'invoiceNo'],
      [el.inpInvoiceDate, 'invoiceDate'],
      [el.inpProject, 'project'],
      [el.inpClientName, 'clientName'],
      [el.inpClientAddress, 'clientAddress'],
      [el.inpClientGstin, 'clientGstin']
    ];

    simpleFields.forEach(([input, key]) => {
      input.addEventListener('input', () => {
        state[key] = input.value;
        renderPreview();
      });
    });

    // Items Editor Delegation
    el.itemsEditorList.addEventListener('input', (e) => {
      const target = e.target;
      const idx = Number(target.dataset.idx);
      const field = target.dataset.field;
      if (!Number.isInteger(idx) || !field || !state.items[idx]) return;

      if (field === 'qty' || field === 'rate') {
        state.items[idx][field] = target.value === '' ? '' : Number(target.value);
      } else {
        state.items[idx][field] = target.value;
      }

      const readout = el.itemsEditorList.querySelector(`[data-amount-idx="${idx}"]`);
      if (readout) {
        const amt = round2((Number(state.items[idx].qty) || 0) * (Number(state.items[idx].rate) || 0));
        readout.textContent = formatINR(amt);
      }
      renderPreview();
    });

    el.itemsEditorList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const idx = Number(btn.dataset.idx);
      const act = btn.dataset.act;

      if (act === 'remove' && state.items.length > 1) {
        state.items.splice(idx, 1);
      } else if (act === 'up' && idx > 0) {
        [state.items[idx - 1], state.items[idx]] = [state.items[idx], state.items[idx - 1]];
      } else if (act === 'down' && idx < state.items.length - 1) {
        [state.items[idx], state.items[idx + 1]] = [state.items[idx + 1], state.items[idx]];
      }
      renderItemsEditor();
      renderPreview();
    });

    el.btnAddItem.addEventListener('click', () => {
      const lastHsn = state.items.length ? state.items[state.items.length - 1].hsn : '';
      state.items.push({
        id: uid(),
        description: '',
        hsn: lastHsn || '',
        qty: '',
        rate: ''
      });
      renderItemsEditor();
      renderPreview();
    });

    // Tax Mode Segmented Control
    el.taxModeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      state.taxMode = btn.dataset.taxMode;
      syncFormInputs();
      renderPreview();
    });

    // GST Rate Pills
    el.gstRatePills.addEventListener('click', (e) => {
      const btn = e.target.closest('.pill-btn');
      if (!btn || btn.disabled) return;
      state.gstRate = Number(btn.dataset.rate);
      syncFormInputs();
      renderPreview();
    });

    el.inpGstRate.addEventListener('input', () => {
      state.gstRate = Math.max(0, Number(el.inpGstRate.value) || 0);
      el.gstRatePills.querySelectorAll('.pill-btn').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.rate) === Number(state.gstRate));
      });
      renderPreview();
    });

    el.selTaxBasis.addEventListener('change', () => {
      state.taxBasis = el.selTaxBasis.value;
      renderPreview();
    });

    el.chkTaxExtraWord.addEventListener('change', () => {
      state.taxExtraWord = el.chkTaxExtraWord.checked;
      renderPreview();
    });

    // Advance Payment Controls
    el.advanceModeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      const nextMode = btn.dataset.advMode;
      state.advanceMode = nextMode;
      if (nextMode !== 'none' && (!state.advanceValue || Number(state.advanceValue) <= 0)) {
        state.advanceValue = nextMode === 'fixed' ? 0 : 50;
      }
      syncFormInputs();
      renderPreview();
    });

    el.advancePctPills.addEventListener('click', (e) => {
      const btn = e.target.closest('.pill-btn[data-adv-pct]');
      if (!btn) return;
      state.advanceValue = Number(btn.dataset.advPct);
      syncFormInputs();
      renderPreview();
    });

    el.btnAdvCustomPct.addEventListener('click', () => {
      if (state.advanceMode !== 'pct_subtotal' && state.advanceMode !== 'pct_total') {
        state.advanceMode = 'pct_subtotal';
      }
      syncFormInputs();
      el.inpAdvancePctCustom.focus();
      el.inpAdvancePctCustom.select();
    });

    function updateAdvanceValueFromInput(rawVal, sourceInput) {
      const isPct = state.advanceMode === 'pct_subtotal' || state.advanceMode === 'pct_total';
      let parsed = Math.max(0, Number(rawVal) || 0);
      if (isPct) parsed = Math.min(100, parsed);
      state.advanceValue = parsed;

      const advPresets = [10, 25, 30, 50];
      const isCustom = isPct && parsed > 0 && !advPresets.includes(parsed);
      el.advancePctPills.querySelectorAll('.pill-btn[data-adv-pct]').forEach((btn) => {
        btn.classList.toggle('active', isPct && Number(btn.dataset.advPct) === parsed);
      });
      el.btnAdvCustomPct.classList.toggle('active', isCustom);

      if (sourceInput !== el.inpAdvancePctCustom && isPct) {
        el.inpAdvancePctCustom.value = parsed > 0 ? parsed : '';
      }
      if (sourceInput !== el.inpAdvanceValue) {
        el.inpAdvanceValue.value = parsed > 0 ? parsed : '';
      }
      renderPreview();
    }

    el.inpAdvancePctCustom.addEventListener('input', () => {
      updateAdvanceValueFromInput(el.inpAdvancePctCustom.value, el.inpAdvancePctCustom);
    });

    el.inpAdvanceValue.addEventListener('input', () => {
      updateAdvanceValueFromInput(el.inpAdvanceValue.value, el.inpAdvanceValue);
    });

    el.selAdvanceTiming.addEventListener('change', () => {
      state.advanceTiming = el.selAdvanceTiming.value;
      renderPreview();
    });

    // Amount in words manual override
    el.inpAmountWords.addEventListener('input', () => {
      state.manualAmountWords = true;
      state.amountWords = el.inpAmountWords.value;
      renderPreview();
    });

    el.btnAutoWords.addEventListener('click', () => {
      state.manualAmountWords = false;
      renderPreview();
    });

    el.inpSignFile.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      readImageFile(file, (dataUrl) => {
        state.seller.signDataUrl = dataUrl;
        renderPreview();
      });
    });

    el.btnClearSign.addEventListener('click', () => {
      state.seller.signDataUrl = '';
      el.inpSignFile.value = '';
      renderPreview();
    });

    // Seller Settings Inputs
    const sellerFields = [
      [el.inpSellerName, 'name'],
      [el.inpSellerAddr1, 'addr1'],
      [el.inpSellerAddr2, 'addr2'],
      [el.inpSellerMobile, 'mobile'],
      [el.inpSellerGstin, 'gstin'],
      [el.inpSellerEmail, 'email'],
      [el.inpSellerState, 'state'],
      [el.inpSellerStateCode, 'stateCode'],
      [el.inpDeclaration, 'declaration'],
      [el.inpSignatoryLabel, 'signatoryLabel']
    ];

    sellerFields.forEach(([input, key]) => {
      input.addEventListener('input', () => {
        state.seller[key] = input.value;
        renderPreview();
      });
    });

    // Toolbar Actions & Print Lifecycle (Desktop + MacBook + iPhone Safari)
    let savedTitleBeforePrint = document.title;
    let savedViewBeforePrint = null;

    function prepareForPrint() {
      savedTitleBeforePrint = document.title;
      const safeInv = (state.invoiceNo || 'Invoice').replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeClient = (state.clientName || 'Client').trim().slice(0, 28).replace(/[^a-zA-Z0-9_-]/g, '_');
      document.title = `Tax_Invoice_${safeInv}_${safeClient}`;

      // Ensure preview is visible on mobile Safari before print snapshot
      if (window.innerWidth <= 1050 && el.appShell.dataset.mobileView !== 'preview') {
        savedViewBeforePrint = el.appShell.dataset.mobileView;
        el.appShell.dataset.mobileView = 'preview';
      }
      el.previewPagesInner.style.transform = 'none';
      el.previewScaleWrap.style.width = '';
      el.previewScaleWrap.style.height = '';
    }

    function restoreAfterPrint() {
      document.title = savedTitleBeforePrint;
      if (savedViewBeforePrint) {
        el.appShell.dataset.mobileView = savedViewBeforePrint;
        savedViewBeforePrint = null;
      }
      requestAnimationFrame(applyZoom);
    }

    function triggerPrint() {
      prepareForPrint();
      window.print();
      setTimeout(restoreAfterPrint, 500);
    }

    window.addEventListener('beforeprint', prepareForPrint);
    window.addEventListener('afterprint', restoreAfterPrint);

    el.btnPrint.addEventListener('click', triggerPrint);
    el.btnPreviewPrint.addEventListener('click', triggerPrint);

    // Mobile Tab Switcher
    function setMobileView(view) {
      el.appShell.dataset.mobileView = view;
      const isPreview = view === 'preview';
      el.btnMobileEdit.classList.toggle('active', !isPreview);
      el.btnMobileEdit.setAttribute('aria-selected', String(!isPreview));
      el.btnMobilePreview.classList.toggle('active', isPreview);
      el.btnMobilePreview.setAttribute('aria-selected', String(isPreview));
      if (isPreview) {
        zoomMode = 'fit';
        requestAnimationFrame(() => {
          applyZoom();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }

    el.btnMobileEdit.addEventListener('click', () => setMobileView('edit'));
    el.btnMobilePreview.addEventListener('click', () => setMobileView('preview'));

    el.btnNew.addEventListener('click', () => {
      const currentSeller = { ...state.seller };
      const nextNo = incrementInvoiceNo(state.invoiceNo);
      state = createDefaultInvoice(currentSeller);
      state.invoiceNo = nextNo;
      state.invoiceDate = todayISODate();
      state.clientName = '';
      state.clientAddress = '';
      state.clientGstin = '';
      state.project = '';
      state.items = [{ id: uid(), description: '', hsn: '', qty: '', rate: '' }];
      syncFormInputs();
      renderPreview();
    });

    el.btnSave.addEventListener('click', () => {
      const calc = calculateTotals(state);
      const history = loadHistory();
      const entry = {
        savedId: uid(),
        savedAt: new Date().toISOString(),
        grandTotal: calc.grandTotal,
        data: JSON.parse(JSON.stringify(state))
      };

      const existingIdx = history.findIndex(
        (h) => h.data && h.data.invoiceNo === state.invoiceNo && h.data.clientName === state.clientName
      );
      if (existingIdx >= 0) {
        history[existingIdx] = entry;
      } else {
        history.unshift(entry);
      }
      saveHistory(history);
      updateHistoryBadge();

      const origText = el.btnSave.textContent;
      el.btnSave.textContent = 'Saved ✓';
      setTimeout(() => {
        el.btnSave.textContent = origText;
      }, 1200);
    });

    // History Modal
    el.btnHistory.addEventListener('click', () => {
      renderHistoryModal();
      el.historyModal.classList.remove('hidden');
    });

    el.btnCloseHistory.addEventListener('click', () => {
      el.historyModal.classList.add('hidden');
    });

    el.historyModal.addEventListener('click', (e) => {
      if (e.target === el.historyModal) el.historyModal.classList.add('hidden');
    });

    el.btnExportJson.addEventListener('click', () => {
      const payload = {
        exportedAt: new Date().toISOString(),
        draft: state,
        history: loadHistory()
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `the_art_kommune_invoices_${todayISODate()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    el.inpImportJson.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          if (Array.isArray(parsed.history)) {
            saveHistory(parsed.history);
          }
          if (parsed.draft && parsed.draft.items) {
            state = { ...createDefaultInvoice(loadSavedSeller()), ...parsed.draft };
            syncFormInputs();
            renderPreview();
          }
          renderHistoryModal();
          updateHistoryBadge();
        } catch {
          alert('Invalid backup JSON file.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Zoom Controls
    el.btnZoomOut.addEventListener('click', () => {
      const current = zoomMode === 'fit' ? getCurrentScale() : zoomMode;
      zoomMode = Math.max(0.28, round2(current - 0.1));
      applyZoom();
    });

    el.btnZoomIn.addEventListener('click', () => {
      const current = zoomMode === 'fit' ? getCurrentScale() : zoomMode;
      zoomMode = Math.min(1.4, round2(current + 0.1));
      applyZoom();
    });

    el.btnZoomFit.addEventListener('click', () => {
      zoomMode = 'fit';
      applyZoom();
    });

    window.addEventListener('resize', () => {
      if (zoomMode === 'fit') applyZoom();
    });
  }

  function incrementInvoiceNo(invNo) {
    // Increment leading serial in patterns like 09-2627 -> 10-2627
    const dashMatch = String(invNo || '').match(/^(\d+)(-.+)$/);
    if (dashMatch) {
      const next = String(Number(dashMatch[1]) + 1).padStart(dashMatch[1].length, '0');
      return `${next}${dashMatch[2]}`;
    }
    const match = String(invNo || '').match(/^(.*?)(\d+)([^\d]*)$/);
    if (!match) return invNo || '01';
    const [, prefix, numStr, suffix] = match;
    const nextNum = String(Number(numStr) + 1).padStart(numStr.length, '0');
    return `${prefix}${nextNum}${suffix}`;
  }

  function renderHistoryModal() {
    const history = loadHistory();
    if (!history.length) {
      el.historyList.innerHTML =
        '<p class="muted" style="text-align:center;padding:24px 0;">No saved invoices yet. Click <strong>Save</strong> in the top bar to store an invoice here.</p>';
      return;
    }

    el.historyList.innerHTML = '';
    history.forEach((entry, idx) => {
      const d = entry.data || {};
      const row = document.createElement('div');
      row.className = 'history-item';
      row.innerHTML = `
        <div class="history-meta">
          <h3>${escapeHtml(d.invoiceNo || 'No.')} · ${escapeHtml(d.clientName || 'Unnamed Client')}</h3>
          <p>${escapeHtml(d.project || 'No project')} · ${formatDisplayDate(d.invoiceDate)} · <strong>₹ ${formatINR(entry.grandTotal || 0)}</strong></p>
        </div>
        <div class="history-btns">
          <button type="button" class="btn btn-xs btn-secondary" data-hist-load="${idx}">Load</button>
          <button type="button" class="btn btn-xs btn-danger-ghost" data-hist-del="${idx}">Delete</button>
        </div>
      `;
      el.historyList.appendChild(row);
    });

    el.historyList.querySelectorAll('[data-hist-load]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.histLoad);
        const item = loadHistory()[idx];
        if (!item || !item.data) return;
        state = {
          ...createDefaultInvoice(loadSavedSeller()),
          ...item.data,
          seller: { ...DEFAULT_SELLER, ...(item.data.seller || {}) }
        };
        syncFormInputs();
        renderPreview();
        el.historyModal.classList.add('hidden');
      });
    });

    el.historyList.querySelectorAll('[data-hist-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.histDel);
        const list = loadHistory();
        list.splice(idx, 1);
        saveHistory(list);
        renderHistoryModal();
        updateHistoryBadge();
      });
    });
  }

  // Initialize
  bindEvents();
  syncFormInputs();
  renderPreview();
  requestAnimationFrame(applyZoom);
})();
