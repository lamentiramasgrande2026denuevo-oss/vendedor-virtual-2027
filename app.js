/**
 * ============================================================================
 * BURGER DEMO — Lógica del Agente Vendedor Virtual
 * ============================================================================
 * - Persistencia en localStorage (API Key, WhatsApp, menú, reglas, voz)
 * - Conexión directa a Google Gemini (gemini-2.5-flash)
 * - Reconocimiento de voz (Web Speech API en español)
 * - Lectura en voz alta opcional (SpeechSynthesis en español)
 * - Cierre de venta automático con resumen y botón directo a WhatsApp
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'burger_demo_config_v1';
  const TTS_STORAGE_KEY = 'burger_demo_tts_v1';
  const ORDER_BLOCK_RE = /\[PEDIDO_CONFIRMADO\]([\s\S]*?)\[\/PEDIDO_CONFIRMADO\]/i;

  const DEFAULT_CFG = window.DEFAULT_CONFIG || {
    businessName: 'Burger Demo',
    tagline: 'Smash Burgers Artesanales',
    logoUrl: 'assets/logo.png',
    hoursText: 'Todos los días · 12:00 a 00:00 hs',
    statusMode: 'open',
    openHour: 12,
    closeHour: 24,
    whatsappNumber: '5491112345678',
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    welcomeMessage: '¡Hola! ¿Cómo va? ¿Qué tenés ganas de pedir hoy?',
    quickPrompts: ['Ver el menú', 'Promos de hoy', 'Recomendame una', 'Quiero pedir'],
    businessKnowledge: ''
  };

  // --- Estado en memoria ---
  let config = loadConfig();
  let ttsEnabled = loadTtsPreference();
  // Historial multi-turno enviado a Gemini (siempre empieza con role: 'user')
  let geminiHistory = [];
  let isWaiting = false;
  let recognition = null;
  let isListening = false;
  let preSpeechText = '';
  let toastTimer = null;

  // --- Referencias del DOM ---
  const el = {
    brandLogo: document.getElementById('brandLogo'),
    businessName: document.getElementById('businessName'),
    statusBadge: document.getElementById('statusBadge'),
    statusText: document.getElementById('statusText'),
    statusDotOverlay: document.getElementById('statusDotOverlay'),
    hoursText: document.getElementById('hoursText'),

    ttsToggleBtn: document.getElementById('ttsToggleBtn'),
    resetChatBtn: document.getElementById('resetChatBtn'),
    settingsBtn: document.getElementById('settingsBtn'),

    apiNoticeBanner: document.getElementById('apiNoticeBanner'),
    openSettingsFromBannerBtn: document.getElementById('openSettingsFromBannerBtn'),

    chatMessages: document.getElementById('chatMessages'),
    quickPromptsBar: document.getElementById('quickPromptsBar'),
    voiceStatus: document.getElementById('voiceStatus'),
    voiceStatusText: document.getElementById('voiceStatusText'),

    chatForm: document.getElementById('chatForm'),
    messageInput: document.getElementById('messageInput'),
    micBtn: document.getElementById('micBtn'),
    sendBtn: document.getElementById('sendBtn'),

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
      return {
        ...DEFAULT_CFG,
        ...parsed,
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
  // RENDERIZADO DEL ENCABEZADO Y ESTADO
  // ==========================================================================
  function isStoreOpen() {
    if (config.statusMode === 'open') return true;
    if (config.statusMode === 'closed') return false;
    const hour = new Date().getHours();
    const openH = Number(config.openHour ?? 12);
    const closeH = Number(config.closeHour ?? 24);
    if (openH < closeH) {
      return hour >= openH && hour < closeH;
    }
    // Horario que cruza medianoche (ej. 18 a 2)
    return hour >= openH || hour < closeH;
  }

  function applyConfigToUI() {
    const name = (config.businessName || 'Burger Demo').trim();
    const hours = (config.hoursText || 'Consultar horarios').trim();
    const open = isStoreOpen();

    document.title = `${name} — Vendedor Virtual`;
    el.businessName.textContent = name;
    el.hoursText.textContent = hours;

    if (config.logoUrl) {
      el.brandLogo.src = config.logoUrl;
      el.brandLogo.alt = `Logo de ${name}`;
    }

    el.statusBadge.classList.toggle('status-open', open);
    el.statusBadge.classList.toggle('status-closed', !open);
    el.statusText.textContent = open ? 'Abierto ahora' : 'Cerrado ahora';
    el.statusDotOverlay.classList.toggle('is-closed', !open);

    const hasKey = Boolean((config.geminiApiKey || '').trim());
    el.apiNoticeBanner.hidden = hasKey;
  }

  function renderQuickPrompts() {
    el.quickPromptsBar.innerHTML = '';
    const prompts = Array.isArray(config.quickPrompts) && config.quickPrompts.length > 0
      ? config.quickPrompts
      : ['Ver el menú', 'Promos de hoy', 'Recomendame una', 'Quiero pedir'];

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

    const welcome = (config.welcomeMessage || DEFAULT_CFG.welcomeMessage)
      .replaceAll('Burger Demo', config.businessName || 'Burger Demo');

    appendMessage({
      role: 'bot',
      text: welcome
    });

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
   * Escapa HTML para evitar XSS y luego aplica formato ligero tipo WhatsApp.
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

  function parseOrderFromReply(text) {
    const match = String(text).match(ORDER_BLOCK_RE);
    if (!match) {
      return { cleanText: String(text).trim(), orderSummary: null };
    }
    const orderSummary = match[1].trim();
    const cleanText = String(text).replace(ORDER_BLOCK_RE, '').trim();
    return {
      cleanText: cleanText || '¡Genial! Acá tenés el resumen de tu pedido listo para enviar:',
      orderSummary: orderSummary || null
    };
  }

  function sanitizePhone(raw) {
    return String(raw || '').replace(/\D+/g, '');
  }

  function buildOrderCard(orderSummary) {
    const card = document.createElement('section');
    card.className = 'order-card';
    card.setAttribute('aria-label', 'Resumen de tu pedido');

    const header = document.createElement('div');
    header.className = 'order-card-header';
    header.innerHTML = `
      <h3 class="order-card-title">🧾 Resumen de tu pedido</h3>
      <span class="order-card-badge">Listo</span>
    `;
    card.appendChild(header);

    const body = document.createElement('div');
    body.className = 'order-card-body';

    const lines = orderSummary.split(/\r?\n/).filter((l) => l.trim().length > 0);
    lines.forEach((line) => {
      const div = document.createElement('div');
      const isTotal = /total/i.test(line);
      if (isTotal) div.className = 'order-line-total';
      // Limpiamos asteriscos de Markdown de WhatsApp para la vista visual
      div.textContent = line.replace(/\*/g, '');
      body.appendChild(div);
    });
    card.appendChild(body);

    const actions = document.createElement('div');
    actions.className = 'order-card-actions';

    const cleanPhone = sanitizePhone(config.whatsappNumber);
    const hasValidPhone = cleanPhone.length >= 8;

    const waBtn = document.createElement('a');
    waBtn.className = 'whatsapp-cta';
    waBtn.textContent = '📲 Enviar pedido por WhatsApp';

    if (hasValidPhone) {
      const encoded = encodeURIComponent(orderSummary);
      waBtn.href = `https://wa.me/${cleanPhone}?text=${encoded}`;
      waBtn.target = '_blank';
      waBtn.rel = 'noopener noreferrer';
    } else {
      waBtn.href = '#';
      waBtn.addEventListener('click', (e) => {
        e.preventDefault();
        showToast('Configurá el número de WhatsApp del comercio en ⚙️');
        openSettingsModal();
      });
    }
    actions.appendChild(waBtn);

    if (!hasValidPhone) {
      const warn = document.createElement('div');
      warn.className = 'order-warning';
      warn.textContent = 'Falta configurar el WhatsApp del comercio en ⚙️ Configuración.';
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
        await navigator.clipboard.writeText(orderSummary);
        showToast('Resumen copiado al portapapeles');
      } catch {
        showToast('No se pudo copiar automáticamente');
      }
    });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'order-link-btn';
    editBtn.textContent = 'Modificar pedido';
    editBtn.addEventListener('click', () => {
      el.messageInput.focus();
      el.messageInput.placeholder = 'Decime qué querés cambiar o agregar...';
    });

    secondary.appendChild(copyBtn);
    secondary.appendChild(editBtn);
    actions.appendChild(secondary);
    card.appendChild(actions);

    return card;
  }

  function appendMessage({ role, text, orderSummary = null, isError = false }) {
    const row = document.createElement('div');
    row.className = `message-row ${role}`;
    if (orderSummary) row.classList.add('has-order');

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

    if (orderSummary) {
      row.appendChild(buildOrderCard(orderSummary));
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
  }

  // ==========================================================================
  // ENVÍO DE MENSAJES Y CONEXIÓN A GEMINI
  // ==========================================================================
  async function handleSendMessage() {
    const text = el.messageInput.value.trim();
    if (!text || isWaiting) return;

    if (isListening) stopListening();
    stopSpeaking();

    // Limpiar input y mostrar mensaje del cliente
    el.messageInput.value = '';
    autoResizeTextarea();
    el.messageInput.placeholder = 'Escribí tu pedido o consulta...';
    updateSendButtonState();

    appendMessage({ role: 'user', text });
    isWaiting = true;
    updateSendButtonState();
    appendTypingIndicator();

    const apiKey = (config.geminiApiKey || '').trim();

    try {
      let rawReply;
      if (apiKey) {
        rawReply = await callGeminiAPI(apiKey, text);
      } else {
        // Modo vista previa amigable si todavía no cargaron la API Key
        await delay(650);
        rawReply = buildDemoPreviewReply(text);
      }

      removeTypingIndicator();
      const { cleanText, orderSummary } = parseOrderFromReply(rawReply);

      appendMessage({
        role: 'bot',
        text: cleanText,
        orderSummary
      });

      if (ttsEnabled) {
        const spokenText = orderSummary
          ? `${cleanText} Ya tenés listo el botón verde para enviar el pedido por WhatsApp.`
          : cleanText;
        speakText(spokenText);
      }
    } catch (err) {
      removeTypingIndicator();
      appendMessage({
        role: 'bot',
        text: err.userMessage || 'Ups, hubo un problema al conectar con el vendedor IA. Probá de nuevo en un ratito.',
        isError: true
      });
    } finally {
      isWaiting = false;
      updateSendButtonState();
    }
  }

  function buildSystemInstruction() {
    const name = (config.businessName || 'Burger Demo').trim();
    const hours = (config.hoursText || 'Todos los días · 12:00 a 00:00 hs').trim();
    const status = isStoreOpen() ? 'ABIERTO ahora' : 'CERRADO en este momento';
    const knowledge = (config.businessKnowledge || '').trim();

    return `Sos el vendedor virtual oficial de "${name}".
Estado actual del local: ${status}. Horario: ${hours}.

Tu objetivo es atender a los clientes como el mejor vendedor de mostrador/WhatsApp de Argentina:
- Hablá en español argentino natural y cercano (voseo: "tenés", "querés", "dale", "buenísimo").
- Sé amable, persuasivo, claro y breve (ideal para leer en el celular).
- Basate ESTRICTAMENTE en el catálogo, precios, promociones y reglas de abajo. No inventes productos ni precios.
- Cuando sea útil, sugerí sutilmente un combo, bebida o acompañamiento.

=== INFORMACIÓN, MENÚ Y REGLAS DEL NEGOCIO ===
${knowledge}

=== REGLA CRÍTICA DE CIERRE DE PEDIDO ===
SOLO cuando el cliente ya haya CONFIRMADO qué productos quiere pedir (por ejemplo dice "dale, confirmo", "quiero eso", "mandame esas dos", "sí, cerralo", "armame el pedido"), incluí al FINAL de tu respuesta un bloque exacto con este formato (y sin usar triple backticks):

[PEDIDO_CONFIRMADO]
*Pedido - ${name}*
• [Cantidad]x [Producto] ($[precio unitario o subtotal])
...
*Total estimado:* $[total]
*Modalidad:* [Retiro en local / Envío a domicilio (dirección si la dio) / A confirmar]
*Medio de pago:* [El que indicó / A confirmar]
*Notas:* [Solo si pidió cambios, sin cebolla, etc.]
[/PEDIDO_CONFIRMADO]

Si el cliente todavía está preguntando, mirando el menú o no confirmó qué llevar, NO incluyas el bloque [PEDIDO_CONFIRMADO].
Si luego de confirmar el cliente cambia o agrega algo, volvé a incluir un bloque [PEDIDO_CONFIRMADO] actualizado con el nuevo total.
Revisá con cuidado todas las cuentas matemáticas antes de escribir el total estimado.`;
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
      networkErr.userMessage = 'No se pudo conectar con Google Gemini. Revisá tu conexión a internet e intentá de nuevo.';
      throw networkErr;
    }

    if (!response.ok) {
      let detail = '';
      try {
        const errJson = await response.json();
        detail = errJson?.error?.message || '';
      } catch {
        detail = '';
      }

      const apiErr = new Error(`HTTP ${response.status}: ${detail}`);
      if (response.status === 400 || response.status === 401 || response.status === 403) {
        apiErr.userMessage =
          'La API Key de Gemini no es válida o no tiene permisos. Tocá el ícono ⚙️ arriba a la derecha para revisarla.';
      } else if (response.status === 429) {
        apiErr.userMessage =
          'Se alcanzó el límite temporal de consultas de la API Key. Esperá unos segundos y probá de nuevo.';
      } else {
        apiErr.userMessage =
          `Error de Gemini (${response.status}). Verificá tu API Key en ⚙️ o intentá nuevamente.`;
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
      emptyErr.userMessage = 'No recibí respuesta del modelo. Probá reformular tu mensaje.';
      throw emptyErr;
    }

    // Guardamos el turno exitoso en el historial
    geminiHistory = [
      ...nextHistory,
      { role: 'model', parts: [{ text: replyText }] }
    ];

    // Mantenemos el historial acotado para rapidez y bajo consumo de tokens
    if (geminiHistory.length > 24) {
      geminiHistory = geminiHistory.slice(-24);
    }

    return replyText;
  }

  /**
   * Respuesta simulada únicamente cuando no hay API Key guardada, para que
   * cualquier persona pueda probar la interfaz y el botón de WhatsApp al instante.
   */
  function buildDemoPreviewReply(input) {
    const q = input.toLowerCase();
    const name = config.businessName || 'Burger Demo';

    if (/confirm|quiero pedir|combo d[uú]o|mandame|cerralo|armame|dame\s+1|dame\s+2|llevo/.test(q)) {
      return (
        `¡Excelente elección! Ya te armé el pedido de prueba de **${name}** para que veas cómo queda el cierre directo por WhatsApp.\n\n` +
        `_(Para atención libre con IA real, pegá tu API Key de Gemini en ⚙️)_` +
        `\n\n[PEDIDO_CONFIRMADO]\n` +
        `*Pedido - ${name}*\n` +
        `• 1x Combo Dúo Smash (2 Doble Cheese + Papas Cheddar y Panceta + 2 Gaseosas) — $28.900\n` +
        `*Total estimado:* $28.900 (¡Envío gratis!)\n` +
        `*Modalidad:* A confirmar (Retiro o Envío)\n` +
        `*Medio de pago:* A confirmar\n` +
        `[/PEDIDO_CONFIRMADO]`
      );
    }

    if (/promo|oferta|descuento|combo/.test(q)) {
      return (
        `¡Estas son las promos estrella de hoy en **${name}**!\n` +
        `• **Combo Dúo Smash** — $28.900 (2 Doble Cheese + Papas Cheddar y Panceta + 2 Gaseosas, ¡ahorrás $5.000!)\n` +
        `• **Combo Individual Pro** — $14.200 (Bacon BBQ Crunch + Gaseosa)\n` +
        `• **Promo Bajón** — $10.200 (Clásica Smash Simple + Gaseosa)\n` +
        `• **10% OFF** en efectivo retirando por el local.\n\n` +
        `¿Querés que te arme el **Combo Dúo Smash**? *(Modo demo: conectá tu API Key en ⚙️)*`
      );
    }

    if (/men[uú]|carta|precio|burger|hamburguesa|qué tenés|que tenes/.test(q)) {
      return (
        `¡Acá tenés nuestras burgers! Todas salen con papas fritas clásicas:\n` +
        `• **Clásica Smash Simple** — $8.500\n` +
        `• **Doble Cheese Smash** — $11.500 _(la más pedida)_\n` +
        `• **Bacon BBQ Crunch** — $12.900\n` +
        `• **Americana Deluxe** — $12.200\n` +
        `• **Crispy Chicken** — $10.800\n` +
        `• **Veggie Not-Smash** — $11.000\n\n` +
        `¿Te tienta alguna o te paso las promos? *(Modo demo: pegá tu API Key en ⚙️)*`
      );
    }

    if (/recom|mejor|favorit|popular|rica/.test(q)) {
      return (
        `Si es tu primera vez en **${name}**, la fija es la **Doble Cheese Smash ($11.500)**: doble medallón, cuádruple cheddar, cebolla caramelizada y mayo ahumada.\n\n` +
        `Y si son dos, el **Combo Dúo Smash ($28.900)** te cierra redondo con papas cheddar y panceta + 2 gaseosas. ¿Te lo confirmo?`
      );
    }

    return (
      `¡Gracias por escribir a **${name}**! Estás en **modo vista previa** porque todavía no cargaste tu API Key de Google Gemini.\n\n` +
      `Tocá el engranaje ⚙️ arriba a la derecha para pegar tu clave y activar el vendedor IA real, o probá los botones **"Ver el menú"**, **"Promos de hoy"** o **"Quiero pedir"** para ver cómo se arma el botón de WhatsApp.`
    );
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

  function pickSpanishVoice() {
    const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
    if (!voices.length) return null;
    const priority = ['es-ar', 'es-uy', 'es-419', 'es-mx', 'es-es'];
    for (const lang of priority) {
      const match = voices.find((v) => v.lang && v.lang.toLowerCase() === lang);
      if (match) return match;
    }
    return voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('es')) || null;
  }

  function speakText(text) {
    if (!('speechSynthesis' in window) || !text) return;
    stopSpeaking();

    const cleaned = String(text)
      .replace(/[*_`#•]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned) return;
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = 'es-AR';
    utterance.rate = 1.04;
    const voice = pickSpanishVoice();
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  }

  function stopSpeaking() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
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

    // Si todavía no había mensajes del usuario y cambió nombre o bienvenida, actualizamos el saludo
    if (geminiHistory.length === 0 && (welcomeChanged || nameChanged)) {
      startNewConversation();
    }
  }

  function handleRestoreDefaults() {
    const confirmed = window.confirm('¿Querés restaurar los datos de ejemplo de Burger Demo? Se borrará la API Key guardada.');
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
    showToast('Datos de demo restaurados');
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
    // Envío de mensajes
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

    // Micrófono
    if (recognition) {
      el.micBtn.addEventListener('click', toggleListening);
    }

    // Lectura en voz alta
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

    // Reiniciar chat
    el.resetChatBtn.addEventListener('click', () => {
      startNewConversation();
      showToast('Conversación reiniciada');
    });

    // Modal de configuración
    el.settingsBtn.addEventListener('click', openSettingsModal);
    el.openSettingsFromBannerBtn.addEventListener('click', openSettingsModal);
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
      if (e.key === 'Escape' && !el.settingsModal.hidden) {
        closeSettingsModal();
      }
    });

    // Cargar voces async en Chrome/Android
    if ('speechSynthesis' in window && window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices();
      };
    }

    // Re-evaluar estado Abierto/Cerrado cada minuto si está en modo 'auto'
    setInterval(() => {
      if (config.statusMode === 'auto') applyConfigToUI();
    }, 60_000);
  }

  init();
})();
