# Julio (alias JR) • JOTA ERRE — Vendedor Virtual IA 24/7

Página oficial *mobile-first* del **Vendedor Virtual con Inteligencia Artificial** de **Julio (alias JR • JOTA ERRE)**, lista para compartir en Instagram, TikTok, Facebook y WhatsApp y desplegar gratis en Vercel o Netlify.

## Qué incluye

- **Encabezado de marca:** Logo `JR`, nombre **Julio (alias JR) • JOTA ERRE**, subtítulo **En línea • Vendedor Virtual IA 24/7**, botón **📞 Llamar al Asistente** (llamada de voz en vivo) y botón verde directo **📲 Hablar con Julio (JR)** al WhatsApp `+54 9 3754 466969`.
- **Modo Llamada de Voz en Vivo:** Pantalla estilo llamada telefónica con saludo automático, indicador visual animado al escuchar/hablar, conversación manos libres continua (`es-AR` → `/.netlify/functions/chat` → voz natural sin emojis) y botón rojo **Colgar**, con botón central de respaldo si el navegador requiere un toque manual.
- **Asistente comercial por texto y voz:** Asesora a comerciantes y emprendedores en español argentino, permite dictar por micrófono (`es-AR`), leer respuestas con la voz en español más natural disponible (ignorando emojis) y cerrar consultas con el botón verde grande **📲 Consultar ahora con Julio (JR) por WhatsApp**.
- **Tres botones rápidos:** `¿Cómo funciona?`, `Tengo un negocio` y `Hablar con Julio (JR)`.
- **Meta etiquetas Open Graph:** Vista previa optimizada para compartir el enlace en Instagram, TikTok, Facebook y WhatsApp.
- **Panel oculto (⚙️):** Permite editar nombre, WhatsApp, saludo, base de conocimiento y probar tu API Key de Google Gemini en `localStorage`.

## Archivos principales

- `config.js`: Datos editables de la marca, WhatsApp, saludo inicial, botones rápidos y reglas comerciales.
- `index.html`: Estructura principal y etiquetas Open Graph.
- `styles.css`: Diseño *mobile-first* adaptable a celulares y escritorio.
- `app.js`: Lógica de chat, voz, conexión a Gemini / proxy serverless y cierre a WhatsApp.
- `assets/logo.png` y `assets/og-logo.png`: Identidad visual `JR`.
- `netlify/functions/chat.js`: Función serverless que llama a Google Gemini leyendo `GEMINI_API_KEY` del entorno sin exponer tu clave.
- `netlify.toml`: Configuración de despliegue y directorio de funciones para Netlify.

## Seguridad de la API Key y despliegue en Netlify

Por seguridad, este repositorio público **no incluye ninguna API Key real de Gemini** hardcodeada en el código del navegador. El chat apunta por defecto a `/.netlify/functions/chat` para que funcione al instante para todos los visitantes sin tocar el engranaje ⚙️.

1. Conectá este repositorio en [Netlify](https://app.netlify.com/) (detecta automáticamente `netlify.toml` y `netlify/functions/chat.js`).
2. Entrá a **Site configuration → Environment variables → Add a variable**.
3. Creá la variable `GEMINI_API_KEY` con tu clave de [Google AI Studio](https://aistudio.google.com/apikey) (opcional: `GEMINI_MODEL`, por defecto `gemini-2.5-flash`).
4. Ejecutá **Deploys → Trigger deploy** para activar la función con la variable cargada.

- **Para pruebas locales en el navegador:** Tocá ⚙️ en la esquina superior derecha y pegá tu clave temporal (se guarda únicamente en tu `localStorage`).
