#!/bin/bash
# Crea Atril.apk. En Ubuntu o Debian: apt install aapt apksigner zipalign dalvik-exchange default-jdk-headless
# Uso: CLAVE=ruta/atril.jks CLAVE_PASS=... android/compilar.sh [salida.apk]
# La clave no está en el repositorio: sin la misma clave, una versión nueva no se instala encima de la anterior.
set -euo pipefail
cd "$(dirname "$0")/.."
SALIDA=$(realpath -m "${1:-Atril.apk}"); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
: "${CLAVE:?Falta CLAVE, la ruta del archivo .jks}" "${CLAVE_PASS:?Falta CLAVE_PASS, su contraseña}"
V=14-robolectric-10818077; JAR=${ANDROID_JAR:-$HOME/.cache/atril/android-$V.jar}
if [ ! -f "$JAR" ]; then mkdir -p "$(dirname "$JAR")"; curl -fL -o "$JAR.tmp" "https://repo1.maven.org/maven2/org/robolectric/android-all/$V/android-all-$V.jar"; mv "$JAR.tmp" "$JAR"; fi

mkdir -p "$T"/{gen,clases,assets}
cp -r index.html css js letras lib models snd snd2 "$T/assets/"
OPC=(-M android/AndroidManifest.xml -S android/res -I "$JAR" --min-sdk-version 26 --target-sdk-version 34 --version-code "${CODIGO:-$(date -u +%y%m%d%H)}" --version-name "${VERSION:-1.0}")
aapt package -f -m -J "$T/gen" "${OPC[@]}"
javac -Xlint:-options -encoding UTF-8 --release 8 -cp "$JAR" -d "$T/clases" $(find android/src "$T/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output="$T/classes.dex" "$T/clases"
aapt package -f "${OPC[@]}" -A "$T/assets" -0 onnx -0 bin -0 mp3 -0 woff2 -F "$T/a.apk"
(cd "$T" && aapt add a.apk classes.dex >/dev/null)
zipalign -f -p 4 "$T/a.apk" "$T/b.apk"
apksigner sign --ks "$CLAVE" --ks-pass env:CLAVE_PASS --min-sdk-version 26 --out "$SALIDA" "$T/b.apk"
rm -f "$SALIDA.idsig"; apksigner verify --min-sdk-version 26 "$SALIDA"; ls -lh "$SALIDA"
