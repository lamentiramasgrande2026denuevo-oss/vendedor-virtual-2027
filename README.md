# Burger Demo — Agente Vendedor Virtual con IA

Aplicación web estática, rápida y **mobile-first** que funciona como vendedor virtual con Inteligencia Artificial (`gemini-2.5-flash`) y cierre de pedido directo a **WhatsApp** sin backend ni costos de servidor.

## Archivos principales

- `config.js`: **Único archivo que necesitás editar** para cambiar el nombre del comercio, logo, horario, número de WhatsApp, mensaje de bienvenida, atajos rápidos, menú, precios, promociones y reglas de atención.
- `index.html`: Estructura semántica y modal de configuración.
- `styles.css`: Diseño responsive estilo chat moderno con tarjeta de resumen de pedido.
- `app.js`: Conexión a Google Gemini, persistencia en `localStorage`, dictado por voz (`es-AR`), lectura en voz alta opcional y generación de enlace `https://wa.me/...`.
- `assets/logo.png`: Logo circular de ejemplo para Burger Demo.

## Cómo probarlo en 1 minuto

1. Abrí `index.html` en tu navegador (o levantá un servidor estático local con `npx serve .` o `python3 -m http.server 8080`).
2. Tocá el ícono de **engranaje (⚙️)** en la esquina superior derecha.
3. Pegá tu API Key gratis de [Google AI Studio](https://aistudio.google.com/apikey), tu número de WhatsApp (ej: `5491112345678`) y ajustá el menú si querés.
4. Tocá **Guardar cambios**. Todo queda guardado en el `localStorage` de tu navegador.

> **Nota:** Mientras no cargues una API Key, la app funciona en modo vista previa simulado para que puedas mostrar el flujo completo y la tarjeta de **📲 Enviar pedido por WhatsApp**.

## Cómo subirla gratis a Netlify o Vercel

- **Netlify:** Entrá a [app.netlify.com/drop](https://app.netlify.com/drop) y arrastrá la carpeta `burger-demo` completa. Listo.
- **Vercel:** Subí la carpeta a un repositorio de GitHub e importalo en Vercel sin comando de build (`Framework Preset: Other`).

## Nota de seguridad

En demos o pruebas locales, guardar la API Key en `localStorage` es práctico y rápido. Si vas a publicar la app para tráfico masivo de clientes, se recomienda poner un pequeño proxy backend (por ejemplo, una Netlify/Vercel Function) para no exponer tu clave de Gemini en el navegador del cliente.
