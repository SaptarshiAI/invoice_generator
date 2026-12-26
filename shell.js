// The controls around the document, shared by the invoice, proforma and quotation
// pages. Runs inside .app-shell before the document, so the page never paints without them.
(function () {
  const type = document.body.dataset.documentType || 'invoice';
  const isQuotation = type === 'quotation';
  const isProforma = type === 'proforma';
  const pages = [['invoice', 'index.html', 'Invoice'], ['proforma', 'proforma.html', 'Proforma'], ['quotation', 'quotation.html', 'Quotation']];
  const designs = [['porcelain', 'Porcelain'], ['corporate', 'Corporate Teal'], ['atelier', 'Atelier'], ['signal', 'Signal']];
  const states = Object.keys(InvoiceGST.states).sort()
    .map((code) => `<option value="${code}" ${code === '19' ? 'selected' : ''}>${InvoiceGST.stateLabel(code)}</option>`).join('');
  const icon = (paths) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const chevron = icon('<path d="m6 9 6 6 6-6"/>');
  const imageRow = (id, clearId, label, help, accept) => `
    <div class="image-row">
      <div><strong>${label}</strong><small>${help}</small></div>
      <label class="secondary-button small-button"><input class="visually-hidden" id="${id}" type="file" accept="${accept}" aria-label="Choose ${label.toLowerCase()}" /><span>Choose</span></label>
      <button class="ghost-button" id="${clearId}" type="button" aria-label="Remove ${label.toLowerCase()}">Remove</button>
    </div>`;

  document.currentScript.insertAdjacentHTML('beforebegin', `
    <header class="studio-bar">
      <nav class="document-nav" aria-label="Document type">
        ${pages.map(([id, href, label]) => `<a href="${href}" ${id === type ? 'aria-current="page"' : ''}>${label}</a>`).join('')}
      </nav>
      <div class="bar-title">
        <div><h1 id="documentTitle">New ${type}</h1><span class="badge" id="documentBadge" data-status="draft">Draft</span></div>
        <p id="saveState"></p>
      </div>
      <button class="ghost-button" id="newInvoice" type="button">${icon('<path d="M12 5v14M5 12h14"/>')}New ${type}</button>
      <div class="bar-actions">
        <button class="secondary-button" id="saveDraft" type="button">Save draft</button>
        <button class="secondary-button" id="printDraft" type="button">Print draft</button>
        <button class="primary-button" id="printInvoice" type="button">Finalize &amp; print</button>
      </div>
      <div class="view-switch" role="group" aria-label="Show">
        <button type="button" data-view="details" aria-pressed="true">Details</button>
        <button type="button" data-view="document" aria-pressed="false">${isQuotation ? 'Quotation' : isProforma ? 'Proforma' : 'Invoice'}</button>
      </div>
      <div class="print-feedback" id="printFeedback" tabindex="-1" hidden>
        <p id="printFeedbackMessage" role="alert"></p>
        <button class="secondary-button small-button" id="printSignIn" type="button" hidden>Go to sign-in</button>
        <button class="secondary-button small-button" id="printShowField" type="button" hidden>Show me</button>
        <button class="icon-button" id="printFeedbackClose" type="button" aria-label="Dismiss">${icon('<path d="M18 6 6 18M6 6l12 12"/>')}</button>
      </div>
    </header>

    <aside class="sidebar" aria-label="${isProforma ? 'Proforma invoice' : isQuotation ? 'Quotation' : 'Invoice'} details">
      <section class="panel" id="signInPanel">
        <h2>Sign in to save and finalize</h2>
        <p class="panel-help" id="cloudStatus" role="status">Connecting…</p>
        <form id="cloudSignIn" class="panel-form" hidden>
          <label class="field-label" for="cloudEmail">Your email</label>
          <input class="field-input" id="cloudEmail" type="email" autocomplete="email" value="wizardcogofficial@gmail.com" required />
          <button class="primary-button" type="submit">Send sign-in link</button>
        </form>
        <button class="secondary-button" id="cloudRetry" type="button" hidden>Try again</button>
      </section>

      <section class="panel" id="issuedPanel" hidden>
        <h2>This ${type}</h2>
        <label class="field-label" for="documentStatusSelect">Status</label>
        <select class="field-input" id="documentStatusSelect" disabled><option value="draft" hidden>Draft</option><option value="issued">${isQuotation ? 'Issued' : isProforma ? 'Awaiting payment' : 'Unpaid'}</option>${isQuotation ? '' : '<option value="paid">Paid</option>'}<option value="cancelled">Cancelled (number kept)</option></select>
        ${isProforma ? '<button class="primary-button" id="convertToInvoice" type="button" hidden>Create tax invoice from this</button>' : ''}
        <div id="releaseNumberGroup" class="panel-form" hidden>
          <button class="secondary-button" id="releaseNumber" type="button">Cancel &amp; reuse number</button>
          <p class="panel-help">Printed but never sent to the client? Cancel it here and the next ${type} you finalize gets this number.</p>
        </div>
      </section>

      <section class="panel" id="cloudWorkspace" hidden>
        <div class="panel-title"><h2>Saved ${type}s</h2><button class="ghost-button" id="openDocuments" type="button">View all</button></div>
        <div class="document-list" id="recentDocuments"></div>
        <p class="panel-help" id="nextCloudNumber">Next number is assigned when you finalize.</p>
      </section>

      <section class="panel">
        <h2>Client</h2>
        <label class="field-label" for="presetSelect">Start from a saved client</label>
        <select id="presetSelect" class="field-input"><option value="">Choose a saved preset</option></select>
        <label class="field-label" for="clientNameInput">Client name</label>
        <input class="field-input" id="clientNameInput" autocomplete="off" />
        <label class="field-label" for="clientAddressInput">Address</label>
        <textarea class="field-input" id="clientAddressInput" rows="3"></textarea>
        <label class="field-label" for="recipientTypeSelect">GST registration</label>
        <select class="field-input" id="recipientTypeSelect"><option value="registered">GST-registered</option><option value="unregistered">Unregistered (URP)</option><option value="uin">UIN holder</option></select>
        <div class="panel-form" id="clientGstinGroup">
          <label class="field-label" for="clientGstinInput">GSTIN / UIN</label>
          <input class="field-input" id="clientGstinInput" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="15" aria-describedby="clientGstinHint" />
          <p class="panel-help" id="clientGstinHint" hidden></p>
        </div>
        <label class="field-label" for="placeOfSupplySelect">Place of supply</label>
        <select class="field-input" id="placeOfSupplySelect">${states}</select>
        <div class="preset-save">
          <label class="field-label" for="presetName">Save as a preset for next time</label>
          <div><input id="presetName" class="field-input" autocomplete="off" placeholder="Preset name" /><button class="secondary-button" id="savePreset" type="button">Save</button></div>
        </div>
        <button class="ghost-button" id="importLocalPresets" type="button" hidden>Import presets from this browser</button>
      </section>

      <section class="panel">
        <div class="panel-title"><h2 id="designTitle">Design</h2><button class="ghost-button" id="resetDesign" type="button">Reset</button></div>
        <div class="design-options" id="templateOptions" role="radiogroup" aria-labelledby="designTitle">
          ${designs.map(([id, label]) => `<label class="design-option"><input class="visually-hidden" type="radio" name="template" value="${id}" ${id === 'porcelain' ? 'checked' : ''} /><span class="design-swatch design-${id}" aria-hidden="true"><i></i><i></i><i></i></span><span>${label}</span></label>`).join('')}
        </div>
      </section>

      <section class="panel">
        <h2>Tax${isQuotation ? '' : ' and copy'}</h2>
        <label class="field-label" for="reverseChargeSelect">Reverse charge</label>
        <select class="field-input" id="reverseChargeSelect"><option value="no">No</option><option value="yes">Yes, GST paid by recipient</option></select>
        ${isQuotation ? '' : '<label class="field-label" for="copyTypeSelect">Invoice copy</label><select class="field-input" id="copyTypeSelect"><option value="recipient">Original for Recipient</option><option value="supplier">Duplicate for Supplier</option></select>'}
        <label class="checkbox-label"><input id="eInvoiceEnabled" type="checkbox" /> Include e-invoice (IRP) details</label>
        <div class="panel-form" id="eInvoiceOptions" hidden>
          <p class="panel-help">Fill in the IRN and acknowledgement on the ${type}, then add the signed QR from your Invoice Registration Portal.</p>
          <label class="secondary-button file-button"><input class="visually-hidden" id="qrUpload" type="file" accept="image/png,image/jpeg" /><span>Choose signed QR image</span></label>
        </div>
      </section>

      <details class="panel" id="brandingPanel">
        <summary><h2>Your logo, signature and details</h2>${chevron}</summary>
        <div class="panel-form">
          ${imageRow('logoUpload', 'clearLogo', 'Logo', 'PNG, JPG or SVG', 'image/*')}
          ${imageRow('signatureUpload', 'clearSignature', 'Signature', 'Your authorised signatory', 'image/png,image/jpeg')}
          ${imageRow('imageUpload', 'clearImage', 'Cover image', 'Optional banner', 'image/*')}
          <button class="secondary-button" id="saveBusinessDefaults" type="button">Save business details as default</button>
          <p class="panel-help">Keeps the business name, address, GSTIN, contact details and signatory you typed on the ${type} for new documents.</p>
        </div>
      </details>

      <div class="account" id="account" hidden><span id="accountEmail"></span><button class="ghost-button" id="cloudSignOut" type="button">Sign out</button></div>
    </aside>

    <dialog class="documents-dialog" id="documentsDialog" aria-labelledby="documentsDialogTitle">
      <div class="panel-title"><h2 id="documentsDialogTitle">Saved ${type}s</h2><button class="icon-button" id="closeDocuments" type="button" aria-label="Close">${icon('<path d="M18 6 6 18M6 6l12 12"/>')}</button></div>
      <input class="field-input" id="documentSearch" type="search" placeholder="Search by client or number" aria-label="Search saved ${type}s" />
      <div class="filter-chips" id="documentFilters" role="group" aria-label="Filter by status">
        ${[['', 'All'], ['draft', 'Drafts'], ['issued', isQuotation ? 'Issued' : isProforma ? 'Awaiting payment' : 'Unpaid'], ...(isQuotation ? [] : [['paid', 'Paid']]), ['cancelled', 'Cancelled']].map(([value, label]) => `<button type="button" data-status="${value}" aria-pressed="${!value}">${label}</button>`).join('')}
      </div>
      <div class="document-list" id="documentResults"></div>
    </dialog>

    <div class="toast" id="toast" role="status" hidden><span id="toastMessage"></span><button class="ghost-button" id="toastAction" type="button" hidden></button></div>`);
})();
