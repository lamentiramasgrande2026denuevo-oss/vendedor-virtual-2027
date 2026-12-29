/**
 * ============================================================================
 * JULIO (alias JR) • JOTA ERRE — Lógica del Vendedor Virtual IA 24/7
 * ============================================================================
 * - Persistencia en localStorage (API Key, WhatsApp, copy y reglas)
 * - Conexión a Google Gemini (gemini-2.5-flash) o proxy serverless opcional
 * - Dictado por voz (Web Speech API en es-AR)
 * - Lectura en voz alta opcional (SpeechSynthesis en español)
 * - Cierre directo con resumen y botón grande a WhatsApp
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'jr_vendedor_virtual_config_v2';
  const TTS_STORAGE_KEY = 'jr_vendedor_virtual_tts_v2';
  const SUMMARY_BLOCK_RE = /\[(?:RESUMEN_CONSULTA|PEDIDO_CONFIRMADO)\]([\s\S]*?)\[\/(?:RESUMEN_CONSULTA|PEDIDO_CONFIRMADO)\]/i;

  const DEFAULT_CFG = window.DEFAULT_CONFIG || {
    businessName: 'Julio (alias JR) • JOTA ERRE',
    tagline: 'Vendedor Virtual IA 24/7',
    logoUrl: 'assets/logo.png',
    hoursText: 'En línea • Vendedor Virtual IA 24/7',
    statusMode: 'open',
    openHour: 0,
    closeHour: 24,
    whatsappNumber: '5493754466969',
    headerWhatsappLabel: '📲 Hablar con Julio (JR)',
    headerWhatsappMessage:
      'Hola Julio (JR), vengo desde tu página de Vendedor Virtual IA y quiero consultar cómo tener uno para mi negocio.',
    orderCtaLabel: '📲 Consultar ahora con Julio (JR) por WhatsApp',
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    apiProxyUrl: '/.netlify/functions/chat',
    welcomeMessage:
      '¡Hola! 👋 Soy el asistente virtual de Julio (alias JR • JOTA ERRE). ' +
      'Ayudamos a comercios y emprendedores a tener su propio vendedor con Inteligencia Artificial ' +
      'que responde precios, habla por voz y manda los pedidos armados directo a tu WhatsApp las 24 horas. ' +
      '¿Qué tipo de negocio tenés o querés consultar directamente con Julio?',
    callGreeting:
      '¡Hola! Soy el asistente virtual de Julio, alias JR, de JOTA ERRE. Contame, ¿qué tipo de negocio tenés o en qué te puedo ayudar hoy?',
    quickPrompts: ['¿Cómo funciona?', 'Tengo un negocio', 'Hablar con Julio (JR)'],
    businessKnowledge: ''
  };

  // --- Estado en memoria ---
  let config = loadConfig();
  let ttsEnabled = loadTtsPreference();
  let geminiHistory = [];
  let isWaiting = false;
  let recognition = null;
  let isListening = false;
  let preSpeechText = '';
  let toastTimer = null;
  let activeUtterance = null;

  // --- Estado del Modo Llamada de Voz en Vivo ---
  const MAX_CALL_SILENT_RETRIES = 3;
  const CALL_MIC_RESTART_DELAY_MS = 320;
  let callActive = false;
  let callSessionId = 0;
  let callState = 'idle'; // 'idle' | 'greeting' | 'listening' | 'thinking' | 'speaking' | 'manual' | 'unsupported'
  let callRecognition = null;
  let callAbortReason = null; // null | 'cancel' | 'manual_send'
  let callSilenceCount = 0;
  let callTimerInterval = null;
  let callStartedAt = 0;
  let callRestartTimer = null;
  let callTtsWatchdog = null;

  // --- Referencias del DOM ---
  const el = {
    brandLogo: document.getElementById('brandLogo'),
    businessName: document.getElementById('businessName'),
    statusDotOverlay: document.getElementById('statusDotOverlay'),
    statusDotInline: document.getElementById('statusDotInline'),
    hoursText: document.getElementById('hoursText'),
    startCallBtn: document.getElementById('startCallBtn'),
    headerWhatsappBtn: document.getElementById('headerWhatsappBtn'),

    ttsToggleBtn: document.getElementById('ttsToggleBtn'),
    resetChatBtn: document.getElementById('resetChatBtn'),
    settingsBtn: document.getElementById('settingsBtn'),

    chatMessages: document.getElementById('chatMessages'),
    quickPromptsBar: document.getElementById('quickPromptsBar'),
    voiceStatus: document.getElementById('voiceStatus'),
    voiceStatusText: document.getElementById('voiceStatusText'),

    chatForm: document.getElementById('chatForm'),
    messageInput: document.getElementById('messageInput'),
    micBtn: document.getElementById('micBtn'),
    sendBtn: document.getElementById('sendBtn'),

    callModal: document.getElementById('callModal'),
    callBrandLogo: document.getElementById('callBrandLogo'),
    callTimer: document.getElementById('callTimer'),
    callStateText: document.getElementById('callStateText'),
    callCaption: document.getElementById('callCaption'),
    callHint: document.getElementById('callHint'),
    callWhatsappBtn: document.getElementById('callWhatsappBtn'),
    callSpeakBtn: document.getElementById('callSpeakBtn'),
    callSpeakLabel: document.getElementById('callSpeakLabel'),
    hangupCallBtn: document.getElementById('hangupCallBtn'),

    settingsModal: document.getElementById('settingsModal'),
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    cancelSettingsBtn: document.getElementById('cancelSettingsBtn'),
    settingsForm: document.getElementById('settingsForm'),
    restoreDefaultsBtn: document.getElementById('restoreDefaultsBtn'),
    toggleApiKeyVisBtn: document.getElementById('toggleApiKeyVisBtn'),
    apiKeyStatusPill: document.getElementById('apiKeyStatusPill'),

    cfgApiKey: document.getElementById('cfgApiKey'),
    cfgWhatsapp: document.getElementById('cfgWhatsapp'),
    cfgStatusMode: document.getElementById('cfgStatusMode'),
    cfgBusinessName: document.getElementById('cfgBusinessName'),
    cfgHoursText: document.getElementById('cfgHoursText'),
    cfgWelcome: document.getElementById('cfgWelcome'),
    cfgKnowledge: document.getElementById('cfgKnowledge'),

    toast: document.getElementById('toast')
  };

  // ==========================================================================
  // INICIALIZACIÓN
  // ==========================================================================
  function init() {
    applyConfigToUI();
    renderQuickPrompts();
    updateTtsButtonUI();
    setupSpeechRecognition();
    bindEvents();
    startNewConversation();
  }

  function loadConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_CFG };
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_CFG };
      return {
        ...DEFAULT_CFG,
        ...parsed,
        businessName: parsed.businessName || DEFAULT_CFG.businessName,
        hoursText: parsed.hoursText || DEFAULT_CFG.hoursText,
        whatsappNumber: parsed.whatsappNumber || DEFAULT_CFG.whatsappNumber,
        geminiApiKey: parsed.geminiApiKey || DEFAULT_CFG.geminiApiKey,
        welcomeMessage: parsed.welcomeMessage || DEFAULT_CFG.welcomeMessage,
        businessKnowledge: parsed.businessKnowledge || DEFAULT_CFG.businessKnowledge,
        quickPrompts: Array.isArray(DEFAULT_CFG.quickPrompts) ? DEFAULT_CFG.quickPrompts : []
      };
    } catch {
      return { ...DEFAULT_CFG };
    }
  }

  function saveConfig(nextConfig) {
    config = { ...DEFAULT_CFG, ...nextConfig };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        businessName: config.businessName,
        hoursText: config.hoursText,
        statusMode: config.statusMode,
        whatsappNumber: config.whatsappNumber,
        geminiApiKey: config.geminiApiKey,
        welcomeMessage: config.welcomeMessage,
        businessKnowledge: config.businessKnowledge
      }));
    } catch (err) {
      console.warn('No se pudo guardar en localStorage:', err);
      showToast('No se pudo guardar la configuración en este navegador.');
    }
  }

  function loadTtsPreference() {
    try {
      return localStorage.getItem(TTS_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  function saveTtsPreference(enabled) {
    try {
      localStorage.setItem(TTS_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignorar errores de almacenamiento restringido
    }
  }

  // ==========================================================================
  // ENCABEZADO Y ENLACES DIRECTOS
  // ==========================================================================
  function isStoreOpen() {
    if (config.statusMode === 'open') return true;
    if (config.statusMode === 'closed') return false;
    const hour = new Date().getHours();
    const openH = Number(config.openHour ?? 0);
    const closeH = Number(config.closeHour ?? 24);
    if (openH < closeH) return hour >= openH && hour < closeH;
    return hour >= openH || hour < closeH;
  }

  function sanitizePhone(raw) {
    return String(raw || '').replace(/\D+/g, '');
  }

  function buildWhatsappUrl(messageText) {
    const cleanPhone = sanitizePhone(config.whatsappNumber);
    if (cleanPhone.length < 8) return null;
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;
  }

  function applyConfigToUI() {
    const name = (config.businessName || 'Julio (alias JR) • JOTA ERRE').trim();
    const subtitle = (config.hoursText || 'En línea • Vendedor Virtual IA 24/7').trim();
    const open = isStoreOpen();

    document.title = `${name} — Vendedor Virtual IA 24/7`;
    el.businessName.textContent = name;
    el.hoursText.textContent = subtitle;

    if (config.logoUrl) {
      el.brandLogo.src = config.logoUrl;
      el.brandLogo.alt = `Logo de ${name}`;
      if (el.callBrandLogo) el.callBrandLogo.src = config.logoUrl;
    }

    el.statusDotOverlay.classList.toggle('is-closed', !open);
    el.statusDotInline.classList.toggle('is-closed', !open);

    // Actualizar botón directo de WhatsApp en el encabezado
    const headerMsg = config.headerWhatsappMessage ||
      'Hola Julio (JR), vengo desde tu página de Vendedor Virtual IA y quiero hacerte una consulta.';
    const headerUrl = buildWhatsappUrl(headerMsg);
    el.headerWhatsappBtn.textContent = config.headerWhatsappLabel || '📲 Hablar con Julio (JR)';
    if (headerUrl) {
      el.headerWhatsappBtn.href = headerUrl;
    } else {
      el.headerWhatsappBtn.href = '#';
    }
  }

  function renderQuickPrompts() {
    el.quickPromptsBar.innerHTML = '';
    const prompts = Array.isArray(config.quickPrompts) && config.quickPrompts.length > 0
      ? config.quickPrompts
      : ['¿Cómo funciona?', 'Tengo un negocio', 'Hablar con Julio (JR)'];

    prompts.forEach((label) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'prompt-chip';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        if (isWaiting) return;
        el.messageInput.value = label;
        updateSendButtonState();
        handleSendMessage();
      });
      el.quickPromptsBar.appendChild(btn);
    });
  }

  // ==========================================================================
  // CONVERSACIÓN Y MENSAJES
  // ==========================================================================
  function startNewConversation() {
    stopSpeaking();
    geminiHistory = [];
    el.chatMessages.innerHTML = '<div class="date-divider"><span>Hoy</span></div>';

    const welcome = config.welcomeMessage || DEFAULT_CFG.welcomeMessage;
    appendMessage({ role: 'bot', text: welcome });
    updateSendButtonState();
  }

  function formatTime(date = new Date()) {
    return date.toLocaleTimeString('es-AR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  }

  /**
   * Escapa HTML primero (anti-XSS) y luego aplica formato ligero tipo WhatsApp.
   */
  function renderSafeMarkdown(rawText) {
    const escaped = String(rawText)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    const lines = escaped.split(/\r?\n/);
    const htmlParts = [];
    let inList = false;

    const formatInline = (line) =>
      line
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[\s(])\*([^\s*](?:[^*]*[^\s*])?)\*(?=$|[\s.,;:!?)])/g, '$1<strong>$2</strong>')
        .replace(/(^|[\s(])_([^\s_](?:[^_]*[^\s_])?)_(?=$|[\s.,;:!?)])/g, '$1<em>$2</em>');

    for (const rawLine of lines) {
      const line = rawLine.trim();
      const bulletMatch = line.match(/^(?:•|-|\*)\s+(.*)$/);

      if (bulletMatch) {
        if (!inList) {
          htmlParts.push('<ul>');
          inList = true;
        }
        htmlParts.push(`<li>${formatInline(bulletMatch[1])}</li>`);
      } else {
        if (inList) {
          htmlParts.push('</ul>');
          inList = false;
        }
        if (line.length > 0) {
          htmlParts.push(`<p>${formatInline(line)}</p>`);
        }
      }
    }

    if (inList) htmlParts.push('</ul>');
    return htmlParts.join('');
  }

  function parseSummaryFromReply(text) {
    const match = String(text).match(SUMMARY_BLOCK_RE);
    if (!match) {
      return { cleanText: String(text).trim(), summaryText: null };
    }
    const summaryText = match[1].trim();
    const cleanText = String(text).replace(SUMMARY_BLOCK_RE, '').trim();
    return {
      cleanText: cleanText || '¡Excelente! Ya te armé el resumen listo para hablar con Julio (JR):',
      summaryText: summaryText || null
    };
  }

  function buildSummaryCard(summaryText) {
    const card = document.createElement('section');
    card.className = 'order-card';
    card.setAttribute('aria-label', 'Resumen de tu consulta');

    const header = document.createElement('div');
    header.className = 'order-card-header';
    header.innerHTML = `
      <h3 class="order-card-title">📋 Resumen de tu consulta</h3>
      <span class="order-card-badge">Listo</span>
    `;
    card.appendChild(header);

    const body = document.createElement('div');
    body.className = 'order-card-body';

    const lines = summaryText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    lines.forEach((line, idx) => {
      const div = document.createElement('div');
      if (idx === 0 || /comercio|negocio|total|inter[eé]s/i.test(line)) {
        div.className = idx === 0 ? 'order-line-lead' : 'order-line-emphasis';
      }
      div.textContent = line.replace(/\*/g, '');
      body.appendChild(div);
    });
    card.appendChild(body);

    const actions = document.createElement('div');
    actions.className = 'order-card-actions';

    const waUrl = buildWhatsappUrl(summaryText);
    const waBtn = document.createElement('a');
    waBtn.className = 'whatsapp-cta';
    waBtn.textContent = config.orderCtaLabel || '📲 Consultar ahora con Julio (JR) por WhatsApp';

    if (waUrl) {
      waBtn.href = waUrl;
      waBtn.target = '_blank';
      waBtn.rel = 'noopener noreferrer';
    } else {
      waBtn.href = '#';
      waBtn.addEventListener('click', (e) => {
        e.preventDefault();
        showToast('Configurá el número de WhatsApp en ⚙️ Configuración.');
        openSettingsModal();
      });
    }
    actions.appendChild(waBtn);

    if (!waUrl) {
      const warn = document.createElement('div');
      warn.className = 'order-warning';
      warn.textContent = 'Falta configurar el WhatsApp de contacto en ⚙️ Configuración.';
      actions.appendChild(warn);
    }

    const secondary = document.createElement('div');
    secondary.className = 'order-secondary-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'order-link-btn';
    copyBtn.textContent = 'Copiar resumen';
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(summaryText);
        showToast('Resumen copiado al portapapeles');
      } catch {
        showToast('No se pudo copiar automáticamente');
      }
    });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'order-link-btn';
    editBtn.textContent = 'Agregar un dato';
    editBtn.addEventListener('click', () => {
      el.messageInput.focus();
      el.messageInput.placeholder = 'Contame el nombre de tu negocio o rubro...';
    });

    secondary.appendChild(copyBtn);
    secondary.appendChild(editBtn);
    actions.appendChild(secondary);
    card.appendChild(actions);

    return card;
  }

  function appendMessage({ role, text, summaryText = null, isError = false }) {
    const row = document.createElement('div');
    row.className = `message-row ${role}`;
    if (summaryText) row.classList.add('has-order');

    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    if (isError) bubble.classList.add('is-error');

    const textDiv = document.createElement('div');
    textDiv.className = 'bubble-text';
    textDiv.innerHTML = renderSafeMarkdown(text);
    bubble.appendChild(textDiv);

    const meta = document.createElement('div');
    meta.className = 'bubble-meta';
    const timeSpan = document.createElement('span');
    timeSpan.textContent = formatTime();
    meta.appendChild(timeSpan);

    if (role === 'user') {
      const check = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      check.setAttribute('viewBox', '0 0 16 11');
      check.setAttribute('class', 'check-icon');
      check.setAttribute('aria-hidden', 'true');
      check.innerHTML = '<path d="M1 5.5 4.2 8.7 10.5 1.8M5.8 5.5 9 8.7 15.2 1.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>';
      meta.appendChild(check);
    }

    bubble.appendChild(meta);
    row.appendChild(bubble);

    if (summaryText) {
      row.appendChild(buildSummaryCard(summaryText));
    }

    el.chatMessages.appendChild(row);
    scrollToBottom();
    return row;
  }

  function appendTypingIndicator() {
    const row = document.createElement('div');
    row.className = 'message-row bot';
    row.id = 'typingRow';
    row.innerHTML = `
      <div class="bubble typing-bubble" aria-label="Escribiendo...">
        <span class="typing-dot"></span>
        <span class="typing-dot"></span>
        <span class="typing-dot"></span>
      </div>
    `;
    el.chatMessages.appendChild(row);
    scrollToBottom();
  }

  function removeTypingIndicator() {
    const row = document.getElementById('typingRow');
    if (row) row.remove();
  }

  function scrollToBottom() {
    requestAnimationFrame(() => {
      el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
    });
    setTimeout(() => {
      el.chatMessages.scrollTop = el.chatMessages.scrollHeight;
    }, 180);
  }

  // ==========================================================================
  // ENVÍO DE MENSAJES Y CONEXIÓN A IA (GEMINI / PROXY / ASISTENTE LOCAL)
  // ==========================================================================
  async function handleSendMessage() {
    const text = el.messageInput.value.trim();
    if (!text || isWaiting) return;

    if (isListening) stopListening();
    stopSpeaking();

    el.messageInput.value = '';
    autoResizeTextarea();
    el.messageInput.placeholder = 'Escribí tu negocio o consulta...';
    updateSendButtonState();

    appendMessage({ role: 'user', text });
    isWaiting = true;
    updateSendButtonState();
    appendTypingIndicator();

    const apiKey = (config.geminiApiKey || '').trim();
    const proxyUrl = (config.apiProxyUrl || '').trim();

    try {
      let rawReply;
      if (apiKey) {
        rawReply = await callGeminiAPI(apiKey, text);
      } else if (proxyUrl) {
        rawReply = await callProxyAPI(proxyUrl, text);
      } else {
        await delay(550);
        rawReply = buildLocalAssistantReply(text);
      }

      removeTypingIndicator();
      const { cleanText, summaryText } = parseSummaryFromReply(rawReply);

      appendMessage({
        role: 'bot',
        text: cleanText,
        summaryText
      });

      if (ttsEnabled) {
        const spokenText = summaryText
          ? `${cleanText} Ya tenés listo el botón verde para consultar ahora con Julio por WhatsApp.`
          : cleanText;
        speakText(spokenText);
      }
    } catch (err) {
      removeTypingIndicator();
      appendMessage({
        role: 'bot',
        text: err.userMessage || 'Ups, hubo un problema de conexión. Probá de nuevo o tocá el botón verde de arriba para hablar directo con Julio (JR).',
        isError: true
      });
    } finally {
      isWaiting = false;
      updateSendButtonState();
    }
  }

  function buildSystemInstruction() {
    const name = (config.businessName || 'Julio (alias JR) • JOTA ERRE').trim();
    const subtitle = (config.hoursText || 'En línea • Vendedor Virtual IA 24/7').trim();
    const knowledge = (config.businessKnowledge || '').trim();

    return `Sos el asistente comercial oficial de "${name}".
Estado actual: ${subtitle}.

Tu misión es asesorar a comerciantes y emprendedores que llegan desde Instagram, TikTok, Facebook y WhatsApp para que contraten su propio Vendedor Virtual IA personalizado.

Estilo obligatorio:
- Español argentino natural, cercano, amable y persuasivo (voseo: "tenés", "querés", "dale", "buenísimo").
- Mensajes breves, claros y fáciles de leer desde el celular (3 a 5 líneas).
- Preguntales qué rubro o negocio tienen y explicá cómo Julio (JOTA ERRE) les arma su propia página con asistente de voz y texto que atiende las 24 horas sin abonos caros.
- No inventes precios fijos ni promociones que no figuren abajo.

=== INFORMACIÓN Y REGLAS DEL SERVICIO ===
${knowledge}

=== REGLA DE CIERRE A WHATSAPP ===
Apenas el cliente muestre interés, pregunte precios/cómo contratar, comparta su rubro/comercio, o pida hablar con Julio (JR):
1. Si todavía no dijo el nombre de su comercio y su rubro, pedíselos brevemente en el mensaje.
2. Incluí al FINAL de tu respuesta el resumen exacto con este formato (sin triple backticks) para mostrar automáticamente el botón verde "📲 Consultar ahora con Julio (JR) por WhatsApp":

[RESUMEN_CONSULTA]
*Consulta Vendedor Virtual IA - JOTA ERRE*
• *Comercio:* [Nombre si lo dijo / A confirmar]
• *Rubro:* [Rubro si lo dijo / A confirmar]
• *Interés / Consulta:* [Resumen breve de lo que necesita]
• *Origen:* Asistente Virtual Web
[/RESUMEN_CONSULTA]

Si el cliente todavía solo está haciendo una pregunta general ("¿qué es esto?", "¿cómo funciona?") y no mostró interés en contratar ni pidió hablar con Julio, respondé breve y cerrá preguntándole qué tipo de negocio tiene, sin el bloque todavía.
Si agrega o corrige el nombre de su comercio o rubro, devolvé un bloque [RESUMEN_CONSULTA] actualizado.`;
  }

  async function callProxyAPI(proxyUrl, userMessage) {
    const nextHistory = [
      ...geminiHistory,
      { role: 'user', parts: [{ text: userMessage }] }
    ];

    let response;
    try {
      response = await fetch(proxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: buildSystemInstruction(),
          contents: nextHistory
        })
      });
    } catch {
      const networkErr = new Error('Proxy network error');
      networkErr.userMessage =
        'No se pudo conectar con el asistente IA. Revisá tu conexión o tocá el botón verde para hablar directo con Julio (JR).';
      throw networkErr;
    }

    if (!response.ok) {
      const proxyErr = new Error(`Proxy HTTP ${response.status}`);
      if (response.status === 503) {
        proxyErr.userMessage =
          'El asistente IA todavía no tiene configurada la variable GEMINI_API_KEY en Netlify. Mientras tanto, podés escribirle directo a Julio (JR) desde el botón verde.';
      } else if (response.status === 429) {
        proxyErr.userMessage =
          'Hay muchas consultas en este momento. Esperá unos segundos o tocá el botón verde para hablar directo con Julio (JR).';
      } else {
        proxyErr.userMessage =
          'No se pudo conectar con el asistente IA en este momento. Podés escribirle directo a Julio (JR) desde el botón verde.';
      }
      throw proxyErr;
    }

    const data = await response.json();
    const replyText = (data?.reply || '').trim();
    if (!replyText) {
      const emptyErr = new Error('Empty proxy response');
      emptyErr.userMessage = 'No recibí respuesta. Probá de nuevo o tocá "Hablar con Julio (JR)".';
      throw emptyErr;
    }

    geminiHistory = [
      ...nextHistory,
      { role: 'model', parts: [{ text: replyText }] }
    ].slice(-24);

    return replyText;
  }

  async function callGeminiAPI(apiKey, userMessage) {
    const model = config.geminiModel || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const nextHistory = [
      ...geminiHistory,
      { role: 'user', parts: [{ text: userMessage }] }
    ];

    const payload = {
      system_instruction: {
        parts: [{ text: buildSystemInstruction() }]
      },
      contents: nextHistory,
      generationConfig: {
        temperature: 0.65,
        maxOutputTokens: 1024
      }
    };

    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } catch {
      const networkErr = new Error('Network error');
      networkErr.userMessage = 'No se pudo conectar con Google Gemini. Revisá tu conexión o tocá el botón verde para hablar directo con Julio (JR).';
      throw networkErr;
    }

    if (!response.ok) {
      const apiErr = new Error(`HTTP ${response.status}`);
      if (response.status === 400 || response.status === 401 || response.status === 403) {
        apiErr.userMessage =
          'La API Key configurada no es válida o venció. Revisala en ⚙️ Configuración o hablale directo a Julio (JR) por WhatsApp.';
      } else if (response.status === 429) {
        apiErr.userMessage =
          'Hay muchas consultas en este momento. Esperá unos segundos o tocá el botón verde para hablar directo con Julio (JR).';
      } else {
        apiErr.userMessage =
          `Error de Gemini (${response.status}). Podés consultar directamente con Julio (JR) por WhatsApp.`;
      }
      throw apiErr;
    }

    const data = await response.json();
    const replyParts = data?.candidates?.[0]?.content?.parts;
    const replyText = Array.isArray(replyParts)
      ? replyParts.map((p) => p.text || '').join('').trim()
      : '';

    if (!replyText) {
      const emptyErr = new Error('Empty response');
      emptyErr.userMessage = 'No recibí respuesta del modelo. Probá reformular tu consulta.';
      throw emptyErr;
    }

    geminiHistory = [
      ...nextHistory,
      { role: 'model', parts: [{ text: replyText }] }
    ].slice(-24);

    return replyText;
  }

  /**
   * Flujo comercial guiado cuando no hay API Key / proxy conectado en el
   * navegador, para que los visitantes de redes sociales siempre reciban una
   * atención rápida, útil y con cierre directo al WhatsApp de Julio (JR).
   */
  function buildLocalAssistantReply(input) {
    const q = input.toLowerCase();
    const trimmed = input.trim();

    // Guardamos el turno local para mantener contexto simple
    geminiHistory.push({ role: 'user', parts: [{ text: trimmed }] });

    const isDirectWhatsapp = /hablar con julio|jr\b|jota erre|whatsapp|contact|llamar|escribirle/.test(q);
    const isPricingOrHire = /precio|cu[aá]nto|sale|vale|costo|presupuesto|contrat|quiero uno|me interesa|armar|abono|plan/.test(q);
    const isHasBusiness = /tengo un|tengo una|mi negocio|mi local|mi comercio|emprend|vendo|pizzer|burger|hamburg|ropa|indumentaria|barber|peluqu|helad|caf[eé]|rotiser|ferreter|kiosco|panader|veterinar|est[eé]tica|restaur|delivery|tienda/.test(q);
    const isHowItWorks = /c[oó]mo funciona|que incluye|qu[eé] hace|explic|info|informaci[oó]n|demo/.test(q);

    let reply;

    if (isHowItWorks && !isPricingOrHire && !isHasBusiness) {
      reply =
        'Es súper simple: **Julio (JR • JOTA ERRE)** te arma tu propia página web con un **Vendedor Virtual IA** cargado con tus precios, promos y reglas.\n\n' +
        '• Responde al instante **por texto y por voz**, las 24 horas.\n' +
        '• Arma el pedido completo y te lo manda listo a tu **WhatsApp**.\n' +
        '• Sin abonos caros ni configuraciones complicadas.\n\n' +
        '¿Qué rubro o negocio tenés? Contame así te muestro cómo se adapta al tuyo.';
    } else if (isDirectWhatsapp) {
      reply =
        '¡Buenísimo! Para que **Julio (JR)** te asesore al toque, contame si querés el **nombre de tu comercio y tu rubro**, o tocá directamente el botón verde de abajo y enviale tu consulta por WhatsApp.' +
        '\n\n[RESUMEN_CONSULTA]\n' +
        '*Consulta Vendedor Virtual IA - JOTA ERRE*\n' +
        '• *Comercio:* A confirmar\n' +
        '• *Rubro:* A confirmar\n' +
        '• *Interés:* Quiero hablar directamente con Julio (JR) sobre mi propio Vendedor Virtual IA\n' +
        '• *Origen:* Asistente Virtual Web\n' +
        '[/RESUMEN_CONSULTA]';
    } else if (isPricingOrHire || isHasBusiness) {
      const detail = trimmed.length <= 140 ? trimmed : trimmed.slice(0, 140) + '...';
      reply =
        '¡Me encanta! Un Vendedor Virtual IA se adapta perfecto para responder precios, tomar consultas por voz/texto y enviarte todo armado al WhatsApp las 24 hs, sin abonos caros.\n\n' +
        'Si querés agregar el **nombre de tu comercio** y tu **rubro**, escribímelo acá abajo. ¡O tocá el botón verde para recibir tu presupuesto personalizado directo de **Julio (JR)**!' +
        '\n\n[RESUMEN_CONSULTA]\n' +
        '*Consulta Vendedor Virtual IA - JOTA ERRE*\n' +
        '• *Comercio / Rubro:* A confirmar con Julio\n' +
        `• *Mensaje:* ${detail}\n` +
        '• *Interés:* Quiero info y presupuesto para tener mi propio Vendedor Virtual IA\n' +
        '• *Origen:* Asistente Virtual Web\n' +
        '[/RESUMEN_CONSULTA]';
    } else {
      reply =
        '¡Gracias por escribir! Con **Julio (JR • JOTA ERRE)** podés tener tu propia página con asistente de voz y texto atendiendo las 24 horas y mandando cada pedido directo a tu WhatsApp, sin abonos caros.\n\n' +
        'Contame el **nombre de tu comercio** y **qué vendés o hacés**, o tocá el botón verde para hablar directo con Julio (JR).' +
        '\n\n[RESUMEN_CONSULTA]\n' +
        '*Consulta Vendedor Virtual IA - JOTA ERRE*\n' +
        '• *Comercio:* A confirmar\n' +
        '• *Rubro:* A confirmar\n' +
        `• *Consulta:* ${trimmed.slice(0, 140)}\n` +
        '• *Origen:* Asistente Virtual Web\n' +
        '[/RESUMEN_CONSULTA]';
    }

    geminiHistory.push({ role: 'model', parts: [{ text: reply }] });
    return reply;
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // ==========================================================================
  // VOZ: RECONOCIMIENTO (Web Speech API)
  // ==========================================================================
  function setupSpeechRecognition() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      el.micBtn.title = 'Tu navegador no soporta dictado por voz';
      el.micBtn.addEventListener('click', () => {
        showToast('Tu navegador no soporta dictado por voz. Probá con Chrome o Safari.');
      });
      return;
    }

    recognition = new SpeechRec();
    recognition.lang = 'es-AR';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      isListening = true;
      preSpeechText = el.messageInput.value ? el.messageInput.value.trim() + ' ' : '';
      el.micBtn.classList.add('is-listening');
      el.micBtn.setAttribute('aria-pressed', 'true');
      el.micBtn.setAttribute('aria-label', 'Detener dictado por voz');
      el.voiceStatus.hidden = false;
      el.voiceStatusText.textContent = 'Escuchando... hablá ahora';
    };

    recognition.onresult = (event) => {
      let interim = '';
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalText += transcript;
        } else {
          interim += transcript;
        }
      }
      const combined = `${preSpeechText}${finalText}${interim}`.trimStart();
      el.messageInput.value = combined;
      if (finalText) {
        preSpeechText = `${preSpeechText}${finalText} `;
      }
      autoResizeTextarea();
      updateSendButtonState();
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        showToast('Necesitás permitir el acceso al micrófono para hablar.');
      } else if (event.error === 'no-speech') {
        showToast('No escuché ningún mensaje. Intentá de nuevo.');
      } else if (event.error !== 'aborted') {
        showToast('No se pudo usar el micrófono en este momento.');
      }
      stopListening();
    };

    recognition.onend = () => {
      isListening = false;
      el.micBtn.classList.remove('is-listening');
      el.micBtn.setAttribute('aria-pressed', 'false');
      el.micBtn.setAttribute('aria-label', 'Dictar mensaje por voz');
      el.voiceStatus.hidden = true;
      updateSendButtonState();
      el.messageInput.focus();
    };
  }

  function toggleListening() {
    if (!recognition) return;
    if (isListening) {
      stopListening();
    } else {
      stopSpeaking();
      try {
        recognition.start();
      } catch {
        stopListening();
      }
    }
  }

  function stopListening() {
    if (recognition && isListening) {
      try {
        recognition.stop();
      } catch {
        // Ignorar si ya estaba detenido
      }
    }
  }

  // ==========================================================================
  // VOZ: LECTURA EN VOZ ALTA (SpeechSynthesis)
  // ==========================================================================
  function updateTtsButtonUI() {
    el.ttsToggleBtn.setAttribute('aria-pressed', ttsEnabled ? 'true' : 'false');
    el.ttsToggleBtn.title = ttsEnabled
      ? 'Desactivar lectura en voz alta'
      : 'Activar lectura en voz alta';
    el.ttsToggleBtn.setAttribute('aria-label', el.ttsToggleBtn.title);
  }

  function scoreSpanishVoice(voice) {
    const lang = String(voice.lang || '').toLowerCase().replace('_', '-');
    const name = String(voice.name || '').toLowerCase();
    let score = 0;

    // Priorizar calidad natural / neural / en línea sobre voces robóticas
    if (/(natural|neural|online|wavenet|studio)/.test(name)) score += 60;
    else if (/(enhanced|premium|hd|siri|multilingual)/.test(name)) score += 45;
    else if (/google/.test(name)) score += 35;

    if (/(espeak|pico|compact|festival|basic|mbrola)/.test(name)) score -= 35;
    if (voice.localService === false) score += 12;

    // Preferencia de acento: rioplatense / Latinoamérica / español general
    if (lang === 'es-ar') score += 30;
    else if (lang === 'es-uy') score += 26;
    else if (lang === 'es-419' || lang === 'es-us') score += 22;
    else if (/^es-(mx|co|cl|pe|py|bo|ec|ve|cr|pa|do|gt|hn|sv|ni|pr)$/.test(lang)) score += 16;
    else if (lang === 'es-es') score += 10;
    else score += 6;

    // Desempate por voces en español habitualmente fluidas y claras
    if (/(elena|tomas|tomás|sofia|sofía|valentina|paulina|dalia|camila|lucia|lucía|isabela|monica|mónica|mateo|diego|jorge|alonso)/.test(name)) {
      score += 8;
    }

    return score;
  }

  function pickSpanishVoice() {
    const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
    const spanishVoices = voices.filter((v) =>
      v && v.lang && v.lang.toLowerCase().replace('_', '-').startsWith('es')
    );
    if (!spanishVoices.length) return null;

    spanishVoices.sort((a, b) => scoreSpanishVoice(b) - scoreSpanishVoice(a));
    return spanishVoices[0];
  }

  function cleanTextForSpeech(text) {
    return String(text || '')
      // Quitar enlaces markdown [texto](url) conservando solo el texto (antes de borrar URLs)
      .replace(/\[([^\]]+)\]\((?:https?:\/\/|mailto:|tel:)[^)]+\)/gi, '$1')
      // Quitar URLs completas para no deletrearlas
      .replace(/https?:\/\/\S+/gi, ' ')
      // Quitar emojis, banderas, keycaps, secuencias ZWJ, tonos de piel y selectores
      .replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, ' ')
      .replace(/(?:[0-9#*]\uFE0F?\u20E3)/gu, ' ')
      .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\u200D\uFE0E\uFE0F\u20E3\u{1F3FB}-\u{1F3FF}]/gu, ' ')
      // Quitar viñetas al inicio de línea y convertir separadores en pausas naturales
      .replace(/(^|\r?\n)\s*[•\-*]\s+/g, '$1')
      .replace(/\s*•\s*/g, ', ')
      .replace(/\s*—\s*/g, ', ')
      .replace(/([A-Za-zÁÉÍÓÚáéíóúÑñÜü])\s*\/\s*([A-Za-zÁÉÍÓÚáéíóúÑñÜü])/g, '$1 o $2')
      // Quitar caracteres de formato markdown y viñetas sueltas
      .replace(/[*_`~#|→←↑↓►▸▪■□●○◆◇✓✔✗✘]/g, ' ')
      // Saltos de línea como pausas suaves y limpieza de puntuación repetida
      .replace(/\r?\n+/g, '. ')
      .replace(/,\s*,+/g, ', ')
      .replace(/([.,;:!?])\s*[.,;:!?]+/g, '$1')
      .replace(/\s+([.,;:!?])/g, '$1')
      .replace(/^[.,;:!?\s]+/, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function speakText(text) {
    if (!('speechSynthesis' in window) || !text) return;
    stopSpeaking();

    const cleaned = cleanTextForSpeech(text);
    if (!cleaned) return;

    const utterance = new SpeechSynthesisUtterance(cleaned);
    const voice = pickSpanishVoice();
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang || 'es-AR';
    } else {
      utterance.lang = 'es-AR';
    }
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    activeUtterance = utterance;
    utterance.onend = () => {
      if (activeUtterance === utterance) activeUtterance = null;
    };
    utterance.onerror = () => {
      if (activeUtterance === utterance) activeUtterance = null;
    };

    window.speechSynthesis.speak(utterance);
  }

  function stopSpeaking() {
    activeUtterance = null;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  // ==========================================================================
  // MODO LLAMADA DE VOZ EN VIVO (MANOS LIBRES CONTINUO)
  // ==========================================================================
  function getSpeechRecognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function formatCallDuration(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function startCallTimer() {
    stopCallTimer();
    callStartedAt = Date.now();
    if (el.callTimer) el.callTimer.textContent = '00:00';
    callTimerInterval = setInterval(() => {
      if (!callActive || !el.callTimer) return;
      const elapsed = Math.floor((Date.now() - callStartedAt) / 1000);
      el.callTimer.textContent = formatCallDuration(elapsed);
    }, 1000);
  }

  function stopCallTimer() {
    if (callTimerInterval) {
      clearInterval(callTimerInterval);
      callTimerInterval = null;
    }
  }

  function clearCallTimers() {
    if (callRestartTimer) {
      clearTimeout(callRestartTimer);
      callRestartTimer = null;
    }
    if (callTtsWatchdog) {
      clearTimeout(callTtsWatchdog);
      callTtsWatchdog = null;
    }
  }

  function setCallHint(message) {
    if (!el.callHint) return;
    if (message) {
      el.callHint.textContent = message;
      el.callHint.hidden = false;
    } else {
      el.callHint.textContent = '';
      el.callHint.hidden = true;
    }
  }

  function formatCaptionText(text) {
    return String(text || '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/\*/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function setCallState(nextState, { stateLabel = null, caption = null } = {}) {
    callState = nextState;
    if (el.callModal) el.callModal.dataset.callState = nextState;

    const defaultLabels = {
      idle: 'Llamada finalizada',
      greeting: 'Saludando...',
      listening: 'Escuchando... hablá ahora',
      thinking: 'Pensando respuesta...',
      speaking: 'Hablando...',
      manual: 'Tocá el micrófono para hablar',
      unsupported: 'Voz continua no disponible'
    };

    if (el.callStateText) {
      el.callStateText.textContent = stateLabel || defaultLabels[nextState] || '';
    }
    if (caption !== null && el.callCaption) {
      el.callCaption.textContent = formatCaptionText(caption);
      el.callCaption.scrollTop = 0;
    }

    if (el.callSpeakBtn && el.callSpeakLabel) {
      if (nextState === 'listening') {
        el.callSpeakBtn.disabled = false;
        el.callSpeakBtn.setAttribute('aria-label', 'Terminar de hablar y enviar');
        el.callSpeakLabel.textContent = 'Enviar ahora';
      } else if (nextState === 'speaking' || nextState === 'greeting') {
        el.callSpeakBtn.disabled = false;
        el.callSpeakBtn.setAttribute('aria-label', 'Interrumpir y hablar ahora');
        el.callSpeakLabel.textContent = 'Interrumpir';
      } else if (nextState === 'thinking') {
        el.callSpeakBtn.disabled = true;
        el.callSpeakBtn.setAttribute('aria-label', 'Procesando tu mensaje');
        el.callSpeakLabel.textContent = 'Procesando...';
      } else if (nextState === 'unsupported') {
        el.callSpeakBtn.disabled = true;
        el.callSpeakBtn.setAttribute('aria-label', 'Micrófono no soportado en este navegador');
        el.callSpeakLabel.textContent = 'No disponible';
      } else {
        el.callSpeakBtn.disabled = false;
        el.callSpeakBtn.setAttribute('aria-label', 'Tocá para hablar');
        el.callSpeakLabel.textContent = 'Tocá para hablar';
      }
    }
  }

  function stopCallRecognition(reason = 'cancel') {
    callAbortReason = reason;
    if (callRecognition) {
      const rec = callRecognition;
      if (reason === 'cancel') {
        callRecognition = null;
      }
      try {
        if (reason === 'cancel') {
          rec.abort();
        } else {
          rec.stop();
        }
      } catch {
        // Ignorar si el reconocimiento ya se había detenido
      }
    }
  }

  function cancelCallSpeech() {
    clearCallTimers();
    stopSpeaking();
  }

  function scheduleCallListening(sessionId, delayMs = CALL_MIC_RESTART_DELAY_MS) {
    if (callRestartTimer) clearTimeout(callRestartTimer);
    callRestartTimer = setTimeout(() => {
      callRestartTimer = null;
      if (!callActive || sessionId !== callSessionId) return;
      beginCallListening(sessionId);
    }, delayMs);
  }

  function speakCallText(text, sessionId, onComplete) {
    clearCallTimers();
    stopSpeaking();

    const cleaned = cleanTextForSpeech(text);
    const finishOnce = (() => {
      let done = false;
      return () => {
        if (done) return;
        done = true;
        if (callTtsWatchdog) {
          clearTimeout(callTtsWatchdog);
          callTtsWatchdog = null;
        }
        if (activeUtterance) activeUtterance = null;
        if (!callActive || sessionId !== callSessionId) return;
        if (typeof onComplete === 'function') onComplete();
      };
    })();

    if (!('speechSynthesis' in window) || !cleaned) {
      callTtsWatchdog = setTimeout(finishOnce, 350);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(cleaned);
    const voice = pickSpanishVoice();
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang || 'es-AR';
    } else {
      utterance.lang = 'es-AR';
    }
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    activeUtterance = utterance;
    utterance.onend = () => {
      if (activeUtterance === utterance) activeUtterance = null;
      finishOnce();
    };
    utterance.onerror = () => {
      if (activeUtterance === utterance) activeUtterance = null;
      finishOnce();
    };

    // Resguardo por si un navegador móvil omite onend
    const checkWatchdog = (remainingMs) => {
      callTtsWatchdog = setTimeout(() => {
        if (!callActive || sessionId !== callSessionId) return;
        if (window.speechSynthesis.speaking && remainingMs > 0) {
          checkWatchdog(remainingMs - 2000);
        } else {
          finishOnce();
        }
      }, 2000);
    };
    const maxWaitMs = Math.min(45000, Math.max(8000, cleaned.length * 140));
    checkWatchdog(maxWaitMs);

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      finishOnce();
    }
  }

  function checkMicPermissionHint(sessionId) {
    if (!navigator.permissions || typeof navigator.permissions.query !== 'function') return;
    navigator.permissions
      .query({ name: 'microphone' })
      .then((status) => {
        if (!callActive || sessionId !== callSessionId) return;
        if (status.state === 'prompt') {
          setCallHint('Cuando termine el saludo, tocá "Permitir" si tu navegador te pide acceso al micrófono.');
        } else if (status.state === 'denied') {
          setCallHint('El micrófono está bloqueado. Habilitalo en el icono de candado/ajustes de tu navegador para hablar.');
        }
      })
      .catch(() => {
        // Algunos navegadores (ej. Safari antiguo) no soportan query('microphone')
      });
  }

  function beginCallListening(sessionId) {
    if (!callActive || sessionId !== callSessionId) return;

    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec) {
      setCallState('unsupported', {
        stateLabel: 'Tu navegador no soporta voz continua',
        caption: 'Para usar el Modo Llamada, abrí esta página en Chrome o Safari. También podés seguir usando el chat de texto.'
      });
      setCallHint('Tip: tocá "Colgar" para continuar por el chat escrito.');
      return;
    }

    stopCallRecognition('cancel');
    stopSpeaking();
    callAbortReason = null;

    let rec;
    try {
      rec = new SpeechRec();
    } catch {
      setCallState('manual', {
        stateLabel: 'No pudimos activar el micrófono automáticamente',
        caption: 'Tocá el botón central del micrófono para empezar a hablar.'
      });
      return;
    }

    callRecognition = rec;
    rec.lang = 'es-AR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let finalTranscript = '';
    let latestTranscript = '';
    let fatalError = null;

    rec.onstart = () => {
      if (!callActive || sessionId !== callSessionId || callRecognition !== rec) return;
      setCallState('listening', {
        stateLabel: 'Escuchando... hablá tranquilo',
        caption: 'Te escucho...'
      });
      setCallHint('');
    };

    rec.onresult = (event) => {
      if (!callActive || sessionId !== callSessionId || callRecognition !== rec) return;
      let interim = '';
      finalTranscript = '';
      for (let i = 0; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interim += transcript;
        }
      }
      latestTranscript = `${finalTranscript}${interim}`.trim();
      if (latestTranscript) {
        callSilenceCount = 0;
        if (el.callCaption) {
          el.callCaption.textContent = `Vos: "${latestTranscript}"`;
        }
      }
    };

    rec.onerror = (event) => {
      if (!callActive || sessionId !== callSessionId || callRecognition !== rec) return;
      const err = event.error;
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        fatalError = err;
        setCallState('manual', {
          stateLabel: 'Permiso de micrófono necesario',
          caption: 'Para conversar por voz, permití el acceso al micrófono en tu navegador y tocá el botón central.'
        });
        setCallHint('Si no aparece el cartel de permiso, revisá los permisos del sitio en el candado de la barra superior.');
      } else if (err === 'audio-capture') {
        fatalError = err;
        setCallState('manual', {
          stateLabel: 'No detectamos un micrófono',
          caption: 'Revisá que tu dispositivo tenga un micrófono activo y volvé a tocar el botón central.'
        });
      } else if (err === 'network') {
        fatalError = err;
        setCallState('manual', {
          stateLabel: 'Error de red en la voz',
          caption: 'Hubo un corte temporal al escuchar. Tocá el botón central para reintentar.'
        });
      }
    };

    rec.onend = () => {
      if (callRecognition !== rec) return;
      callRecognition = null;
      if (!callActive || sessionId !== callSessionId) return;

      const reason = callAbortReason;
      callAbortReason = null;

      if (reason === 'cancel' || fatalError) return;

      const spoken = (finalTranscript || latestTranscript).trim();
      if (spoken.length >= 2) {
        callSilenceCount = 0;
        submitCallUtterance(spoken, sessionId);
        return;
      }

      if (reason === 'manual_send') {
        setCallState('manual', {
          stateLabel: 'No alcancé a escucharte',
          caption: 'Tocá el botón central y hablale al asistente.'
        });
        return;
      }

      callSilenceCount += 1;
      if (callSilenceCount < MAX_CALL_SILENT_RETRIES) {
        setCallState('listening', {
          stateLabel: 'Sigo escuchando...',
          caption: 'Cuando quieras, decime qué tipo de negocio tenés o tu consulta.'
        });
        scheduleCallListening(sessionId, CALL_MIC_RESTART_DELAY_MS);
      } else {
        setCallState('manual', {
          stateLabel: 'En pausa por silencio',
          caption: 'Tocá el botón central del micrófono cuando quieras seguir hablando.'
        });
      }
    };

    try {
      rec.start();
    } catch {
      if (callRecognition === rec) callRecognition = null;
      setCallState('manual', {
        stateLabel: 'Tocá el micrófono para hablar',
        caption: 'Tu navegador necesita un toque para activar el micrófono.'
      });
    }
  }

  async function submitCallUtterance(userText, sessionId) {
    if (!callActive || sessionId !== callSessionId) return;

    setCallState('thinking', {
      stateLabel: 'Pensando respuesta...',
      caption: `Vos: "${userText}"`
    });
    setCallHint('');

    // Reflejar también la conversación de voz en el chat de texto
    appendMessage({ role: 'user', text: userText });

    const apiKey = (config.geminiApiKey || '').trim();
    const proxyUrl = (config.apiProxyUrl || '').trim();

    try {
      let rawReply;
      if (apiKey) {
        rawReply = await callGeminiAPI(apiKey, userText);
      } else if (proxyUrl) {
        rawReply = await callProxyAPI(proxyUrl, userText);
      } else {
        await delay(400);
        rawReply = buildLocalAssistantReply(userText);
      }

      if (!callActive || sessionId !== callSessionId) return;

      const { cleanText, summaryText } = parseSummaryFromReply(rawReply);
      appendMessage({ role: 'bot', text: cleanText, summaryText });

      if (summaryText && el.callWhatsappBtn) {
        const waUrl = buildWhatsappUrl(summaryText);
        if (waUrl) {
          el.callWhatsappBtn.href = waUrl;
          el.callWhatsappBtn.hidden = false;
        }
      }

      const spokenText = summaryText
        ? `${cleanText} Ya te dejé listo el botón verde para enviar tu resumen por WhatsApp a Julio.`
        : cleanText;

      setCallState('speaking', {
        stateLabel: 'Hablando...',
        caption: cleanText
      });

      speakCallText(spokenText, sessionId, () => {
        if (!callActive || sessionId !== callSessionId) return;
        callSilenceCount = 0;
        scheduleCallListening(sessionId, CALL_MIC_RESTART_DELAY_MS);
      });
    } catch (err) {
      if (!callActive || sessionId !== callSessionId) return;

      const msg =
        err?.userMessage ||
        'Ups, hubo un problema de conexión. Probá de nuevo o tocá el botón verde para hablar directo con Julio (JR).';

      appendMessage({ role: 'bot', text: msg, isError: true });

      const isConfigMissing = String(err?.message || '').includes('503');
      setCallState('speaking', {
        stateLabel: isConfigMissing ? 'Configuración pendiente' : 'Hubo un problema de conexión',
        caption: msg
      });

      speakCallText(msg, sessionId, () => {
        if (!callActive || sessionId !== callSessionId) return;
        if (isConfigMissing) {
          setCallState('manual', {
            stateLabel: 'En pausa',
            caption: msg
          });
        } else {
          scheduleCallListening(sessionId, CALL_MIC_RESTART_DELAY_MS);
        }
      });
    }
  }

  function startVoiceCall() {
    if (callActive) return;

    // Detener dictado/lectura del chat escrito para evitar choques
    if (isListening) stopListening();
    stopSpeaking();
    clearCallTimers();

    callActive = true;
    callSessionId += 1;
    const mySession = callSessionId;
    callSilenceCount = 0;
    callAbortReason = null;

    if (el.callWhatsappBtn) el.callWhatsappBtn.hidden = true;
    if (el.callModal) el.callModal.hidden = false;
    startCallTimer();

    const greeting =
      (config.callGreeting || DEFAULT_CFG.callGreeting || '').trim() ||
      '¡Hola! Soy el asistente virtual de Julio, alias JR, de JOTA ERRE. ¿Qué tipo de negocio tenés?';

    const hasSpeechRec = Boolean(getSpeechRecognitionCtor());
    setCallState('greeting', {
      stateLabel: 'Saludando...',
      caption: greeting
    });
    setCallHint('');

    if (!hasSpeechRec) {
      setCallHint('Tu navegador no soporta voz continua. Igual podés escuchar el saludo o volver al chat escrito.');
    } else {
      checkMicPermissionHint(mySession);
    }

    // Iniciar saludo dentro del gesto del usuario para habilitar audio en celulares
    speakCallText(greeting, mySession, () => {
      if (!callActive || mySession !== callSessionId) return;
      if (!hasSpeechRec) {
        setCallState('unsupported', {
          stateLabel: 'Tu navegador no soporta voz continua',
          caption: 'Abrí la página en Chrome o Safari para hablar manos libres, o tocá "Colgar" para escribir.'
        });
        return;
      }
      scheduleCallListening(mySession, CALL_MIC_RESTART_DELAY_MS);
    });
  }

  function handleCallSpeakButton() {
    if (!callActive) return;
    const mySession = callSessionId;

    if (callState === 'greeting' || callState === 'speaking') {
      // Interrumpir al asistente para hablar enseguida (barge-in)
      cancelCallSpeech();
      callSilenceCount = 0;
      beginCallListening(mySession);
    } else if (callState === 'listening') {
      stopCallRecognition('manual_send');
    } else if (callState === 'manual') {
      callSilenceCount = 0;
      beginCallListening(mySession);
    } else if (callState === 'unsupported') {
      showToast('Probá con Chrome o Safari para conversar por voz.');
    }
  }

  function endVoiceCall() {
    if (!callActive && (!el.callModal || el.callModal.hidden)) return;
    callActive = false;
    callSessionId += 1;
    clearCallTimers();
    stopCallTimer();
    stopCallRecognition('cancel');
    stopSpeaking();

    callState = 'idle';
    if (el.callModal) {
      el.callModal.dataset.callState = 'idle';
      el.callModal.hidden = true;
    }
    setCallHint('');
    scrollToBottom();
    if (el.startCallBtn) el.startCallBtn.focus();
  }

  // ==========================================================================
  // MODAL DE CONFIGURACIÓN
  // ==========================================================================
  function updateApiKeyStatusPill() {
    const hasKey = Boolean(el.cfgApiKey.value.trim());
    el.apiKeyStatusPill.textContent = hasKey ? 'Configurada' : 'Sin configurar';
    el.apiKeyStatusPill.classList.toggle('pill-ok', hasKey);
    el.apiKeyStatusPill.classList.toggle('pill-missing', !hasKey);
  }

  function openSettingsModal() {
    el.cfgApiKey.value = config.geminiApiKey || '';
    el.cfgWhatsapp.value = config.whatsappNumber || '';
    el.cfgStatusMode.value = config.statusMode || 'open';
    el.cfgBusinessName.value = config.businessName || '';
    el.cfgHoursText.value = config.hoursText || '';
    el.cfgWelcome.value = config.welcomeMessage || '';
    el.cfgKnowledge.value = config.businessKnowledge || '';
    el.cfgApiKey.type = 'password';
    el.toggleApiKeyVisBtn.textContent = 'Mostrar';
    updateApiKeyStatusPill();

    el.settingsModal.hidden = false;
    setTimeout(() => el.cfgApiKey.focus(), 50);
  }

  function closeSettingsModal() {
    el.settingsModal.hidden = true;
  }

  function handleSaveSettings(e) {
    e.preventDefault();
    const cleanedPhone = sanitizePhone(el.cfgWhatsapp.value);
    const nextBusinessName = el.cfgBusinessName.value.trim() || DEFAULT_CFG.businessName;
    const welcomeChanged = el.cfgWelcome.value.trim() !== (config.welcomeMessage || '').trim();
    const nameChanged = nextBusinessName !== config.businessName;

    saveConfig({
      geminiApiKey: el.cfgApiKey.value.trim(),
      whatsappNumber: cleanedPhone,
      statusMode: el.cfgStatusMode.value || 'open',
      businessName: nextBusinessName,
      hoursText: el.cfgHoursText.value.trim() || DEFAULT_CFG.hoursText,
      welcomeMessage: el.cfgWelcome.value.trim() || DEFAULT_CFG.welcomeMessage,
      businessKnowledge: el.cfgKnowledge.value.trim() || DEFAULT_CFG.businessKnowledge
    });

    applyConfigToUI();
    closeSettingsModal();
    showToast('Configuración guardada en este navegador');

    if (geminiHistory.length === 0 && (welcomeChanged || nameChanged)) {
      startNewConversation();
    }
  }

  function handleRestoreDefaults() {
    const confirmed = window.confirm('¿Querés restaurar los valores por defecto de Julio (JR • JOTA ERRE)?');
    if (!confirmed) return;

    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignorar
    }
    config = { ...DEFAULT_CFG };
    applyConfigToUI();
    closeSettingsModal();
    startNewConversation();
    showToast('Valores restaurados');
  }

  // ==========================================================================
  // UTILIDADES Y EVENTOS
  // ==========================================================================
  function autoResizeTextarea() {
    el.messageInput.style.height = 'auto';
    el.messageInput.style.height = `${Math.min(el.messageInput.scrollHeight, 112)}px`;
  }

  function updateSendButtonState() {
    const hasText = el.messageInput.value.trim().length > 0;
    el.sendBtn.disabled = !hasText || isWaiting;
  }

  function showToast(message) {
    if (toastTimer) clearTimeout(toastTimer);
    el.toast.textContent = message;
    el.toast.hidden = false;
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 3000);
  }

  function bindEvents() {
    el.chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      handleSendMessage();
    });

    el.messageInput.addEventListener('input', () => {
      autoResizeTextarea();
      updateSendButtonState();
    });

    el.messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSendMessage();
      }
    });

    if (el.startCallBtn) {
      el.startCallBtn.addEventListener('click', startVoiceCall);
    }
    if (el.callSpeakBtn) {
      el.callSpeakBtn.addEventListener('click', handleCallSpeakButton);
    }
    if (el.hangupCallBtn) {
      el.hangupCallBtn.addEventListener('click', endVoiceCall);
    }

    el.headerWhatsappBtn.addEventListener('click', (e) => {
      if (!buildWhatsappUrl('test')) {
        e.preventDefault();
        showToast('Configurá el WhatsApp en ⚙️ Configuración.');
        openSettingsModal();
      }
    });

    if (recognition) {
      el.micBtn.addEventListener('click', toggleListening);
    }

    el.ttsToggleBtn.addEventListener('click', () => {
      if (!('speechSynthesis' in window)) {
        showToast('Tu navegador no soporta lectura en voz alta.');
        return;
      }
      ttsEnabled = !ttsEnabled;
      saveTtsPreference(ttsEnabled);
      updateTtsButtonUI();
      if (!ttsEnabled) {
        stopSpeaking();
        showToast('Lectura en voz alta desactivada');
      } else {
        showToast('Lectura en voz alta activada');
      }
    });

    el.resetChatBtn.addEventListener('click', () => {
      startNewConversation();
      showToast('Conversación reiniciada');
    });

    el.settingsBtn.addEventListener('click', openSettingsModal);
    el.closeSettingsBtn.addEventListener('click', closeSettingsModal);
    el.cancelSettingsBtn.addEventListener('click', closeSettingsModal);
    el.settingsForm.addEventListener('submit', handleSaveSettings);
    el.restoreDefaultsBtn.addEventListener('click', handleRestoreDefaults);
    el.cfgApiKey.addEventListener('input', updateApiKeyStatusPill);

    el.toggleApiKeyVisBtn.addEventListener('click', () => {
      const hidden = el.cfgApiKey.type === 'password';
      el.cfgApiKey.type = hidden ? 'text' : 'password';
      el.toggleApiKeyVisBtn.textContent = hidden ? 'Ocultar' : 'Mostrar';
    });

    el.settingsModal.addEventListener('click', (e) => {
      if (e.target === el.settingsModal) closeSettingsModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (callActive) {
          endVoiceCall();
        } else if (!el.settingsModal.hidden) {
          closeSettingsModal();
        }
      }
    });

    window.addEventListener('pagehide', () => {
      if (callActive) endVoiceCall();
    });

    if ('speechSynthesis' in window && window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices();
      };
    }

    setInterval(() => {
      if (config.statusMode === 'auto') applyConfigToUI();
    }, 60_000);
  }

  init();
})();
