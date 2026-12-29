# Quipu Companion

Android 9 o posterior. Instala la APK firmada desde Movimientos → Conectar, genera una clave Android, vincula y activa los canales. Las notificaciones de Wallet y Mensajes de Google deben contener el texto y llegar individualmente. Algunas versiones de Android limitan el acceso de aplicaciones instaladas desde archivos. No se requiere acceso al historial de SMS.

La pantalla de vinculación trae la dirección de Quipu ya puesta y solo hay que cambiarla si mueves el sitio de dominio; se guarda al vincular y el valor por defecto es `DEFAULT_HOST` en `src/Alerts.kt`. La aplicación descarta los paquetes ajenos, resúmenes y mensajes incompatibles. Envía por HTTPS los campos extraídos a esa dirección. El permiso del sistema da acceso amplio a notificaciones. Android Keystore protege la clave local. La pantalla indica el último resultado cuando vuelves a abrirla. No hay cola sin conexión. Revoca la clave desde Quipu y el permiso en Android para desconectar.

## Compilar en Linux

Instala el JDK con `sudo apt install openjdk-17-jdk-headless`. Después `./android/build.sh setup` descarga el compilador de Kotlin 2.1.20 y el SDK de Android (platform 35 y build tools 35.0.0) en `~/.local/share/QuipuBuild`, unos 1.5 GB. Cambia esa ruta con la variable `QUIPU_BUILD`.

Luego `./android/build.sh` compila, firma y deja la APK en `public/quipu.apk`. `./android/build.sh test` corre `FilterTest.kt` en la JVM, que no necesita Android. El primer build genera `quipu.jks` y `quipu.pass` en esa misma carpeta; consérvalos fuera del repositorio con respaldo, porque sin ellos no se pueden publicar actualizaciones. Una firma distinta a la de la APK ya instalada obliga a desinstalar antes de instalar.

## Compilar en Windows

Usa PowerShell 7 y la carpeta local del usuario %LOCALAPPDATA%/QuipuBuild. Extrae allí Microsoft JDK 17 (jdk-17*), Android SDK Platform 35 (android-35), Build Tools 35 (android-15). Coloca en esa carpeta los JAR de Maven Central kotlin-compiler y kotlin-stdlib 2.1.20, kotlin-reflect 1.6.10, trove4j 1.0.20200330, kotlinx-coroutines-core-jvm 1.8.0 y annotations 13.0. Ejecuta ./android/build.ps1. El compilador D8 de esa versión puede advertir sobre metadatos de Kotlin 2.1.

El primer build genera una firma local. Conserva quipu.jks y quipu.dpapi fuera del repositorio con respaldo seguro en la misma cuenta de Windows. Para actualizar conserva la firma e incrementa versionCode en AndroidManifest.xml. Compila FilterTest.kt con src/Filter.kt en la JVM para comprobar los filtros.
