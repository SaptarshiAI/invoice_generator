const invoicePage = document.getElementById("invoicePage");
const templateInputs = [...document.querySelectorAll('input[name="template"]')];
const logoUpload = document.getElementById("logoUpload");
const imageUpload = document.getElementById("imageUpload");
const logoBox = document.getElementById("logoBox");
const imageStrip = document.getElementById("imageStrip");
const lineItems = document.getElementById("lineItems");
const subtotal = document.getElementById("subtotal");
const grandTotal = document.getElementById("grandTotal");
const taxAmount = document.getElementById("taxAmount");
const presetName = document.getElementById("presetName");
const presetSelect = document.getElementById("presetSelect");

const defaultDocumentTitle = document.title;
const defaultTemplate = "porcelain";
const documentType = ["quotation", "proforma"].includes(document.body.dataset.documentType)
  ? document.body.dataset.documentType
  : "invoice";
const isQuotation = documentType === "quotation";
const isProforma = documentType === "proforma";
const statusLabels = {
  draft: "Draft",
  issued: isQuotation ? "Issued" : isProforma ? "Awaiting payment" : "Unpaid",
  paid: "Paid",
  cancelled: "Cancelled",
};
const sampleClientName = getPresetFieldText("clientName");
const proformaHandoffKey = "invoice-from-proforma";
const storageKey = `${documentType}-studio-presets`;
const presetTypes = ["invoice", "proforma", "quotation"];
const presetTypeLabels = { invoice: "Invoice presets", proforma: "Proforma presets", quotation: "Quotation presets" };
const wizardCogLogo = "assets/wizardcoglogo-transparent-cropped.png";
const cloud = window.invoiceCloud;
let currentDocument = null;
let cloudPresets = null;
let lastCloudUser = null;
let documentDirty = false;
let presetUntouched = false;
let savedDocuments = [];
let documentFilter = "";
let placeOfSupplyTouched = false;
let totalsBreakdown;
let isFinalizing = false;
let draftSave = null;
let paidFromProforma = false;
let pendingPaidId = null;
const templateClasses = [
  "template-corporate",
  "template-atelier",
  "template-signal",
  "template-porcelain",
];
const wizardCogDefaults = {
  brandLabel: "ERP That Works Like Magic",
  brandName: "WizardCog",
  footerMessage: "Let's build what's next.",
  invoiceType: isQuotation ? "Quotation" : isProforma ? "Proforma Invoice" : "Tax Invoice",
  invoiceNumber: "DRAFT",
  invoiceStatus: "Draft",
  senderName: "WIZARDCOG",
  supplierGstin: "19AAFFW5069E1ZV",
  supplierState: "West Bengal (19)",
  clientGstin: "",
  clientState: "West Bengal (19)",
  copyType: isQuotation ? "Quotation — not a tax invoice" : isProforma ? "Proforma — not a tax invoice" : "Original for Recipient",
  deliveryAddress: "Same as billing address",
  signatoryName: "",
  senderAddress: "7, Block-1, Flat - 7A, Om Residency, 83A, Cossipore Road, 4B bus stand, Cossipore, Kolkata, Kolkata, West Bengal, 700002",
  notes: isQuotation
    ? "Thank you for considering WizardCog. This quotation is valid for 15 days from the issue date. Please contact us to confirm acceptance."
    : isProforma
      ? "This is a proforma invoice, not a tax invoice. A GST tax invoice will be issued on receipt of payment / supply of services."
      : "Thank you for choosing WizardCog. Payment can be made by bank transfer.",
  bankName: isQuotation ? "To be agreed upon acceptance" : "Karur Vysya Bank",
  accountNumber: isQuotation ? "To be confirmed" : "3101135000023718",
  ifscCode: isQuotation ? "As listed above" : "KVBL0003101",
  ...(isQuotation ? { upiId: "Written confirmation required" } : {}),
  supportEmail: "support@wizardcog.com",
  phoneNumber: "+91-7001656375",
  domain: "wizardcog.com",
};
const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function cleanNumber(value) {
  const parsed = Number(String(value).replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatCurrency(value) {
  return currency.format(value);
}

function addDays(date, days) {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + days);
  return nextDate;
}

function formatInvoiceDate(date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function cleanInvoiceFileName(invoiceNumber) {
  return invoiceNumber.replace(/^#/, "").replace(/[\\/:*?"<>|]/g, "-").trim() || documentType;
}

function setInvoiceDates(issueDate = new Date()) {
  setPresetField("issueDate", formatInvoiceDate(issueDate));
  setPresetField("dueDate", formatInvoiceDate(addDays(issueDate, 15)));
}

function setStatus(message, { tone = "", action, onAction } = {}) {
  const toast = document.getElementById("toast");
  const button = document.getElementById("toastAction");
  document.getElementById("toastMessage").textContent = message;
  toast.dataset.tone = tone;
  button.hidden = !action;
  button.textContent = action || "";
  button.onclick = () => { hideStatus(); onAction?.(); };
  toast.hidden = false;
  window.clearTimeout(setStatus.timer);
  // Errors stay until they are dismissed or replaced.
  if (tone !== "error") setStatus.timer = window.setTimeout(hideStatus, action ? 7000 : 3000);
}

function hideStatus() {
  document.getElementById("toast").hidden = true;
}

function markDirty() {
  documentDirty = true;
  presetUntouched = false;
  renderSaveState();
}

// True when leaving this document would lose something the person typed.
function hasUnsavedWork() {
  return documentDirty && !presetUntouched && (!currentDocument || currentDocument.status === "draft");
}

async function confirmLeaving(action) {
  if (!hasUnsavedWork()) return true;
  return askToConfirm(`Leave without saving?\n\nThe changes to this ${documentType} aren’t saved. Go back and select Save draft to keep them.`, action);
}

function calculateTotals() {
  let subtotalPaise = 0;

  lineItems.querySelectorAll(".line-item").forEach((row) => {
    const qty = cleanNumber(row.querySelector('[data-number="qty"]').textContent);
    const rate = cleanNumber(row.querySelector('[data-number="rate"]').textContent);
    const lineTotalPaise = InvoiceGST.lineTotalPaise(qty, rate);
    row.querySelector(".line-total").textContent = formatCurrency(lineTotalPaise / 100);
    subtotalPaise += lineTotalPaise;
  });

  const supplierGstin = getPresetFieldText('supplierGstin').toUpperCase();
  const supplierState = supplierGstin.slice(0, 2) || '19';
  const supplyState = document.getElementById('placeOfSupplySelect')?.value || '19';
  const reverseCharge = document.getElementById('reverseChargeSelect')?.value === 'yes';
  totalsBreakdown = InvoiceGST.breakdown(subtotalPaise, supplierState, supplyState, reverseCharge);
  subtotal.textContent = formatCurrency(subtotalPaise / 100);
  taxAmount.textContent = formatCurrency(totalsBreakdown.gstPaise / 100);
  grandTotal.textContent = formatCurrency(totalsBreakdown.totalPaise / 100);
  document.getElementById('cgstAmount').textContent = formatCurrency(totalsBreakdown.cgstPaise / 100);
  document.getElementById('sgstAmount').textContent = formatCurrency(totalsBreakdown.sgstPaise / 100);
  document.getElementById('igstAmount').textContent = formatCurrency(totalsBreakdown.igstPaise / 100);
  document.getElementById('cgstRow').hidden = totalsBreakdown.interstate;
  document.getElementById('sgstRow').hidden = totalsBreakdown.interstate;
  document.getElementById('igstRow').hidden = !totalsBreakdown.interstate;
  document.getElementById('sgstRow').querySelector('span').textContent = ['04', '26', '31', '35', '38', '97'].includes(supplierState) ? 'UTGST (9%)' : 'SGST (9%)';
  document.getElementById('placeOfSupply').textContent = InvoiceGST.stateLabel(supplyState);
  document.getElementById('reverseChargeText').textContent = reverseCharge ? 'Yes' : 'No';
  document.getElementById('gstPaymentNote').textContent = reverseCharge
    ? 'GST shown above is payable by the recipient under reverse charge and is excluded from the amount due.'
    : 'GST is payable by the supplier.';
  setPresetField('supplierState', InvoiceGST.stateLabel(supplierState));
}

function readFileAsDataUrl(file, callback) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => callback(reader.result);
  reader.readAsDataURL(file);
}

function setLogo(src) {
  logoBox.innerHTML = "";
  const img = document.createElement("img");
  img.alt = "Uploaded logo";
  img.src = src;
  logoBox.appendChild(img);
  renderImageControls();
}

function clearLogo() {
  logoBox.innerHTML = "<span>Logo</span>";
  renderImageControls();
}

function setCoverImage(src) {
  imageStrip.classList.remove("is-empty");
  imageStrip.innerHTML = "";
  const img = document.createElement("img");
  img.alt = `Uploaded ${documentType} visual`;
  img.src = src;
  imageStrip.appendChild(img);
  renderImageControls();
}

function clearCoverImage() {
  imageStrip.classList.add("is-empty");
  imageStrip.innerHTML = "<span>Optional image area</span>";
  renderImageControls();
}

function renderImageControls() {
  for (const [box, uploadId, clearId] of [[logoBox, "logoUpload", "clearLogo"], [imageStrip, "imageUpload", "clearImage"], [document.getElementById("signatureImage"), "signatureUpload", "clearSignature"]]) {
    const hasImage = Boolean(box.querySelector("img"));
    document.getElementById(clearId).hidden = !hasImage;
    document.getElementById(uploadId).nextElementSibling.textContent = hasImage ? "Replace" : "Choose";
  }
}

function setPresetField(name, value) {
  invoicePage.querySelectorAll(`[data-preset-field="${name}"]`).forEach((field) => {
    field.innerHTML = sanitizeEditableHtml(value);
  });
}

function sanitizeEditableHtml(value) {
  const template = document.createElement('template');
  template.innerHTML = String(value ?? '');
  const allowed = new Set(['BR', 'DIV', 'P', 'B', 'STRONG', 'I', 'EM', 'U', 'SPAN']);
  template.content.querySelectorAll('*').forEach(element => {
    if (!allowed.has(element.tagName)) element.replaceWith(document.createTextNode(element.textContent));
    else [...element.attributes].forEach(attribute => element.removeAttribute(attribute.name));
  });
  return template.innerHTML;
}

function getPresetFieldText(name) {
  return invoicePage.querySelector(`[data-preset-field="${name}"]`)?.textContent.trim() || "";
}

function applyWizardCogDefaults() {
  Object.entries(wizardCogDefaults).forEach(([key, value]) => setPresetField(key, value));
  setPresetField("invoiceNumber", "DRAFT");
  setInvoiceDates();
  presetName.value = "";
  setLogo(wizardCogLogo);
  clearCoverImage();
}

function addLineItem(description = "New service", qty = "1", rate = "0", sac = "998313") {
  const row = document.createElement("div");
  row.className = "line-item";
  row.innerHTML = `
    <div class="item-description"><div contenteditable="true" data-item-description></div><small class="item-classification">SAC <span contenteditable="true" data-item-sac></span><span class="item-gst-rate">GST 18%</span></small></div>
    <div contenteditable="true" data-number="qty"></div>
    <div contenteditable="true" data-number="rate"></div>
    <div class="line-total">₹0</div>
    <button class="remove-line" type="button" aria-label="Remove line item">&times;</button>
  `;
  row.querySelector('[data-item-description]').innerHTML = sanitizeEditableHtml(description);
  row.querySelector('[data-item-sac]').textContent = sac;
  row.querySelector('[data-number="qty"]').textContent = String(cleanNumber(qty));
  row.querySelector('[data-number="rate"]').textContent = String(cleanNumber(rate));
  lineItems.appendChild(row);
  calculateTotals();
  return row;
}

// Presets from every document type, so a client set up once can be reused on any page.
function getPresets() {
  if (cloud.user && cloudPresets) return cloudPresets;
  return presetTypes.flatMap(type => Object.entries(getLocalPresets(type)).map(([name, snapshot]) => ({ type, name, snapshot })));
}

function getLocalPresets(type = documentType) {
  try {
    return JSON.parse(localStorage.getItem(`${type}-studio-presets`)) || {};
  } catch {
    return {};
  }
}

// Keep the client, services, design and tax settings, but use this page's own
// title, copy label and notes (and payment wording when a quotation is involved).
function adaptPresetSnapshot(preset) {
  if (preset.type === documentType) return preset.snapshot;
  const snapshot = structuredClone(preset.snapshot);
  const keys = ['invoiceType', 'copyType', 'notes'];
  if (isQuotation || preset.type === 'quotation') keys.push('bankName', 'accountNumber', 'ifscCode', 'upiId');
  snapshot.fields = { ...snapshot.fields };
  keys.forEach(key => {
    if (key in wizardCogDefaults) snapshot.fields[key] = wizardCogDefaults[key];
    else delete snapshot.fields[key];
  });
  return snapshot;
}

function savePresets(presets) {
  localStorage.setItem(storageKey, JSON.stringify(presets));
}

function collectInvoiceState() {
  const fields = {};
  invoicePage.querySelectorAll("[data-preset-field]").forEach((field) => {
    fields[field.dataset.presetField] = field.innerHTML;
  });

  const items = [...lineItems.querySelectorAll(".line-item")].map((row) => ({
    description: row.querySelector('[data-item-description]').innerHTML,
    qty: String(cleanNumber(row.querySelector('[data-number="qty"]').textContent)),
    rate: String(cleanNumber(row.querySelector('[data-number="rate"]').textContent)),
    sac: row.querySelector('[data-item-sac]').textContent.trim(),
  }));

  return {
    template: invoicePage.className.match(/template-\w+/)?.[0]?.replace("template-", "") || defaultTemplate,
    fields,
    items,
    logo: logoBox.querySelector("img")?.src || "",
    cover: imageStrip.querySelector("img")?.src || "",
    signature: document.getElementById('signatureImage').querySelector('img')?.src || '',
    taxSettings: {
      placeOfSupply: document.getElementById('placeOfSupplySelect').value,
      reverseCharge: document.getElementById('reverseChargeSelect').value === 'yes',
      recipientType: document.getElementById('recipientTypeSelect').value,
    },
    totals: totalsBreakdown,
    einvoice: {
      enabled: document.getElementById('eInvoiceEnabled').checked,
      qr: document.getElementById('irnQr').querySelector('img')?.src || '',
    },
    paidFromProforma,
  };
}

function applyInvoiceState(state, options = {}) {
  if (!state) return;
  hideStatus(); // An undo there belongs to the document being replaced.
  setDocumentLocked(false);
  applyTemplate(state.template || defaultTemplate);

  Object.entries({ ...wizardCogDefaults, ...state.fields }).forEach(([key, value]) => {
    setPresetField(key, value);
  });

  if (Array.isArray(state.items) && state.items.length) {
    lineItems.innerHTML = "";
    state.items.forEach((item) => addLineItem(item.description, item.qty, item.rate, item.sac || '998313'));
  }

  if (state.logo) {
    setLogo(state.logo);
  } else {
    clearLogo();
  }
  if (state.cover) {
    setCoverImage(state.cover);
  } else {
    clearCoverImage();
  }
  setSignature(state.signature || '');
  setQrImage(state.einvoice?.qr || '');
  document.getElementById('eInvoiceEnabled').checked = Boolean(state.einvoice?.enabled);
  document.getElementById('einvoiceDetails').hidden = !state.einvoice?.enabled;
  renderEInvoiceOptions();
  document.getElementById('placeOfSupplySelect').value = state.taxSettings?.placeOfSupply || '19';
  document.getElementById('reverseChargeSelect').value = state.taxSettings?.reverseCharge ? 'yes' : 'no';
  document.getElementById('recipientTypeSelect').value = state.taxSettings?.recipientType || 'registered';
  const copySelect = document.getElementById('copyTypeSelect');
  if (copySelect) copySelect.value = getPresetFieldText('copyType') === 'Duplicate for Supplier' ? 'supplier' : 'recipient';
  placeOfSupplyTouched = Boolean(state.taxSettings);
  paidFromProforma = Boolean(options.document && state.paidFromProforma);
  if (!options.document) {
    currentDocument = null;
    setPresetField('invoiceNumber', 'DRAFT');
    setInvoiceDates();
  } else if (currentDocument?.status === 'draft') {
    // A reopened draft shows today's dates; issued documents keep their stored dates.
    setInvoiceDates();
  }
  calculateTotals();
  syncClientInputs();
  renderDocumentState();
}

function refreshPresetSelect() {
  const presets = getPresets();
  presetSelect.innerHTML = '<option value="">Choose a saved preset</option>';
  [documentType, ...presetTypes.filter((type) => type !== documentType)].forEach((type) => {
    const names = presets.filter((preset) => preset.type === type).map((preset) => preset.name).sort();
    if (!names.length) return;
    const group = document.createElement("optgroup");
    group.label = presetTypeLabels[type];
    names.forEach((name) => group.append(new Option(name, presetKey(type, name))));
    presetSelect.appendChild(group);
  });
  document.getElementById("importLocalPresets").hidden = !cloud.user
    || Object.keys(getLocalPresets()).every((name) => presets.some((preset) => preset.type === documentType && preset.name === name));
}

function presetKey(type, name) {
  return `${type}:${name}`;
}

function applyTemplate(template, options = {}) {
  const requestedTemplate = template === "wizardcog" ? "corporate" : template;
  const normalizedTemplate = templateClasses.includes(`template-${requestedTemplate}`)
    ? requestedTemplate
    : defaultTemplate;
  invoicePage.classList.remove(...[...invoicePage.classList].filter((name) => name.startsWith("template-")));
  invoicePage.classList.add(`template-${normalizedTemplate}`);
  templateInputs.forEach((input) => { input.checked = input.value === normalizedTemplate; });
  if (options.applyDefaults) {
    applyWizardCogDefaults();
  }
}

templateInputs.forEach((input) => input.addEventListener("change", () => {
  applyTemplate(input.value);
  markDirty();
}));

function onImageChosen(inputId, apply) {
  const input = document.getElementById(inputId);
  input.addEventListener("change", () => {
    readFileAsDataUrl(input.files[0], (src) => {
      apply(src);
      markDirty();
    });
    input.value = ""; // Choosing the same file again should still work.
  });
}

onImageChosen("logoUpload", setLogo);
onImageChosen("imageUpload", setCoverImage);
onImageChosen("signatureUpload", setSignature);
onImageChosen("qrUpload", setQrImage);

for (const [id, clear, focusId] of [["clearLogo", clearLogo, "logoUpload"], ["clearImage", clearCoverImage, "imageUpload"], ["clearSignature", () => setSignature(""), "signatureUpload"]]) {
  document.getElementById(id).addEventListener("click", () => {
    clear();
    markDirty();
    document.getElementById(focusId).focus();
  });
}

document.getElementById("printInvoice").addEventListener("click", finalizeAndPrint);
document.getElementById('printSignIn').addEventListener('click', () => revealField(document.getElementById('cloudEmail')));
document.getElementById('printFeedbackClose').addEventListener('click', () => { document.getElementById('printFeedback').hidden = true; });
document.getElementById('printDraft').addEventListener('click', () => {
  document.getElementById('printFeedback').hidden = true;
  if (!currentDocument || currentDocument.status === 'draft') setInvoiceDates();
  renderDocumentState();
  document.title = `Draft-${documentType}`;
  window.print();
});

window.addEventListener("afterprint", () => {
  document.title = defaultDocumentTitle;
});

async function leaveFor(open, action) {
  if (!await confirmLeaving(action)) return;
  documentDirty = false;
  open();
}

document.getElementById("newInvoice").addEventListener("click", () => leaveFor(() => window.location.reload(), `Start new ${documentType}`));

document.querySelector(".document-nav").addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || !hasUnsavedWork()) return;
  event.preventDefault();
  leaveFor(() => window.location.assign(link.href), `Open ${link.textContent.toLowerCase()}`);
});

window.addEventListener("beforeunload", (event) => {
  if (hasUnsavedWork()) event.preventDefault();
});

// On small screens the details and the document are shown one at a time.
function setView(view) {
  document.querySelector(".app-shell").dataset.view = view;
  document.querySelectorAll(".view-switch button").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  });
}

document.querySelector(".view-switch").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button) setView(button.dataset.view);
});

function revealField(field) {
  setView(field.closest(".sidebar") ? "details" : "document");
  field.scrollIntoView({ block: "center" });
  field.focus({ preventScroll: true });
}

document.getElementById("resetDesign").addEventListener("click", async () => {
  if (!await askToConfirm("Reset the design and business details?\n\nThis puts back the Porcelain design and WizardCog’s standard logo, contact details, bank details and notes, and clears the client’s GSTIN. Services stay as they are.", "Reset")) return;
  applyTemplate(defaultTemplate, { applyDefaults: true });
  clearCoverImage();
  currentDocument = null;
  paidFromProforma = false;
  calculateTotals();
  syncClientInputs();
  renderDocumentState();
  markDirty();
  setStatus("Design and business details reset");
});

document.getElementById("savePreset").addEventListener("click", async () => {
  const name = presetName.value.trim();
  if (!name) {
    setStatus("Name the preset first");
    presetName.focus();
    return;
  }
  if (getPresets().some((preset) => preset.type === documentType && preset.name === name)
    && !await askToConfirm(`Replace the preset “${name}”?\n\nIt will be overwritten with what’s on this ${documentType} now.`, "Replace preset")) return;

  try {
    const state = collectInvoiceState();
    if (cloud.user) {
      await cloud.savePreset(documentType, name, state);
      await refreshCloudData();
    } else {
      const presets = getLocalPresets();
      presets[name] = state;
      savePresets(presets);
      refreshPresetSelect();
    }
    presetSelect.value = presetKey(documentType, name);
    setStatus(cloud.user ? 'Preset saved' : 'Preset saved in this browser');
  } catch (error) { showCloudError(error); }
});

presetSelect.addEventListener("change", async () => {
  const key = presetSelect.value;
  const preset = getPresets().find((entry) => presetKey(entry.type, entry.name) === key);
  if (!preset) return;
  if (hasUnsavedWork() && !await askToConfirm(`Replace what’s on this ${documentType}?\n\n“${preset.name}” will be loaded over changes you haven’t saved. Go back and select Save draft to keep them.`, "Load preset")) {
    presetSelect.value = "";
    return;
  }
  presetName.value = preset.name;
  applyInvoiceState(adaptPresetSnapshot(preset));
  presetSelect.value = key;
  markDirty();
  presetUntouched = true;
  setStatus(preset.type === documentType ? "Preset loaded" : `${presetTypeLabels[preset.type].replace(/s$/, "")} loaded`);
});

invoicePage.addEventListener("input", (event) => {
  const presetField = event.target.closest("[data-preset-field]");
  if (presetField) {
    invoicePage
      .querySelectorAll(`[data-preset-field="${presetField.dataset.presetField}"]`)
      .forEach((field) => {
        if (field !== presetField) field.innerHTML = presetField.innerHTML;
      });
  }
  if (presetField?.dataset.presetField === 'clientGstin') syncRecipientGstin();
  calculateTotals();
  syncClientInputs();
  renderDocumentTitle();
  markDirty();
});

// These hold one value each, so Enter finishes editing instead of adding a line.
invoicePage.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || !event.target.matches("[data-number], [data-item-sac]")) return;
  event.preventDefault();
  event.target.blur();
});

// The client fields beside the document write to the same places on it.
const clientInputs = {
  clientName: document.getElementById("clientNameInput"),
  clientAddress: document.getElementById("clientAddressInput"),
  clientGstin: document.getElementById("clientGstinInput"),
};

function getPresetFieldLines(name) {
  const copy = document.createElement("template");
  copy.innerHTML = invoicePage.querySelector(`[data-preset-field="${name}"]`).innerHTML;
  copy.content.querySelectorAll("br").forEach((node) => node.replaceWith("\n"));
  copy.content.querySelectorAll("div, p").forEach((node) => node.prepend("\n"));
  return copy.content.textContent.replace(/\u00a0/g, " ").split("\n").map((line) => line.trim()).filter(Boolean).join("\n");
}

function syncClientInputs() {
  Object.entries(clientInputs).forEach(([name, input]) => {
    if (input !== document.activeElement) input.value = getPresetFieldLines(name);
  });
  const type = document.getElementById("recipientTypeSelect").value;
  document.getElementById("clientGstinGroup").hidden = type === "unregistered";
  const hint = document.getElementById("clientGstinHint");
  const gstin = getPresetFieldText("clientGstin").toUpperCase();
  let message = "";
  let tone = "";
  if (type === "registered" && gstin) {
    if (InvoiceGST.validGstin(gstin)) [message, tone] = [`Valid GSTIN, ${InvoiceGST.states[gstin.slice(0, 2)]}`, "good"];
    else if (gstin.length < 15) message = `${gstin.length} of 15 characters`;
    else [message, tone] = ["This GSTIN isn’t valid. Check it for a typo.", "bad"];
  }
  hint.textContent = message;
  hint.dataset.tone = tone;
  hint.hidden = !message;
}

Object.entries(clientInputs).forEach(([name, input]) => {
  input.addEventListener("input", () => {
    const text = document.createElement("div");
    text.textContent = name === "clientGstin" ? input.value.toUpperCase() : input.value;
    setPresetField(name, text.innerHTML.replace(/\n/g, "<br>"));
    if (name === "clientGstin") syncRecipientGstin();
    calculateTotals();
    syncClientInputs();
    renderDocumentTitle();
    markDirty();
  });
  input.addEventListener("blur", syncClientInputs);
});
lineItems.addEventListener("click", (event) => {
  const button = event.target.closest(".remove-line");
  if (!button) return;
  if (lineItems.querySelectorAll(".line-item").length === 1) {
    setStatus("Keep at least one item");
    return;
  }
  const row = button.closest(".line-item");
  const next = row.nextElementSibling;
  row.remove();
  markDirty();
  calculateTotals();
  setStatus("Line item removed", {
    action: "Undo",
    onAction: () => {
      lineItems.insertBefore(row, next?.parentNode === lineItems ? next : null);
      calculateTotals();
      markDirty();
    },
  });
});
invoicePage.addEventListener("paste", (event) => {
  if (!event.target.matches('[contenteditable="true"]')) return;
  event.preventDefault();
  document.execCommand("insertText", false, event.clipboardData.getData("text/plain"));
});

initializeWorkspace();
refreshPresetSelect();
setPresetField("invoiceNumber", "DRAFT");
setInvoiceDates();
calculateTotals();
syncClientInputs();
renderImageControls();
renderDocumentState();
loadProformaHandoff();

// A proforma's "Create tax invoice" opens this page with its contents as a fresh draft.
function loadProformaHandoff() {
  if (documentType !== 'invoice') return;
  let handoff;
  try {
    handoff = JSON.parse(sessionStorage.getItem(proformaHandoffKey));
    sessionStorage.removeItem(proformaHandoffKey);
  } catch { return; }
  if (!handoff?.snapshot) return;
  const snapshot = structuredClone(handoff.snapshot);
  snapshot.fields = {
    ...snapshot.fields,
    invoiceType: wizardCogDefaults.invoiceType,
    copyType: wizardCogDefaults.copyType,
    notes: `Against proforma invoice ${handoff.number}. ${handoff.paid ? 'Payment received. Thank you for choosing WizardCog.' : wizardCogDefaults.notes}`,
  };
  applyInvoiceState(snapshot);
  paidFromProforma = Boolean(handoff.paid);
  markDirty();
  setStatus(`Drafted from ${handoff.number}${handoff.paid ? ' — will finalize as Paid' : ''}`);
}

function initializeWorkspace() {
  const eInvoice = document.createElement('section');
  eInvoice.className = 'einvoice-details';
  eInvoice.id = 'einvoiceDetails';
  eInvoice.hidden = true;
  eInvoice.innerHTML = `<div><span>Invoice Reference Number (IRN)</span><strong contenteditable="true" data-preset-field="irn" data-placeholder="64-character IRN from your IRP"></strong><p><span>Acknowledgement</span> <strong contenteditable="true" data-preset-field="ackNumber" data-placeholder="Acknowledgement number"></strong> · <strong contenteditable="true" data-preset-field="ackDate" data-placeholder="YYYY-MM-DD"></strong></p></div><div id="irnQr" class="irn-qr"></div>`;
  document.querySelector('.supply-details').after(eInvoice);

  // Zero-height, so the document's own layout is untouched. Hidden in print.
  const addLine = document.createElement('div');
  addLine.className = 'add-line';
  addLine.innerHTML = '<button id="addItem" type="button">+ Add line item</button>';
  document.querySelector('.invoice-table').after(addLine);
  document.getElementById('addItem').addEventListener('click', () => {
    const description = addLineItem().querySelector('[data-item-description]');
    markDirty();
    description.focus();
    window.getSelection().selectAllChildren(description);
  });

  document.getElementById('cloudSignIn').addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.target.querySelector('button');
    button.disabled = true;
    try {
      await cloud.signIn(document.getElementById('cloudEmail').value.trim());
      document.getElementById('cloudStatus').textContent = 'Check your email and open the sign-in link in this browser.';
    } catch (error) { showCloudError(error); }
    finally { button.disabled = false; }
  });
  document.getElementById('cloudRetry').addEventListener('click', () => leaveFor(() => window.location.reload(), 'Reload'));
  document.getElementById('cloudSignOut').addEventListener('click', async () => {
    if (!await confirmLeaving('Sign out')) return;
    documentDirty = false;
    try { await cloud.signOut(); window.location.reload(); } catch (error) { showCloudError(error); }
  });
  document.getElementById('saveDraft').addEventListener('click', saveDraftFromBar);
  document.addEventListener('keydown', event => {
    if (event.key.toLowerCase() !== 's' || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!document.getElementById('saveDraft').disabled && !document.querySelector('dialog[open]')) saveDraftFromBar();
  });
  const documentsDialog = document.getElementById('documentsDialog');
  document.getElementById('openDocuments').addEventListener('click', () => { renderDocumentLists(); documentsDialog.showModal(); });
  document.getElementById('closeDocuments').addEventListener('click', () => documentsDialog.close());
  documentsDialog.addEventListener('click', event => { if (event.target === documentsDialog) documentsDialog.close(); });
  document.getElementById('documentSearch').addEventListener('input', renderDocumentLists);
  document.getElementById('documentFilters').addEventListener('click', event => {
    const chip = event.target.closest('button');
    if (!chip) return;
    documentFilter = chip.dataset.status;
    renderDocumentLists();
  });
  document.querySelectorAll('.document-list').forEach(list => list.addEventListener('click', event => {
    const row = event.target.closest('button');
    if (row) openDocument(row.dataset.id);
  }));
  document.getElementById('documentStatusSelect').addEventListener('change', async event => {
    if (!currentDocument || currentDocument.status === 'draft') return;
    try {
      currentDocument = await cloud.setStatus(currentDocument.id, event.target.value);
      renderDocumentState();
      await refreshCloudData();
    } catch (error) { showCloudError(error); renderDocumentState(); }
  });
  document.getElementById('releaseNumber').addEventListener('click', async () => {
    if (!currentDocument || currentDocument.status !== 'issued') return;
    const number = currentDocument.document_number;
    if (!await askToConfirm(`Cancel ${number} and reuse its number?\n\nOnly do this if it was never sent to the client. The cancelled record stays in history, and ${number} will be assigned to the next ${documentType} you finalize.`, 'Cancel & reuse number')) return;
    try {
      currentDocument = await cloud.releaseNumber(currentDocument.id);
      renderDocumentState();
      await refreshCloudData();
      setStatus(`${number} cancelled, its number will be reused`);
    } catch (error) { showCloudError(error); renderDocumentState(); }
  });
  document.getElementById('convertToInvoice')?.addEventListener('click', () => {
    if (!currentDocument || currentDocument.status === 'draft') return;
    try {
      sessionStorage.setItem(proformaHandoffKey, JSON.stringify({ number: currentDocument.document_number, paid: currentDocument.status === 'paid', snapshot: currentDocument.snapshot }));
    } catch { showCloudError(new Error('This browser blocked the hand-off. Allow site storage and try again.')); return; }
    window.location.href = 'index.html';
  });
  document.getElementById('importLocalPresets').addEventListener('click', async () => {
    try {
      const count = await cloud.importPresets(documentType, getLocalPresets());
      await refreshCloudData();
      setStatus(`${count} browser presets imported`);
    } catch (error) { showCloudError(error); }
  });
  document.getElementById('placeOfSupplySelect').addEventListener('change', () => {
    placeOfSupplyTouched = true;
    if (document.getElementById('recipientTypeSelect').value === 'unregistered') setPresetField('clientState', InvoiceGST.stateLabel(document.getElementById('placeOfSupplySelect').value));
    calculateTotals();
    markDirty();
  });
  document.getElementById('reverseChargeSelect').addEventListener('change', () => { calculateTotals(); markDirty(); });
  document.getElementById('recipientTypeSelect').addEventListener('change', event => {
    if (event.target.value === 'unregistered') setPresetField('clientGstin', 'URP');
    else if (getPresetFieldText('clientGstin') === 'URP') setPresetField('clientGstin', '');
    calculateTotals();
    syncClientInputs();
    markDirty();
  });
  document.getElementById('copyTypeSelect')?.addEventListener('change', event => {
    setPresetField('copyType', event.target.value === 'supplier' ? 'Duplicate for Supplier' : 'Original for Recipient');
    if (!currentDocument || currentDocument.status === 'draft') markDirty();
  });
  document.getElementById('eInvoiceEnabled').addEventListener('change', event => { eInvoice.hidden = !event.target.checked; renderEInvoiceOptions(); markDirty(); });
  document.getElementById('saveBusinessDefaults').addEventListener('click', saveBusinessDefaults);
  cloud.subscribe(handleCloudSession);
  cloud.ready.then(handleCloudSession);
  renderDocumentState();
}

function setSignature(src) {
  const box = document.getElementById('signatureImage');
  box.replaceChildren();
  box.classList.toggle('is-empty', !src);
  if (src) {
    const img = document.createElement('img');
    img.src = src;
    img.alt = 'Authorised signatory signature';
    box.append(img);
  }
  renderImageControls();
}

function renderEInvoiceOptions() {
  document.getElementById('eInvoiceOptions').hidden = !document.getElementById('eInvoiceEnabled').checked;
}

function setQrImage(src) {
  const box = document.getElementById('irnQr');
  box.replaceChildren();
  if (src) {
    const img = document.createElement('img');
    img.src = src;
    img.alt = 'Signed QR code supplied by the Invoice Registration Portal';
    box.append(img);
  }
}

function syncRecipientGstin() {
  const gstin = getPresetFieldText('clientGstin').toUpperCase();
  if (gstin === 'URP') document.getElementById('recipientTypeSelect').value = 'unregistered';
  else if (InvoiceGST.validGstin(gstin)) {
    document.getElementById('recipientTypeSelect').value = 'registered';
    setPresetField('clientState', InvoiceGST.stateLabel(gstin.slice(0, 2)));
    if (!placeOfSupplyTouched) document.getElementById('placeOfSupplySelect').value = gstin.slice(0, 2);
  }
}

// Safari ignores window.confirm() inside the workspace frame, so ask on the page.
function askToConfirm(message, confirmLabel) {
  const dialog = document.createElement('dialog');
  dialog.className = 'confirm-dialog';
  const [question, ...details] = message.split('\n\n');
  const title = document.createElement('h2');
  title.id = 'confirmTitle';
  title.textContent = question;
  const text = document.createElement('p');
  text.id = 'confirmDetails';
  text.textContent = details.join('\n\n');
  dialog.setAttribute('aria-labelledby', title.id);
  dialog.setAttribute('aria-describedby', text.id);
  const actions = document.createElement('form');
  actions.method = 'dialog';
  actions.innerHTML = '<button class="secondary-button" value="">Go back</button><button class="primary-button" value="confirm"></button>';
  actions.lastElementChild.textContent = confirmLabel;
  dialog.append(title, text, actions);
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'confirm');
    });
  });
}

function showCloudError(error) {
  setStatus(error.message || 'The operation could not be completed.', { tone: 'error', action: 'Dismiss' });
}

// Explains what is stopping a save or print, with a way to get to it.
function showBlocker(error) {
  const feedback = document.getElementById('printFeedback');
  document.getElementById('printFeedbackMessage').textContent = error.message || 'Printing could not start. Please try again.';
  document.getElementById('printSignIn').hidden = Boolean(cloud.user || cloud.failure);
  const show = document.getElementById('printShowField');
  show.hidden = !error.field;
  show.onclick = () => revealField(error.field);
  feedback.hidden = false;
  feedback.focus({ preventScroll: true });
}

async function saveDraftFromBar() {
  document.getElementById('printFeedback').hidden = true;
  if (!cloud.user) return showBlocker(new Error(cloud.failure || `Sign in to save this ${documentType}. It stays in this tab until then.`));
  try {
    await saveCurrentDraft();
    setStatus('Draft saved');
    await refreshCloudData();
  } catch (error) { showCloudError(error); }
}

async function openDocument(id) {
  const dialog = document.getElementById('documentsDialog');
  if (dialog.open) dialog.close();
  if (id === currentDocument?.id && !hasUnsavedWork()) return;
  if (!await confirmLeaving(`Open other ${documentType}`)) return;
  try {
    currentDocument = await cloud.document(id);
    applyInvoiceState(currentDocument.snapshot, { document: true });
    documentDirty = false;
    presetSelect.value = '';
    document.getElementById('printFeedback').hidden = true;
    renderDocumentState();
    window.scrollTo(0, 0);
  } catch (error) { showCloudError(error); }
}

function documentRow(doc) {
  const row = document.createElement('button');
  row.type = 'button';
  row.dataset.id = doc.id;
  if (doc.id === currentDocument?.id) row.setAttribute('aria-current', 'true');
  row.innerHTML = '<strong></strong><span class="badge"></span><small></small><small></small>';
  const [client, badge, details, amount] = row.children;
  client.textContent = doc.client_name || 'Unnamed client';
  badge.textContent = statusLabels[doc.status];
  badge.dataset.status = doc.status;
  const date = new Date(doc.issue_date || doc.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  details.textContent = [doc.document_number, date, doc.number_released_at && 'number reused'].filter(Boolean).join(' · ');
  amount.textContent = doc.total_paise == null ? '' : formatCurrency(doc.total_paise / 100);
  return row;
}

function renderDocumentLists() {
  const fill = (id, documents, empty) => {
    const list = document.getElementById(id);
    list.replaceChildren(...documents.map(documentRow));
    if (documents.length) return;
    const text = document.createElement('p');
    text.textContent = empty;
    list.append(text);
  };
  const none = `No saved ${documentType}s yet. Save a draft and it shows up here.`;
  const search = document.getElementById('documentSearch').value.trim().toLowerCase();
  document.querySelectorAll('#documentFilters button').forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.status === documentFilter)));
  document.getElementById('openDocuments').hidden = !savedDocuments.length;
  fill('recentDocuments', savedDocuments.slice(0, 4), none);
  fill('documentResults', savedDocuments.filter(doc => (!documentFilter || doc.status === documentFilter)
    && `${doc.client_name || ''} ${doc.document_number || ''}`.toLowerCase().includes(search)), savedDocuments.length ? `No ${documentType}s match.` : none);
}

async function handleCloudSession() {
  const user = cloud.user;
  const id = user?.id || null;
  document.getElementById('signInPanel').hidden = Boolean(user);
  document.getElementById('cloudSignIn').hidden = Boolean(user || cloud.failure);
  document.getElementById('cloudRetry').hidden = !cloud.failure;
  document.getElementById('cloudWorkspace').hidden = !user;
  document.getElementById('account').hidden = !user;
  document.getElementById('accountEmail').textContent = user?.email || '';
  document.getElementById('printSignIn').hidden = Boolean(user);
  if (id !== lastCloudUser) document.getElementById('printFeedback').hidden = true;
  document.getElementById('cloudStatus').textContent = cloud.failure || 'We’ll email you a link. Open it in this browser. You can fill in and print drafts without signing in.';
  renderSaveState();
  if (id === lastCloudUser) return;
  lastCloudUser = id;
  cloudPresets = null;
  if (!user) { savedDocuments = []; refreshPresetSelect(); return; }
  try {
    const defaults = await cloud.businessSettings();
    if (defaults?.common && !documentDirty && !currentDocument) {
      Object.entries(defaults.common).forEach(([key, value]) => setPresetField(key, value));
      calculateTotals();
    }
    await refreshCloudData();
  } catch (error) { showCloudError(error); }
}

async function refreshCloudData() {
  if (!cloud.user) return;
  const [presets, documents, nextNumber] = await Promise.all([
    cloud.presets(), cloud.documents(documentType), cloud.nextNumber(documentType),
  ]);
  cloudPresets = presets.map(preset => ({ type: preset.document_type, name: preset.name, snapshot: preset.snapshot }));
  refreshPresetSelect();
  savedDocuments = documents;
  renderDocumentLists();
  const reusing = nextNumber && documents.some(doc => doc.number_released_at && doc.document_number === nextNumber);
  document.getElementById('nextCloudNumber').textContent = nextNumber
    ? `Next: ${nextNumber}${reusing ? ' (reused from a cancelled document)' : ''}`
    : 'A new numbering series will start when you finalize your first document.';
}

async function saveBusinessDefaults() {
  try {
    if (!InvoiceGST.validGstin(getPresetFieldText('supplierGstin'))) throw new Error('Enter a valid supplier GSTIN before saving business details.');
    const keys = ['brandName', 'brandLabel', 'senderName', 'senderAddress', 'supplierGstin', 'supplierState', 'supportEmail', 'phoneNumber', 'domain', 'footerMessage', 'signatoryName'];
    const existing = await cloud.businessSettings() || {};
    existing.common = Object.fromEntries(keys.map(key => [key, invoicePage.querySelector(`[data-preset-field="${key}"]`)?.innerHTML || '']));
    await cloud.saveBusinessSettings(existing);
    setStatus('Business details saved as default');
  } catch (error) { showCloudError(error); }
}

function validateDocument() {
  const onPage = name => invoicePage.querySelector(`[data-preset-field="${name}"]`);
  const invalid = (message, field) => Object.assign(new Error(message), { field });
  for (const [name, label, field] of [['senderName', 'Supplier legal name', onPage('senderName')], ['senderAddress', 'Supplier address', onPage('senderAddress')], ['clientName', 'Client name', clientInputs.clientName], ['clientAddress', 'Client address', clientInputs.clientAddress]]) {
    if (!getPresetFieldText(name)) throw invalid(`${label} is required.`, field);
  }
  if (!InvoiceGST.validGstin(getPresetFieldText('supplierGstin'))) throw invalid('The supplier GSTIN is missing or isn’t valid.', onPage('supplierGstin'));
  const recipientType = document.getElementById('recipientTypeSelect').value;
  const gstin = getPresetFieldText('clientGstin').toUpperCase();
  if (documentType === 'invoice' && recipientType === 'registered' && !InvoiceGST.validGstin(gstin)) throw invalid('Enter the client’s GSTIN, or select Unregistered (URP).', clientInputs.clientGstin);
  if (documentType === 'invoice' && recipientType === 'uin' && !/^\d{2}[A-Z0-9]{13}$/.test(gstin)) throw invalid('Enter the recipient’s 15-character UIN.', clientInputs.clientGstin);
  const supply = document.getElementById('placeOfSupplySelect');
  if (!InvoiceGST.states[supply.value]) throw invalid('Choose the place of supply.', supply);
  for (const row of lineItems.querySelectorAll('.line-item')) {
    const description = row.querySelector('[data-item-description]');
    if (!description.textContent.trim()) throw invalid('Each service needs a description.', description);
    const sac = row.querySelector('[data-item-sac]');
    if (!/^\d{6}$/.test(sac.textContent.trim())) throw invalid('Enter a six-digit SAC for each service.', sac);
    for (const kind of ['qty', 'rate']) {
      const cell = row.querySelector(`[data-number="${kind}"]`);
      const value = cell.textContent.replace(/[₹,\s]/g, '');
      if (!/^\d+(\.\d+)?$/.test(value) || (kind === 'qty' && Number(value) <= 0)) throw invalid('Enter valid positive quantities and non-negative rates.', cell);
    }
  }
  if (document.getElementById('eInvoiceEnabled').checked) {
    const message = 'Complete the IRN, acknowledgement, date and signed QR from your IRP.';
    for (const [name, pattern] of [['irn', /^[a-f0-9]{64}$/i], ['ackNumber', /^\d{15}$/], ['ackDate', /^\d{4}-\d{2}-\d{2}$/]]) {
      if (!pattern.test(getPresetFieldText(name))) throw invalid(message, onPage(name));
    }
    if (!document.getElementById('irnQr').querySelector('img')) throw invalid(message, document.getElementById('qrUpload'));
  }
}

async function saveCurrentDraft() {
  if (draftSave) return draftSave;
  if (!cloud.user) throw new Error('Sign in to save this document to the cloud.');
  if (currentDocument && currentDocument.status !== 'draft') throw new Error('Issued documents are locked. Start a new document to make changes.');
  calculateTotals();
  const snapshot = collectInvoiceState();
  draftSave = cloud.saveDraft(currentDocument?.id || null, documentType, getPresetFieldText('clientName'), snapshot)
    .then(doc => {
      currentDocument = doc;
      documentDirty = JSON.stringify(snapshot) !== JSON.stringify(collectInvoiceState());
      renderDocumentState();
      return doc;
    }).finally(() => { draftSave = null; renderSaveState(); });
  renderSaveState();
  return draftSave;
}

function setDocumentLocked(locked) {
  invoicePage.querySelectorAll('[contenteditable]').forEach(field => { field.contentEditable = String(!locked); });
  invoicePage.querySelectorAll('.remove-line').forEach(button => { button.disabled = locked; });
  templateInputs.forEach(input => { input.disabled = locked; });
  for (const id of ['clientNameInput', 'clientAddressInput', 'clientGstinInput', 'saveBusinessDefaults', 'resetDesign', 'addItem', 'logoUpload', 'imageUpload', 'clearLogo', 'clearImage', 'signatureUpload', 'clearSignature', 'placeOfSupplySelect', 'reverseChargeSelect', 'recipientTypeSelect', 'eInvoiceEnabled', 'qrUpload', 'saveDraft', 'printDraft']) {
    const control = document.getElementById(id);
    if (control) control.disabled = locked;
  }
}

function renderDocumentState() {
  const issued = currentDocument && currentDocument.status !== 'draft';
  setDocumentLocked(Boolean(issued || isFinalizing));
  invoicePage.classList.toggle('is-draft', !issued);
  invoicePage.dataset.watermark = isQuotation ? 'DRAFT QUOTATION' : isProforma ? 'DRAFT PROFORMA' : 'DRAFT · NOT A TAX INVOICE';
  document.getElementById('printInvoice').textContent = isFinalizing ? 'Finalizing…' : issued ? 'Print or save PDF' : 'Finalize & print';
  const status = document.getElementById('documentStatusSelect');
  const released = Boolean(currentDocument?.number_released_at);
  if (status) { status.value = currentDocument?.status || 'draft'; status.disabled = !issued || released; }
  document.getElementById('issuedPanel').hidden = !issued;
  document.getElementById('saveDraft').hidden = issued;
  document.getElementById('printDraft').hidden = issued;
  document.getElementById('releaseNumberGroup').hidden = currentDocument?.status !== 'issued' || Boolean(currentDocument?.snapshot?.einvoice?.enabled);
  const convert = document.getElementById('convertToInvoice');
  if (convert) convert.hidden = !issued || currentDocument.status === 'cancelled';
  if (issued) {
    setPresetField('invoiceNumber', currentDocument.document_number);
  }
  setPresetField('invoiceStatus', statusLabels[issued ? currentDocument.status : 'draft']);
  renderDocumentTitle();
  renderSaveState();
  renderDocumentLists();
}

function renderDocumentTitle() {
  const client = getPresetFieldText('clientName');
  const named = client && (currentDocument || client !== sampleClientName);
  document.getElementById('documentTitle').textContent = named ? client : `New ${documentType}`;
  const badge = document.getElementById('documentBadge');
  badge.dataset.status = currentDocument?.status || 'draft';
  badge.textContent = statusLabels[badge.dataset.status];
}

function renderSaveState() {
  const state = document.getElementById('saveState');
  if (currentDocument && currentDocument.status !== 'draft') state.textContent = `${currentDocument.document_number}, locked`;
  else if (draftSave) state.textContent = 'Saving…';
  else if (hasUnsavedWork()) state.textContent = currentDocument ? 'Unsaved changes' : 'Not saved yet';
  else state.textContent = currentDocument ? 'Draft saved' : 'Click anything on the page to edit it';
}

async function finalizeAndPrint() {
  const button = document.getElementById('printInvoice');
  const feedback = document.getElementById('printFeedback');
  feedback.hidden = true;
  button.disabled = true;
  button.textContent = 'Preparing…';
  try {
    await cloud.ready;
    if (!cloud.user) throw new Error(cloud.failure || 'Sign in to finalize this document. You can use Print draft without signing in.');
    if (currentDocument?.id && currentDocument.status === 'draft') {
      const saved = await cloud.document(currentDocument.id);
      if (saved.status !== 'draft') {
        currentDocument = saved;
        applyInvoiceState(saved.snapshot, { document: true });
        documentDirty = false;
        if (paidFromProforma) pendingPaidId = saved.id;
      }
    }
    if (!currentDocument || currentDocument.status === 'draft') {
      validateDocument();
      if (!await askToConfirm(`Finalize this ${documentType} for ${getPresetFieldText('clientName')}?\n\nThe total is ${grandTotal.textContent}. It gets its number now, and its contents can’t be edited afterwards.`, 'Finalize & print')) return;
      isFinalizing = true;
      renderDocumentState();
      await saveCurrentDraft();
      currentDocument = await cloud.finalize(currentDocument.id);
      applyInvoiceState(currentDocument.snapshot, { document: true });
      documentDirty = false;
      if (paidFromProforma) pendingPaidId = currentDocument.id;
      renderDocumentState();
    }
    // Before printing, so the first copy reads Paid. A failure leaves it pending for the next click.
    if (currentDocument.id === pendingPaidId && currentDocument.status === 'issued') {
      currentDocument = await cloud.setStatus(currentDocument.id, 'paid');
      pendingPaidId = null;
      renderDocumentState();
    }
    try { await refreshCloudData(); }
    catch (error) { showCloudError(new Error(`Document saved. History could not refresh: ${error.message}`)); }
    document.title = cleanInvoiceFileName(currentDocument.document_number);
    calculateTotals();
    window.print();
  } catch (error) {
    showBlocker(error);
  }
  finally { isFinalizing = false; renderDocumentState(); button.disabled = false; }
}
