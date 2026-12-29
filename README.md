# Julio (alias JR) • JOTA ERRE — Vendedor Virtual IA 24/7

Página oficial *mobile-first* del **Vendedor Virtual con Inteligencia Artificial** de **Julio (alias JR • JOTA ERRE)**, lista para compartir en Instagram, TikTok, Facebook y WhatsApp y desplegar gratis en Vercel o Netlify.

## Qué incluye

- **Encabezado de marca:** Logo `JR`, nombre **Julio (alias JR) • JOTA ERRE**, subtítulo **En línea • Vendedor Virtual IA 24/7** y botón verde directo **📲 Hablar con Julio (JR)** al WhatsApp `+54 9 3754 466969`.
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

## Seguridad de la API Key

Por seguridad, este repositorio público **no incluye ninguna API Key real de Gemini** hardcodeada en el código del navegador.

- **Para pruebas/demos:** Tocá ⚙️ en la esquina superior derecha y pegá tu clave de [Google AI Studio](https://aistudio.google.com/apikey) (se guarda únicamente en tu `localStorage`).
- **Para producción pública (sin que el visitante tenga que configurar nada):** Agregá una función serverless (`api/chat.js` en Vercel o `netlify/functions/chat.js` en Netlify) con la variable de entorno `GEMINI_API_KEY`, y apuntá `apiProxyUrl` en `config.js` a esa ruta.
