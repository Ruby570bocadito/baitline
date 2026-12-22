# Ficha de Chrome Web Store: en español, para leerla

La ficha de la tienda está solo en inglés (`listing-en.md`): el panel ofrece una ficha por cada idioma de `_locales` del
paquete, y el paquete solo tiene `_locales/en`, para que Chrome muestre el nombre y la descripción de la extensión en
inglés en todas partes (el español se elige en su ventana). Esta es la misma ficha en español, para leerla o explicarla;
no se puede añadir como segundo idioma de la tienda mientras el paquete solo tenga inglés. La descripción breve es
`extDescription` de `extension/i18n/es.json`; `test/extension.test.ts` comprueba que coinciden.

## Nombre (del paquete)

```
Baitline
```

## Descripción breve (del paquete, 132 caracteres como mucho)

```
Marca vídeos de YouTube que regalan cheats, cracks o apps premium, el cebo típico para robar cuentas. Funciona en tu equipo.
```

## Descripción detallada

```
Baitline te avisa en YouTube cuando un vídeo ofrece descargar un cheat, executor, menú de mods o generador de Robux «gratis». Esas descargas son el cebo habitual para colar programas que roban cuentas de Discord, Roblox, Epic y Steam, y las contraseñas y tarjetas guardadas en el navegador.

Cómo funciona
• Lee el título y la descripción del vídeo de YouTube que abres y busca las señales de alarma que usa el censo de Baitline: una descarga metida en un ZIP con contraseña, que te pidan desactivar el antivirus, un enlace a una web para compartir archivos o escondido tras un acortador, la promesa de que el cheat es «indetectable».
• Con dos señales o más, o si el vídeo está en la lista de vídeos cebo del censo de Baitline: un aviso encima de la descripción cita las frases del propio vídeo y explica por qué cada una lo delata, y una nota se coloca encima del comentario fijado. El aviso habla de una descarga solo cuando el vídeo ofrece alguna.
• En esos vídeos, cada clic en un enlace que sale de YouTube desde la descripción o el comentario fijado se frena. Junto al enlace aparece adónde lleva de verdad, con un botón grande «Volver al vídeo» y uno pequeño «Abrir de todos modos». Ocultar el aviso no suelta los enlaces. Decides tú.
• Con una sola señal: una nota más pequeña, con el borde amarillo, y no se frena nada.
• Antes de abrir nada: en los resultados de búsqueda, la página de inicio y «A continuación», una pequeña etiqueta «Baitline: cebo del censo» marca cada vídeo que está en la lista del censo de Baitline.
• Sin señales: nada en la página. La ventana del botón de Baitline dice «No hay señales de alarma típicas. Eso no quiere decir que sea seguro.» Baitline nunca dice que un vídeo sea seguro.

Lo que no hace
• Nunca abre, descarga ni analiza ningún archivo: lee lo que el vídeo dice de su descarga.
• No bloquea YouTube, no cambia lo que ves y no funciona en ninguna otra web.

Límites
• Funciona en las páginas de vídeo de YouTube (youtube.com/watch). En los Shorts, YouTube no deja pulsar los enlaces de la descripción.
• Los enlaces que abres desde el menú del botón derecho («Abrir enlace en una pestaña nueva», «Copiar dirección del enlace») o que arrastras a otra pestaña no se frenan: Baitline no toca el menú del navegador.
• La lista del censo va dentro de cada versión y se renueva con la siguiente.

Privacidad
• Solo funciona en youtube.com (Chrome te pide permiso para eso al instalarla) y no envía nada a ningún sitio. Sin cuentas, sin seguimiento, sin analíticas y sin código remoto.
• Todo se decide en tu dispositivo. La lista del censo va dentro de la extensión como resúmenes (hashes) cortos de los identificadores de vídeo. No es una lista de nombres, pero quien repita las mismas búsquedas públicas podría emparejar los hashes con vídeos.
• Política de privacidad: https://baitline.vercel.app/privacy.html

En inglés, o en español de España: elige «English» o «Español» en la ventana de su botón. Gratis y de código abierto (licencia MIT): https://github.com/Ruby570bocadito/baitline
```

## Imágenes

| Campo | Archivo |
|---|---|
| Capturas de pantalla, 1280×800 (en este orden) | `images/es-1-warning.png`, `images/es-2-held-link.png`, `images/es-3-popup.png` |
| Mosaico promocional pequeño, 440×280 | `images/es-promo-440x280.png` |

## Finalidad única

```
Baitline avisa en las páginas de vídeo de YouTube, antes de pulsar un enlace de descarga, cuando el vídeo empuja a una descarga falsa (un cheat gratis, un programa crackeado, «GTA 6 para PC», una app premium regalada), el cebo habitual para colar programas que roban cuentas.
```

## Justificación de permisos

```
Permiso de host (https://www.youtube.com/*, de los scripts de contenido): los scripts de Baitline solo funcionan en www.youtube.com. En una página de vídeo leen el título y la descripción del vídeo abierto (de los datos del reproductor de YouTube y de la página) para buscar señales de alarma, enseñan el aviso en esa página y frenan los clics en enlaces que salen de YouTube desde la descripción o el comentario fijado hasta que el usuario decide. En los resultados de búsqueda, la página de inicio y «A continuación» leen los enlaces de los vídeos para marcar los que están en la lista del censo. No lee nada en ninguna otra web y no envía nada a ningún sitio. La ventana del botón le pregunta su estado al script de contenido de la pestaña, y para eso no hace falta ningún permiso.
```

```
storage (almacenamiento): Baitline guarda un ajuste con chrome.storage.local, el idioma que el usuario elige en la ventana de su botón («English» o «Español»), para que el aviso de la página, la ventana y el texto del botón salgan en ese idioma. No guarda nada más, no sincroniza nada y no envía nada a ningún sitio.
```

## Código remoto

«No, no utilizo código remoto». Todo el código va en el paquete: la extensión no hace peticiones de red, no usa `eval`
y no carga scripts, estilos ni fuentes de fuera del paquete.

## Uso de datos

- Marcar **Contenido de sitios web**: el título y la descripción del vídeo de YouTube abierto, la dirección de un
  enlace pulsado en su descripción o en el comentario fijado, y los enlaces de los vídeos de las listas que marca. Se leen solo en el dispositivo, no se guardan al cerrar la
  pestaña y no salen de él. Lo único que Baitline guarda es un ajuste, el idioma elegido en su ventana, que no es
  ninguno de los tipos de datos de usuario del panel.
- No marcar ningún otro tipo de datos.
- Marcar las tres certificaciones (no vende ni cede datos a terceros; no los usa para nada ajeno a su finalidad única; no
  los usa para evaluar solvencia ni para préstamos).

En resumen: **no recoge nada y no envía nada**; solo toca la página en la que avisa, y solo ahí.

## URL de la política de privacidad

```
https://baitline.vercel.app/privacy.html
```
