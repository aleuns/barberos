# Branding y arranque mobile

## Marca visible

La app profesional base usa `TurnoGestor` como nombre visible en la configuración Expo, el login y la pantalla interna de arranque. Los identificadores técnicos legacy (`barberos-mobile`, `fashion.barberos.mobile` y paquetes `@barberos/*`) se conservan por compatibilidad.

## Splash nativo

`apps/mobile/app.json` configura `expo-splash-screen` con:

- fondo petróleo `#062A35`, para evitar la pantalla blanca inicial;
- imagen centrada mediante `resizeMode: contain`;
- ancho de imagen de 180 px;
- asset temporal `apps/mobile/assets/splash-icon.png`.

La misma tonalidad está configurada como `backgroundColor` de Expo y como fondo raíz de `AppRoot`. Así, Android conserva continuidad visual entre el splash nativo, la carga del bundle y la primera vista React.

El asset actual es una plantilla gráfica neutral de Expo, sin texto ni marca BarberOS. No es el arte final.

El reemplazo definitivo esperado es `apps/mobile/assets/splash-turnogestor.png`, con fondo transparente, isotipo y marca `TurnoGestor`. Cuando Alejandro agregue el archivo, se debe cambiar únicamente la propiedad `image` del plugin en `apps/mobile/app.json` y conservar el fondo `#062A35`.

## Boot interna

Después del splash nativo, `BootScreen` mantiene el fondo petróleo mientras `AuthProvider` carga el token y valida la sesión existente. No agrega demoras ni solicitudes: desaparece tan pronto el estado deja de ser `booting`, y `RootNavigator` decide entre Login y Home con el flujo existente.