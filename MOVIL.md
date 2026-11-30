# NexusLib — Apps Android e iOS: plan y equivalencias

Guía paso a paso para publicar NexusLib como app nativa en Google Play y App Store,
reutilizando el frontend web existente. Estado base: **ya es PWA instalable**
(`manifest.json`, service worker, iconos 192/512/maskable, meta apple-mobile-web-app,
viewport-fit=cover).

---

## 1. Decisión de enfoque

| Opción | Reutiliza el código | Coste | Veredicto |
| :--- | :--- | :--- | :--- |
| **Capacitor** (wrapper WebView) | 100% del frontend actual | Bajo — mismo repo, mismo deploy | **Recomendado** |
| React Native / Flutter | Hay que reescribir UI | Alto — meses | Solo si se quiere UI 100% nativa |
| Kotlin + Swift nativo | Nada | Muy alto | Descartado |

**Por qué Capacitor:** la app ya es una SPA estática que consume Supabase
(Auth + PostgREST + Edge Functions). Capacitor empaqueta esa misma web en un
proyecto Android (Gradle) y uno iOS (Xcode) sin tocar la lógica. Se gana:
icono propio en launcher, splash nativo, notificaciones push, share sheet,
haptics, deep links y presencia en stores.

**Riesgo a gestionar — App Store Guideline 4.2 ("Minimum Functionality"):**
Apple puede rechazar una app que sea "solo un repackaged website". Mitigación
obligatoria antes del primer submit: notificaciones push reales, compartir
(`/share` nativo), offline explícito (ya existe vía SW) y widgets o acciones
rápidas si es posible.

---

## 2. Equivalencias web → Android (Material 3) → iOS (HIG)

Mapa de conceptos para adaptar el diseño sin perder la identidad NexusLib
(dark + cyan `#66c0f4`):

| Concepto web actual | Equivalente Android (Material 3) | Equivalente iOS (HIG/SwiftUI) |
| :--- | :--- | :--- |
| `--bg` / `--panel` / `--border` | `colorSurface` / `colorSurfaceContainer` / `colorOutlineVariant` | `Color(uiColor: .secondarySystemBackground)` / `.separator` |
| `--accent` `#66c0f4` | `colorPrimary` + `colorOnPrimary` | `.tint` / `Color.accentColor` |
| `--text` / `--muted` / `--bright` | `colorOnSurface` / `colorOnSurfaceVariant` | `.primary` / `.secondary` |
| `--danger` / `--wish` / `--gold` | `colorError` / roles semánticos custom | `.red` / custom semánticos |
| Tema dark fijo | `Theme.Material3.Dark` + **Dynamic Color** (wallpaper → tonal palette, Android 12+) | `.preferredColorScheme(.dark)` + materials (`.ultraThinMaterial`) |
| `Inter` (Google Fonts) | **Roboto** / Roboto Flex (system font — no empaquetar) | **SF Pro** (system font — no empaquetar) |
| `border-radius` 8-16px | `ShapeAppearance` / `MaterialCard` (12-16dp) | `RoundedRectangle(cornerRadius:)` (continuous corners) |
| `box-shadow` / `--shadow-*` | **Elevation** (0-6dp) — M3 usa tinte por elevación, no sombra dura | `.shadow(radius:)` sutil + vibrancy |
| `color-mix(in srgb, var(--x) N%, transparent)` | `colorWithAlpha` / tonal containers (`primaryContainer` al 12-20%) | `.opacity()` sobre semantic colors |
| `env(safe-area-inset-*)` | `WindowInsets` / edge-to-edge + `safeDrawing` | `safeAreaInset` / `GeometryReader` safe area |
| Touch target 44px (`pointer:coarse`) | **48dp** mínimo (M3) | **44pt** mínimo (HIG) |
| `#nexus-boot` splash CSS | `SplashScreen` API (Android 12+) / `@capacitor/splash-screen` | `LaunchScreen.storyboard` |
| Menú hamburguesa `.menu-wrap` | **Navigation drawer** (M3 modal) o bottom nav si ≤5 destinos | Toolbar + sheet, o **Tab bar** si ≤5 secciones |
| Modales `.modal-content` | `ModalBottomSheet` o `AlertDialog`/`Dialog` M3 | `.sheet()` detents / `.alert()` |
| Lightbox de imágenes | `ModalBottomSheet` full o `Dialog` con `dragHandle` | `.fullScreenCover()` |
| Toasts `showToast` | `Snackbar` (M3, con action opcional) | Overlay propio o `UIView` toast |
| `prefers-reduced-motion` | `Settings.Global.ANIMATOR_DURATION_SCALE` | `UIAccessibility.isReduceMotionEnabled` |
| Service Worker offline | Assets empaquetados en el APK/IPA — offline nativo gratis | Ídem |
| Back button (`popstate`) | Botón físico/gesto → `App.addListener('backButton')` | No existe (swipe-back del sistema gestiona sheets) |
| Pull-to-refresh (si se añade) | `SwipeRefreshLayout` | `.refreshable` |
| Compartir item | `@capacitor/share` → share sheet nativo | Ídem |
| Iconos SVG sprite | Vector drawables / `@capacitor/assets` genera adaptive icon | PDF vector en Assets.xcassets / `appicon` |
| Fuente Inter en `@font-face` | System font (Roboto) — no cargar webfont | SF Pro — no cargar |

**Regla de oro del diseño:** en la app nativa NO se usa el CSS — se respeta la
*identidad* (dark, cyan, jerarquía, mismos nombres de sección) pero los
componentes adoptan el look & feel de cada plataforma. Los usuarios de Android
esperan Material; los de iOS esperan HIG. Forzar el CSS web exacto dentro del
WebView funciona (Capacitor) pero las reviews premian el feeling nativo.

**Opción intermedia (más rápida, menos nativa):** Capacitor sirve el CSS actual
tal cual dentro del WebView — la app se ve idéntica a la web. Es el MVP para
sacar las dos stores; la capa de "feel nativo" (safe areas ya OK, splashes,
haptics, back button, share) se añade con plugins sin reescribir nada.

---

## 3. Prerrequisitos

### Comunes

- Node.js **22+** (Capacitor 8 lo exige)
- Cuenta Google (Play Console) y Apple Developer

### Android

- **Android Studio Otter | 2025.2.1+** (incluye SDK, emulator, JDK)
- JDK 17 (viene con Android Studio)
- `compileSdk 36`, `minSdk 24`, `targetSdk 36` (defaults Capacitor 8)

### iOS

- **macOS obligatorio** (no hay forma práctica de compilar iOS en Windows;
  la alternativa es CI tipo Codemagic/GitHub Actions macOS runner o Mac
  alquilado en MacStadium — coste/tiempo similar a un Mac mini)
- **Xcode 26+** (Capacitor 8)
- Apple Developer Program: **$99/año**
- iOS deployment target: **iOS 15+**

---

## 4. Paso a paso — Android

### 4.1 Preparar el proyecto web

La web actual cumple los requisitos de Capacitor (tiene `index.html` con
`viewport`, carpeta de estáticos). Empaquetar en `www/` o servir `dist/`:

```bash
cd master_nexuslib/NexusLib/mobile   # o raíz del repo
npm init -y
npm i @capacitor/core @capacitor/cli
npm i -D @capacitor/android
npx cap init "NexusLib" "com.tuempresa.nexuslib" --web-dir=www
```

- `webDir` debe apuntar a la carpeta con el build estático (copiar
  `index.html`, `css/`, `js/`, `icons/`, `manifest.json`, `service-worker.js`,
  `privacy.html`, `404.html` — todo lo que sirve GitHub Pages).

### 4.2 Crear el proyecto Android

```bash
npx cap add android
npx cap sync        # copia webDir → android/app/src/main/assets/public
npx cap open android  # abre Android Studio
```

### 4.3 Identidad visual (equivalencias del §2)

- **Icono launcher:** `@capacitor/assets` genera adaptive icon (foreground +
  background) desde `resources/icon.png` (1024×1024). El fondo puede llevar el
  cyan `#66c0f4` o el `#0b0e14` del theme-color.
- **Splash:** `SplashScreen` API — logo NexusLib centrado sobre `#0b0e14`.
- **Tema:** `styles.xml` → `Theme.Material3.Dark.NoActionBar`,
  `colorPrimary = #66c0f4`, `colorSurface = #0b0e14`.
- **Status bar:** `android:windowLightStatusBar=false`, color `#0b0e14`
  (equivalente al `theme-color` meta actual).
- **Fuentes:** NO empaquetar Inter — el sistema usa Roboto; el WebView sí
  puede seguir cargando Inter de Google Fonts si se quiere fidelidad.

### 4.4 Permisos y plugins mínimos

```bash
npm i @capacitor/app @capacitor/share @capacitor/splash-screen \
      @capacitor/status-bar @capacitor/haptics @capacitor/preferences
npx cap sync
```

- `App.addListener('backButton')` → cerrar modal abierto o `history.back()`
  (equivalente al `popstate` actual).
- `Share.share()` → share sheet nativo (para compartir items de la biblioteca).
- `Preferences` → alternativa nativa a `localStorage` para settings.

### 4.5 Build y firma

```bash
cd android && ./gradlew assembleRelease
```

- Generar keystore de subida (una vez, guardarlo seguro — perderlo = no poder
  actualizar la app):

```bash
keytool -genkey -v -keystore nexuslib-release.keystore \
  -alias nexuslib -keyalg RSA -keysize 2048 -validity 10000
```

- Configurar `android/keystore.properties` + `build.gradle` (signingConfigs).
- **Play App Signing:** Google gestiona la clave real; el keystore local es
  solo "upload key" (recuperable si se pierde — menos crítico que iOS).

### 4.6 Play Console

1. Cuenta Play Console: **$25 único**.
2. Crear app → ficha (descripción, screenshots 1080×1920+, icono 512,
   feature graphic 1024×500).
3. **Data safety form** — declarar: email (auth), biblioteca del usuario
   (datos generados), fotos opcionales. NexusLib NO vende datos → marcar
   "no se comparten con terceros".
4. Track interno → closed testing (12 testers/14 días para cuentas nuevas
   desde 2023) → producción.
5. Review de Google: normalmente 1-3 días; primera revisión puede pedir
   vídeo de la app.

---

## 5. Paso a paso — iOS

### 5.1 Requisito duro: macOS

No hay Xcode para Windows. Opciones:

- Mac propia o Mac mini (~$600)
- CI macOS: Codemagic, Bitrise, GitHub Actions `macos-*` runners
- MacStadium / MacInCloud (alquiler por horas)

### 5.2 Crear el proyecto iOS

```bash
npm i -D @capacitor/ios
npx cap add ios
npx cap sync
npx cap open ios   # abre Xcode
```

Capacitor 8 crea proyecto **SPM** por defecto (no CocoaPods).

### 5.3 Configuración en Xcode

- **Bundle ID:** `com.tuempresa.nexuslib` (único, no reutilizable).
- **Deployment target:** iOS 15+.
- **Signing:** Xcode → Signing & Capabilities → "Automatically manage
  signing" + tu Apple ID con Developer Program activo.
- **AppIcon:** `Assets.xcassets/AppIcon` — `@capacitor/assets` lo genera;
  dark/tinted variants si se quiere (iOS 18 soporta iconos oscuros).
- **LaunchScreen.storyboard:** logo sobre `#0b0e14` — equivalente al splash.
- **Info.plist:**
  - `CFBundleDisplayName` = "NexusLib"
  - `ITSAppUsesNonExemptEncryption` = `false` (HTTPS estándar, simplifica
    export compliance)
  - `NSPhotoLibraryUsageDescription` solo si se añade picker de imágenes
  - `UIRequiresFullScreen` = false (soporta multitasking iPad)

### 5.4 Build y TestFlight

```bash
npx cap open ios   # Product → Archive → Distribute App → App Store Connect
```

- Primer Archive sube a **TestFlight** → testers internos/externos.
- Review de Apple: 24-48h típicas; Guideline 4.2 es el riesgo principal
  (ver §1 mitigaciones).
- **App Privacy (nutrition labels):** declarar email + datos de usuario
  generados; tracking = NO (no hay ads/analytics propio salvo Umami
  self-hosted — declarar o quitar el script en build nativo).

---

## 6. Diferencias de UX a resolver sí o sí

| Tema | Web/PWA actual | Ajuste en app nativa |
| :--- | :--- | :--- |
| Navegación atrás | `popstate` cierra modal | `backButton` listener → cerrar modal primero, luego `history.back()` |
| Status bar | CSS `theme-color` | `@capacitor/status-bar` setOverlaysWebView + color `#0b0e14` |
| Teclado | viewport rescale | `Keyboard` plugin `resize: 'body'` (el fixed header no debe flotar) |
| Safe areas | `env(safe-area-inset-*)` ya usado | Verificar en notch/Dynamic Island — el CSS ya lo cubre |
| Scroll | overflow normal | `overscroll-behavior` ya contiene en modales — OK |
| Splash→app | `#nexus-boot` CSS | Splash nativo primero, luego boot splash dentro del WebView |
| Offline | SW cache-first→network-first | En app los assets son locales — offline total ya garantizado |
| Umami analytics | Script en `<head>` | Decidir: mantener (declara en privacy labels) o `#ifdef` excluirlo del build nativo |
| Enlaces externos | `target=_blank` | `@capacitor/browser` abre SFSafariViewController/Chrome Custom Tab (mejor que salir de la app) |

---

## 7. Checklist de equivalencias visuales (resumen rápido)

- [ ] Dark theme: `#0b0e14` background, cyan `#66c0f4` accent — ambos OS
- [ ] M3: roles `primary/onPrimary/surface/error` + Dynamic Color opcional
- [ ] iOS: `.tint` cyan, semantic background colors, dark scheme
- [ ] Tipografía: system fonts (Roboto / SF Pro) — Inter solo dentro del WebView si se mantiene
- [ ] Radios: 12-16dp/pt en cards y modales (equivalente a los `border-radius` actuales)
- [ ] Sombras: elevation M3 / shadow sutil iOS (no las `--shadow-*` CSS duras)
- [ ] Touch targets: 48dp Android / 44pt iOS (web ya usa 44px en coarse)
- [ ] Safe areas: notch/home indicator — CSS ya usa `env(safe-area-inset-*)`
- [ ] Iconos: adaptive icon Android + AppIcon iOS (todos los tamaños desde 1024px master)
- [ ] Splash: logo NexusLib sobre `#0b0e14` en ambos
- [ ] Back: Android hardware/gesture cierra modal → luego navega
- [ ] i18n: la app hereda ES/EN del WebView — sin trabajo extra
- [ ] Estados de conexión: banner offline ya existe (`#offline-banner`)

---

## 8. Fuentes consultadas

- Capacitor Docs — Environment Setup, Installing, Updating to 8.0, FAQs
  (capacitorjs.com/docs)
- Material Design 3 — Color system, color roles, dynamic color
  (m3.material.io/styles/color)
- Android Developers — Dynamic colors theming (developer.android.com)
- Apple HIG — Visual design, layout, navigation (developer.apple.com/design)
- Capacitor iOS/Android platform guides (capacitorjs.com/docs/ios, /docs/android)

---

## 9. Orden recomendado de ejecución

1. **Fase 0 (ya hecho):** PWA instalable — manifest, SW, iconos, meta apple.
2. **Fase 1:** Capacitor + proyecto Android → APK interna → probar en
   dispositivo real → ajustes de safe areas/back/splash.
3. **Fase 2:** Play Console → closed testing → producción.
4. **Fase 3:** iOS — requiere acceso a macOS/Xcode; repetir equivalencias,
   TestFlight → App Review (prever Guideline 4.2).
5. **Fase 4 (opcional, post-launch):** push notifications (FCM/APNs vía
   Capacitor Push Notifications), widgets, share targets, haptics finos.
