(() => {
  'use strict';

  const STORAGE_KEYS = {
    DRAFT: 'tak_invoice_draft_v1',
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
      invoiceNo: '09-2627',
      invoiceDate: '2026-12-13',
      project: 'CHANDIGARH RAILWAY STATION',
      clientName: 'AHLUWALIACONTRACT (I) LTD',
      clientAddress: 'Lal Bahadur Shastri International Airport,\nVaranasi',
      clientGstin: '',
      items: [
        {
          id: uid(),
          description: 'Artwork & Custom Installation Services',
          hsn: '9701',
          qty: 1,
          rate: 10000
        }
      ],
      taxMode: 'IGST', // 'IGST' | 'CGST_SGST' | 'GST' | 'NONE'
      gstRate: 18,
      taxBasis: 'exclusive', // 'exclusive' | 'inclusive'
      roundOffMode: 'nearest', // 'nearest' | 'up' | 'down' | 'custom' | 'off'
      customRoundOff: 0,
      taxExtraWord: true,
      showZeroRoundOff: true,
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

  function formatSignedINR(num) {
    const rounded = round2(num);
    if (rounded > 0) return `+${formatINR(rounded)}`;
    if (rounded < 0) return `-${formatINR(Math.abs(rounded))}`;
    return '0.00';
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

  // Core GST / CGST / SGST / Roundoff Calculator
  function calculateTotals(invoice) {
    const itemsComputed = invoice.items.map((item) => {
      const qty = Math.max(0, Number(item.qty) || 0);
      const rate = Math.max(0, Number(item.rate) || 0);
      const amount = round2(qty * rate);
      return { ...item, qty, rate, amount };
    });

    const rawLineSum = round2(itemsComputed.reduce((sum, it) => sum + it.amount, 0));
    const effectiveRate = invoice.taxMode === 'NONE' ? 0 : Math.max(0, Number(invoice.gstRate) || 0);

    let taxableSubtotal = rawLineSum;
    let totalTax = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    let gst = 0;

    if (invoice.taxBasis === 'inclusive' && effectiveRate > 0) {
      taxableSubtotal = round2(rawLineSum / (1 + effectiveRate / 100));
      totalTax = round2(rawLineSum - taxableSubtotal);
    } else {
      taxableSubtotal = rawLineSum;
      totalTax = round2(taxableSubtotal * (effectiveRate / 100));
    }

    if (invoice.taxMode === 'CGST_SGST') {
      if (invoice.taxBasis === 'inclusive') {
        cgst = round2(totalTax / 2);
        sgst = round2(totalTax - cgst);
      } else {
        cgst = round2(taxableSubtotal * (effectiveRate / 200));
        sgst = round2(taxableSubtotal * (effectiveRate / 200));
        totalTax = round2(cgst + sgst);
      }
    } else if (invoice.taxMode === 'IGST') {
      igst = totalTax;
    } else if (invoice.taxMode === 'GST') {
      gst = totalTax;
    } else {
      totalTax = 0;
    }

    const rawGrandTotal = round2(taxableSubtotal + totalTax);

    let grandTotal = rawGrandTotal;
    let roundOff = 0;

    if (invoice.roundOffMode === 'custom') {
      const parsedCustom = Number(invoice.customRoundOff);
      roundOff = Number.isFinite(parsedCustom) ? round2(parsedCustom) : 0;
      grandTotal = round2(rawGrandTotal + roundOff);
    } else {
      if (invoice.roundOffMode === 'nearest') {
        grandTotal = Math.round(rawGrandTotal);
      } else if (invoice.roundOffMode === 'up') {
        grandTotal = Math.ceil(rawGrandTotal);
      } else if (invoice.roundOffMode === 'down') {
        grandTotal = Math.floor(rawGrandTotal);
      }
      grandTotal = round2(grandTotal);
      roundOff = round2(grandTotal - rawGrandTotal);
    }

    return {
      itemsComputed,
      rawLineSum,
      taxableSubtotal,
      effectiveRate,
      totalTax,
      cgst,
      sgst,
      igst,
      gst,
      rawGrandTotal,
      roundOff,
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
    selRoundoff: document.getElementById('sel-roundoff'),
    inpRoundoffAmount: document.getElementById('inp-roundoff-amount'),
    btnAutoRoundoff: document.getElementById('btn-auto-roundoff'),
    chkTaxExtraWord: document.getElementById('chk-tax-extra-word'),
    chkShowZeroRoundoff: document.getElementById('chk-show-zero-roundoff'),

    sumSubtotal: document.getElementById('sum-subtotal'),
    sumTaxLine1: document.getElementById('sum-tax-line-1'),
    sumTaxLabel1: document.getElementById('sum-tax-label-1'),
    sumTaxVal1: document.getElementById('sum-tax-val-1'),
    sumTaxLine2: document.getElementById('sum-tax-line-2'),
    sumTaxLabel2: document.getElementById('sum-tax-label-2'),
    sumTaxVal2: document.getElementById('sum-tax-val-2'),
    sumRoundoffLine: document.getElementById('sum-roundoff-line'),
    sumRoundoff: document.getElementById('sum-roundoff'),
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
    previewStage: document.getElementById('preview-stage'),
    previewScaleWrap: document.getElementById('preview-scale-wrap'),
    invoiceSheet: document.getElementById('invoice-sheet'),
    invLogoImg: document.getElementById('inv-logo-img'),
    pvClientName: document.getElementById('pv-client-name'),
    pvClientAddress: document.getElementById('pv-client-address'),
    pvClientGstinWrap: document.getElementById('pv-client-gstin-wrap'),
    pvClientGstin: document.getElementById('pv-client-gstin'),

    pvSellerAddr1: document.getElementById('pv-seller-addr1'),
    pvSellerAddr2: document.getElementById('pv-seller-addr2'),
    pvSellerMobile: document.getElementById('pv-seller-mobile'),
    pvSellerGstin: document.getElementById('pv-seller-gstin'),
    pvSellerState: document.getElementById('pv-seller-state'),
    pvSellerStateCode: document.getElementById('pv-seller-state-code'),
    pvSellerEmail: document.getElementById('pv-seller-email'),

    pvProject: document.getElementById('pv-project'),
    pvInvoiceNo: document.getElementById('pv-invoice-no'),
    pvInvoiceDate: document.getElementById('pv-invoice-date'),

    invWatermark: document.getElementById('inv-watermark'),
    invWatermarkImg: document.getElementById('inv-watermark-img'),
    pvItemsRows: document.getElementById('pv-items-rows'),
    pvTotalsRows: document.getElementById('pv-totals-rows'),
    pvAmountWords: document.getElementById('pv-amount-words'),
    pvDeclaration: document.getElementById('pv-declaration'),
    pvForCompany: document.getElementById('pv-for-company'),
    pvSignImg: document.getElementById('pv-sign-img'),
    pvSignatoryLabel: document.getElementById('pv-signatory-label'),
    pvFooterAddress: document.getElementById('pv-footer-address'),
    pvFooterGstin: document.getElementById('pv-footer-gstin'),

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
    el.selRoundoff.value = state.roundOffMode;
    if (state.roundOffMode === 'custom') {
      el.inpRoundoffAmount.value = Number.isFinite(Number(state.customRoundOff)) ? state.customRoundOff : 0;
    }
    el.chkTaxExtraWord.checked = Boolean(state.taxExtraWord);
    el.chkShowZeroRoundoff.checked = Boolean(state.showZeroRoundOff);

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
          <textarea rows="2" data-field="description" data-idx="${index}" placeholder="Enter artwork, goods, or service description...">${escapeHtml(item.description || '')}</textarea>
        </div>
        <div class="item-metrics-grid">
          <div class="field">
            <label>HSN</label>
            <input type="text" data-field="hsn" data-idx="${index}" value="${escapeAttr(item.hsn || '')}" placeholder="9701" />
          </div>
          <div class="field">
            <label>Qty</label>
            <input type="number" step="any" min="0" data-field="qty" data-idx="${index}" value="${item.qty}" />
          </div>
          <div class="field">
            <label>Rate (INR)</label>
            <input type="number" step="any" min="0" data-field="rate" data-idx="${index}" value="${item.rate}" />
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

    const roundoffActive = state.roundOffMode !== 'off';
    const showRoundOffRow = roundoffActive && (state.showZeroRoundOff || calc.roundOff !== 0 || state.roundOffMode === 'custom');
    el.sumRoundoffLine.classList.toggle('hidden', !roundoffActive);
    el.sumRoundoff.textContent = `₹ ${formatSignedINR(calc.roundOff)}`;
    el.sumTotal.textContent = `₹ ${formatINR(calc.grandTotal)}`;
    if (el.mobileTotalPill) {
      el.mobileTotalPill.textContent = `₹ ${formatINR(calc.grandTotal)}`;
    }

    if (document.activeElement !== el.inpRoundoffAmount) {
      el.inpRoundoffAmount.value = calc.roundOff.toFixed(2);
    }

    // Update Sheet Header & Parties (fixed logo)
    el.invLogoImg.src = DEFAULT_LOGO_SRC;
    el.pvClientName.textContent = state.clientName || '';
    el.pvClientAddress.textContent = state.clientAddress || '';

    const cleanClientGstin = (state.clientGstin || '').trim();
    if (cleanClientGstin) {
      el.pvClientGstinWrap.classList.remove('hidden');
      el.pvClientGstin.textContent = cleanClientGstin;
    } else {
      el.pvClientGstinWrap.classList.add('hidden');
    }

    el.pvSellerAddr1.textContent = state.seller.addr1 || '';
    el.pvSellerAddr2.textContent = state.seller.addr2 || '';
    el.pvSellerMobile.textContent = state.seller.mobile || '';
    el.pvSellerGstin.textContent = state.seller.gstin || '';
    el.pvSellerState.textContent = state.seller.state || '';
    el.pvSellerStateCode.textContent = state.seller.stateCode || '';
    el.pvSellerEmail.textContent = state.seller.email || '';

    el.pvProject.textContent = state.project || '';
    el.pvInvoiceNo.textContent = state.invoiceNo || '';
    el.pvInvoiceDate.textContent = formatDisplayDate(state.invoiceDate);

    // Fixed Center Watermark
    el.invWatermark.classList.remove('hidden');
    el.invWatermarkImg.src = DEFAULT_LOGO_SRC;
    el.invWatermarkImg.style.opacity = '0.13';
    el.invWatermarkImg.style.width = '58%';

    // Line Items on Sheet
    el.pvItemsRows.innerHTML = '';
    calc.itemsComputed.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'inv-item-row';
      const sno = String(idx + 1).padStart(2, '0');
      row.innerHTML = `
        <div class="col-sno">${sno}</div>
        <div class="col-desc">${escapeHtml(item.description || '')}</div>
        <div class="col-hsn">${escapeHtml(item.hsn || '')}</div>
        <div class="col-qty">${item.qty ? item.qty : ''}</div>
        <div class="col-rate">${item.rate ? formatINR(item.rate) : ''}</div>
        <div class="col-amt">${item.amount ? formatINR(item.amount) : ''}</div>
      `;
      el.pvItemsRows.appendChild(row);
    });

    // Totals Rows on Sheet
    const totalsHtml = [];
    totalsHtml.push(`
      <div class="inv-total-row">
        <div class="inv-total-label">Subtotal</div>
        <div class="inv-total-val">${formatINR(calc.taxableSubtotal)}</div>
      </div>
    `);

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

    if (showRoundOffRow) {
      totalsHtml.push(`
        <div class="inv-total-row is-roundoff">
          <div class="inv-total-label">Round Off</div>
          <div class="inv-total-val">${formatSignedINR(calc.roundOff)}</div>
        </div>
      `);
    }

    totalsHtml.push(`
      <div class="inv-total-row is-grand">
        <div class="inv-total-label">Total amount (INR)</div>
        <div class="inv-total-val">${formatINR(calc.grandTotal)}</div>
      </div>
    `);

    el.pvTotalsRows.innerHTML = totalsHtml.join('');

    // Words, Declaration, Signatory, Footer
    el.pvAmountWords.textContent = state.amountWords || '';
    el.pvDeclaration.textContent = state.seller.declaration || '';
    el.pvForCompany.textContent = `For ${state.seller.name || 'The Art Kommune'}`;
    el.pvSignatoryLabel.textContent = state.seller.signatoryLabel || 'Authorised signatory';

    if (state.seller.signDataUrl) {
      el.pvSignImg.src = state.seller.signDataUrl;
      el.pvSignImg.classList.remove('hidden');
    } else {
      el.pvSignImg.classList.add('hidden');
    }

    const fullAddr = [state.seller.addr1, state.seller.addr2].filter(Boolean).join(', ');
    el.pvFooterAddress.textContent = fullAddr;
    el.pvFooterGstin.textContent = state.seller.gstin || '';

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
    const sheetWidthPx = el.invoiceSheet.offsetWidth || 794;
    const stageWidth = Math.max(200, el.previewStage.clientWidth - getStagePaddingX());
    return Math.min(1, Math.max(0.28, stageWidth / sheetWidthPx));
  }

  function applyZoom() {
    const sheetWidthPx = el.invoiceSheet.offsetWidth || 794;
    const naturalHeight = el.invoiceSheet.offsetHeight || 1122;
    let scale = 1;

    if (zoomMode === 'fit') {
      if (el.previewStage.clientWidth <= 0) return;
      scale = getCurrentScale();
      el.zoomLabel.textContent = `Fit (${Math.round(scale * 100)}%)`;
    } else {
      scale = zoomMode;
      el.zoomLabel.textContent = `${Math.round(scale * 100)}%`;
    }

    el.invoiceSheet.style.transform = `scale(${scale})`;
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
        state.items[idx][field] = target.value === '' ? 0 : Number(target.value);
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
      const lastHsn = state.items.length ? state.items[state.items.length - 1].hsn : '9701';
      state.items.push({
        id: uid(),
        description: '',
        hsn: lastHsn || '9701',
        qty: 1,
        rate: 0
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

    el.selRoundoff.addEventListener('change', () => {
      const prevCalc = calculateTotals(state);
      state.roundOffMode = el.selRoundoff.value;
      if (state.roundOffMode === 'custom') {
        state.customRoundOff = prevCalc.roundOff;
        el.inpRoundoffAmount.value = prevCalc.roundOff.toFixed(2);
        el.inpRoundoffAmount.focus();
        el.inpRoundoffAmount.select();
      }
      renderPreview();
    });

    el.inpRoundoffAmount.addEventListener('input', () => {
      state.roundOffMode = 'custom';
      el.selRoundoff.value = 'custom';
      const val = el.inpRoundoffAmount.value.trim();
      const parsed = Number(val);
      state.customRoundOff = val === '' || val === '-' || !Number.isFinite(parsed) ? 0 : parsed;
      renderPreview();
    });

    el.btnAutoRoundoff.addEventListener('click', () => {
      state.roundOffMode = 'nearest';
      el.selRoundoff.value = 'nearest';
      renderPreview();
    });

    el.chkTaxExtraWord.addEventListener('change', () => {
      state.taxExtraWord = el.chkTaxExtraWord.checked;
      renderPreview();
    });

    el.chkShowZeroRoundoff.addEventListener('change', () => {
      state.showZeroRoundOff = el.chkShowZeroRoundoff.checked;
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

    // Toolbar Actions
    function triggerPrint() {
      const prevTitle = document.title;
      const safeInv = (state.invoiceNo || 'Invoice').replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeClient = (state.clientName || 'Client').trim().slice(0, 28).replace(/[^a-zA-Z0-9_-]/g, '_');
      document.title = `Tax_Invoice_${safeInv}_${safeClient}`;
      window.print();
      setTimeout(() => {
        document.title = prevTitle;
      }, 400);
    }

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
      state.items = [{ id: uid(), description: '', hsn: '9701', qty: 1, rate: 0 }];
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
