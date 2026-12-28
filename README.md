# Atril

Transcriptor y editor de partituras que funciona en el navegador. Lee imágenes, PDF, MIDI, MusicXML y musx, convierte MP3 o WAV en notas, y permite corregir, arreglar, escuchar y exportar. Prepara un paquete para la banda con el PDF y los audios para estudiar de cada músico. Muestra el dibujo de la digitación de flautín, flauta, clarinete, saxofones, trompeta, melófono, corno, trombón, barítono y tuba.

## Usarlo

- **En la web:** Settings → Pages → Branch `main`, carpeta `/ (root)` → Save.
- **En tu computadora:** Code → Download ZIP, extrae todo y abre `Abrir Atril (Windows).bat` o `Abrir Atril (Mac y Linux).command`. Los detalles están en `LEEME.txt`. No abras `index.html` directamente: el navegador bloquea parte de la app.

Las obras se guardan en el navegador de cada persona, no en este repositorio.

## Estructura

| Carpeta | Contenido |
|---|---|
| `js/` | La app, en módulos sin compilar. `app.js` es la entrada. |
| `css/`, `letras/` | Estilos y tipografía. |
| `models/` | Modelos de lectura de fotos (`foto-*.bin`, `num.onnx`) y de audio (`nota.onnx`). |
| `snd/`, `snd2/` | Grabaciones de instrumentos. |
| `lib/` | Librerías de terceros. |
| `android/` | App para Android. `android/compilar.sh` crea el APK; explica qué necesita al principio del archivo. |
| `tests/` | Pruebas. |

Las pruebas necesitan Node y Playwright. Con `npm start` en marcha:

```bash
node tests/b3.mjs pc
```

`b1`, `b2` y `g1` no usan navegador. `a1`, `b3` y `g2` aceptan `pc` o `mob`.

## Créditos y licencias

- Lectura de imágenes: homr model weights by the homr contributors, https://github.com/liebharc/homr, CC BY-SA 4.0. Pesos convertidos a media precisión y divididos en archivos (`models/foto-*.bin`, `models/num.onnx`).
- Transcripción de audio: Basic Pitch, de Spotify AB, https://github.com/spotify/basic-pitch, Apache-2.0.
- Reconocimiento de instrumentos: YAMNet, de Google, https://github.com/tensorflow/models, Apache-2.0. Reducido a las clases de música y convertido a 8 bits (`models/ins.onnx`).
- Verovio (LGPL-3.0), PDF.js (Apache-2.0), ONNX Runtime Web (MIT), JSZip (MIT), lamejs (LGPL-3.0).
- Piano: Salamander Grand Piano V3, de Alexander Holm, CC BY 3.0, recortado y convertido a MP3.
- Acordeón, coro, piano eléctrico, zampoña y sintetizador: FluidR3 GM, de Frank Wen, en la conversión de MIDI.js Soundfonts, CC BY 3.0.
- Otras grabaciones, CC0: VSCO 2 Community Edition y VCSL (Versilian Studios), Karoryfer Samples, D. Smolken, Virtuosity Drums, FreePats.
- Letra: IBM Plex, de IBM Corp., SIL Open Font License 1.1.
- Formato .musx: interpretado gracias a la documentación de musxdom (MIT). Finale es marca de MakeMusic; este proyecto no tiene relación con esa empresa.
