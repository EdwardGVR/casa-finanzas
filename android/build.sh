#!/usr/bin/env bash
# Compila, firma y publica la APK de Quipu Companion en Linux.
#
#   ./android/build.sh setup   descarga JDK, Kotlin y el SDK de Android (una vez, ~1.5 GB)
#   ./android/build.sh test    corre FilterTest.kt en la JVM
#   ./android/build.sh         compila, firma y copia la APK a public/quipu.apk
#
# No necesita root: todo el toolchain vive en $QUIPU_BUILD (por defecto
# ~/.local/share/QuipuBuild) y no toca el sistema.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
d="${QUIPU_BUILD:-$HOME/.local/share/QuipuBuild}"

KOTLIN_VERSION=2.1.20
CMDLINE_BUILD=13114758
PLATFORM=35
BUILD_TOOLS=35.0.0

jdk="$d/jdk"
sdk="$d/android-sdk"
tools="$sdk/build-tools/$BUILD_TOOLS"
platform="$sdk/platforms/android-$PLATFORM/android.jar"
kotlinc="$d/kotlinc/bin/kotlinc"
stdlib="$d/kotlinc/lib/kotlin-stdlib.jar"
sdkmanager="$sdk/cmdline-tools/latest/bin/sdkmanager"
ks="$d/quipu.jks"
pw="$d/quipu.pass"

die() { echo "error: $*" >&2; exit 1; }

# El JDK propio manda sobre el del sistema, para que el build sea reproducible.
activate_jdk() {
  if [ -x "$jdk/bin/java" ]; then
    export JAVA_HOME="$jdk"
    export PATH="$jdk/bin:$PATH"
  fi
}

has_jdk17() {
  local v
  command -v java >/dev/null || return 1
  for t in javac jar keytool; do command -v "$t" >/dev/null || return 1; done
  v=$(java -version 2>&1 | head -1 | grep -oE '"[0-9]+' | tr -d '"') || return 1
  [ "${v:-0}" -ge 17 ]
}

need_basics() {
  for t in curl unzip tar openssl; do
    command -v "$t" >/dev/null || die "falta $t: sudo apt install $t"
  done
}

arch_tag() {
  case "$(uname -m)" in
    x86_64) echo x64 ;;
    aarch64|arm64) echo aarch64 ;;
    *) die "arquitectura no contemplada: $(uname -m)" ;;
  esac
}

setup() {
  need_basics
  mkdir -p "$d"
  local tmp
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' RETURN

  activate_jdk
  if ! has_jdk17; then
    echo "→ descargando Temurin JDK 17"
    curl -fL --progress-bar -o "$tmp/jdk.tar.gz" \
      "https://api.adoptium.net/v3/binary/latest/17/ga/linux/$(arch_tag)/jdk/hotspot/normal/eclipse"
    rm -rf "$jdk"; mkdir -p "$jdk"
    tar -xzf "$tmp/jdk.tar.gz" -C "$jdk" --strip-components=1
    activate_jdk
    has_jdk17 || die "el JDK descargado no funciona; borra $jdk y reintenta"
  fi

  if [ ! -x "$kotlinc" ]; then
    echo "→ descargando el compilador de Kotlin $KOTLIN_VERSION"
    curl -fL --progress-bar -o "$tmp/kotlin.zip" \
      "https://github.com/JetBrains/kotlin/releases/download/v$KOTLIN_VERSION/kotlin-compiler-$KOTLIN_VERSION.zip"
    rm -rf "$d/kotlinc"
    unzip -q "$tmp/kotlin.zip" -d "$d"
    chmod +x "$d/kotlinc/bin/"*
  fi

  if [ ! -x "$sdkmanager" ]; then
    echo "→ descargando las cmdline-tools de Android"
    curl -fL --progress-bar -o "$tmp/cmdline.zip" \
      "https://dl.google.com/android/repository/commandlinetools-linux-${CMDLINE_BUILD}_latest.zip"
    unzip -q "$tmp/cmdline.zip" -d "$tmp"
    mkdir -p "$sdk/cmdline-tools"
    rm -rf "$sdk/cmdline-tools/latest"
    mv "$tmp/cmdline-tools" "$sdk/cmdline-tools/latest"
  fi

  echo "→ licencias, platform $PLATFORM y build-tools $BUILD_TOOLS"
  # sdkmanager cierra la tubería antes que `yes`, y ese SIGPIPE con pipefail
  # abortaría el script sin decir nada.
  set +o pipefail
  yes | "$sdkmanager" --sdk_root="$sdk" --licenses >/dev/null
  set -o pipefail
  local log="$d/sdkmanager.log"
  if ! "$sdkmanager" --sdk_root="$sdk" \
      "platforms;android-$PLATFORM" "build-tools;$BUILD_TOOLS" >"$log" 2>&1; then
    tail -20 "$log" >&2
    die "falló la instalación del SDK; log completo en $log"
  fi
  [ -f "$platform" ] || die "sdkmanager terminó pero no dejó $platform; revisa $log"
  [ -x "$tools/aapt2" ] || die "sdkmanager terminó pero no dejó las build-tools; revisa $log"

  echo "listo. Ahora: ./android/build.sh"
}

check_tools() {
  need_basics
  activate_jdk
  has_jdk17 || die "falta el JDK. Corre primero: ./android/build.sh setup"
  [ -x "$kotlinc" ] || die "falta el compilador de Kotlin. Corre primero: ./android/build.sh setup"
  [ -f "$platform" ] || die "falta android-$PLATFORM. Corre primero: ./android/build.sh setup"
  [ -x "$tools/aapt2" ] || die "faltan las build-tools $BUILD_TOOLS. Corre primero: ./android/build.sh setup"
}

# Filter.kt no usa nada de Android, así que corre tal cual en la JVM.
run_test() {
  check_tools
  local out
  out=$(mktemp -d); trap 'rm -rf "$out"' RETURN
  "$kotlinc" -nowarn -d "$out/classes" "$root/src/Filter.kt" "$root/FilterTest.kt"
  java -cp "$out/classes:$stdlib" app.quipu.companion.FilterTestKt
}

build() {
  check_tools
  local out
  out=$(mktemp -d); trap 'rm -rf "$out"' RETURN

  mkdir -p "$out/res/drawable"
  cp "$root/../public/icons/app-192.png" "$out/res/drawable/quipu.png"
  cd "$out"

  echo "→ compilando Kotlin"
  "$kotlinc" -nowarn -no-reflect -classpath "$platform" -d app.jar "$root/src"

  echo "→ empaquetando recursos"
  "$tools/aapt2" compile --dir res -o res.zip
  "$tools/aapt2" link -I "$platform" --manifest "$root/AndroidManifest.xml" -o base.apk res.zip

  echo "→ convirtiendo a dex"
  # d8 avisa de metadatos de Kotlin 2.1 que no conoce; es inofensivo y muy ruidoso.
  if ! "$tools/d8" --min-api 28 --lib "$platform" --output . app.jar "$stdlib" >d8.log 2>&1; then
    grep -v -e "kotlin.Metadata" -e "parsing kotlin metadata" d8.log >&2 || true
    die "falló d8; log completo en $out/d8.log"
  fi
  jar uf base.apk classes.dex
  "$tools/zipalign" -f 4 base.apk aligned.apk

  # Las dos herramientas leen la contraseña de la misma variable: con `file:`,
  # apksigner espera una línea por contraseña y se queda sin fichero al pedir la segunda.
  if [ ! -f "$ks" ]; then
    [ -f "$pw" ] && die "hay contraseña en $pw pero no el almacén $ks: restaura el almacén o borra ambos"
    echo "→ generando una firma nueva en $ks"
    echo "  ATENCIÓN: al ser una firma distinta, desinstala la app del teléfono antes de instalar esta."
    ( umask 077; openssl rand -hex 32 > "$pw" )
    QUIPU_SIGN=$(cat "$pw"); export QUIPU_SIGN
    keytool -genkeypair -keystore "$ks" -storepass:env QUIPU_SIGN -keypass:env QUIPU_SIGN \
      -alias quipu -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Quipu Companion"
    chmod 600 "$ks"
  else
    [ -f "$pw" ] || die "falta la contraseña $pw del almacén $ks"
    QUIPU_SIGN=$(cat "$pw"); export QUIPU_SIGN
  fi

  echo "→ firmando"
  "$tools/apksigner" sign --ks "$ks" --ks-pass env:QUIPU_SIGN --key-pass env:QUIPU_SIGN \
    --out quipu.apk aligned.apk
  unset QUIPU_SIGN
  "$tools/apksigner" verify --verbose quipu.apk | head -5

  cp quipu.apk "$root/../public/quipu.apk"
  echo
  echo "APK en public/quipu.apk ($(du -h quipu.apk | cut -f1))"
  echo "Guarda $ks y $pw fuera del repo: sin ellos no podrás publicar actualizaciones."
}

case "${1:-build}" in
  setup) setup ;;
  test)  run_test ;;
  build) build ;;
  *) die "uso: ./android/build.sh [setup|test|build]" ;;
esac
