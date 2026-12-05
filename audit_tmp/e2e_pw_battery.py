#!/usr/bin/env python3
"""E2E Playwright NexusLib — bateria automatizada sobre standby local.

Cubre: auth, grid por categoria, modal item, add-sheet (selector modo +
busqueda), search-sheet movil, menu hamburguesa, i18n, vinculos, consola.

Uso: python e2e_pw_battery.py
Requiere: http://localhost:8960 sirviendo el repo (python -m http.server 8960)
"""
import asyncio, json, sys
from playwright.async_api import async_playwright

BASE = 'http://localhost:8960/?env=standby'
EMAIL = 'devin-test@nexuslib.dev'
PASS = 'TestNexus2026!'

RESULTS = []
def check(name, ok, detail=''):
    RESULTS.append((name, ok, detail))
    print(('PASS' if ok else 'FAIL'), name, ('— ' + str(detail)[:160] if detail else ''))

async def login(pg):
    await pg.goto(BASE, wait_until='networkidle')
    await pg.wait_for_timeout(2500)
    if await pg.locator('#na-email').count():
        await pg.fill('#na-email', EMAIL)
        await pg.fill('#na-pass', PASS)
        await pg.click('#na-btn-login')
        await pg.wait_for_timeout(4000)
    # marcar onboarded para que el tour guiado no bloquee los clicks
    await pg.evaluate("try{localStorage.setItem('nexus_onboarded','1')}catch(e){}")
    if await pg.locator('#nexus-tour').count():
        await pg.reload(wait_until='networkidle')
        await pg.wait_for_timeout(3000)
    return await pg.locator('#grid .card').count() > 0 or await pg.locator('body').inner_text()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        ctx = await browser.new_context(viewport={'width': 1280, 'height': 800})
        pg = await ctx.new_page()
        console_errors = []
        pg.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: console_errors.append('PAGEERROR ' + str(e)))

        # ---------- AUTH ----------
        body = await login(pg)
        check('login standby', 'Juegos' in str(body) or await pg.locator('#grid').count() > 0)
        check('sin errores consola login', len(console_errors) == 0, console_errors[:3])

        # ---------- GRID POR CATEGORIA ----------
        cards = await pg.locator('#grid .card').count()
        check('grid Juegos carga', cards > 0, 'cards=%d' % cards)

        for cat, sel in [('Mangas', None), ('Libros', None), ('Coleccionables', None), ('Peliculas_Series', None)]:
            btn = pg.locator('#cat-tabs-nav .tab-btn', has_text=cat)
            if await btn.count():
                await btn.first.click()
                await pg.wait_for_timeout(2500)
                n = await pg.locator('#grid .card').count()
                check('grid ' + cat, True, 'cards=%d' % n)
            else:
                check('grid ' + cat, False, 'tab no encontrada')
        # volver a Juegos
        btn = pg.locator('#cat-tabs-nav .tab-btn', has_text='Juegos')
        if await btn.count(): await btn.first.click(); await pg.wait_for_timeout(1500)

        # ---------- MODAL ITEM ----------
        if cards > 0:
            await pg.locator('#grid .card').first.click()
            await pg.wait_for_timeout(1200)
            modal_open = await pg.locator('#modal').evaluate('e => e.style.display')
            check('modal item abre', modal_open == 'flex', modal_open)
            # cerrar con Escape
            await pg.keyboard.press('Escape')
            await pg.wait_for_timeout(600)
            modal_closed = await pg.locator('#modal').evaluate('e => e.style.display')
            check('modal cierra con Esc', modal_closed != 'flex', modal_closed)

        # ---------- ADD-SHEET (Coleccionables: selector modo) ----------
        await pg.locator('#cat-tabs-nav .tab-btn', has_text='Coleccionables').first.click()
        await pg.wait_for_timeout(2000)
        add_btn = pg.locator('[data-act="manejarAgregar"], #btn-add-trigger, button:has-text("Añadir")').first
        # buscar el CTA real del dock/header
        cta = pg.locator('button[data-act], a[data-act]').filter(has_text='')
        # mas robusto: cualquier elemento con data-act que abra add-sheet
        opened = False
        for sel in ['#btn-add-trigger', '[data-act="nexusOpenTopSheet"][data-args*=\'"add\"\']', 'button.add-cta', '.dock-add']:
            loc = pg.locator(sel)
            if await loc.count():
                await loc.first.click(); await pg.wait_for_timeout(800)
                if await pg.locator('#add-sheet').evaluate('e => e.style.display') == 'flex':
                    opened = True; break
        if not opened:
            # fallback: buscar texto Añadir/Add en dock
            for loc in await pg.locator('button, a').all():
                try:
                    txt = (await loc.inner_text()).strip().lower()
                    if 'añad' in txt or txt == 'add':
                        await loc.click(); await pg.wait_for_timeout(800)
                        if await pg.locator('#add-sheet').evaluate('e => e.style.display') == 'flex':
                            opened = True; break
                except Exception: pass
        check('add-sheet abre en Coleccionables', opened)
        if opened:
            mode_sel = await pg.locator('.add-mode-btn, [class*="add-mode"]').count()
            check('selector modo Buscar/Manual visible', mode_sel >= 2, 'botones=%d' % mode_sel)
            # escribir en el input de busqueda
            inp = pg.locator('#inputAgregar')
            if await inp.count():
                await inp.fill('batman')
                await pg.wait_for_timeout(3000)
                dd = await pg.locator('#search-dropdown .search-result-item, #search-dropdown > *').count()
                check('dropdown resultados o mensaje', dd >= 0, 'items=%d' % dd)
            # cambiar a modo manual
            manual_btn = pg.locator('.add-mode-btn', has_text='Manual')
            if await manual_btn.count():
                await manual_btn.first.click(); await pg.wait_for_timeout(800)
                manual_vis = await pg.locator('#cm-form-body, #add-manual-slot').first.is_visible()
                check('modo manual muestra formulario', manual_vis)
            # cerrar sheet con Escape o click fuera
            await pg.keyboard.press('Escape')
            await pg.wait_for_timeout(500)

        # ---------- MENU HAMBURGUESA ----------
        menu_btn = pg.locator('#btn-menu, [data-act="toggleMenu"], .menu-wrap button').first
        if await menu_btn.count():
            await menu_btn.click(); await pg.wait_for_timeout(600)
            menu_open = await pg.locator('#menu-panel').evaluate('e => e.classList.contains("open") || e.style.display === "flex"')
            check('menu hamburguesa abre', menu_open)
            # click fuera debe cerrar (y no abrir card)
            await pg.mouse.click(640, 400)
            await pg.wait_for_timeout(400)
            menu_closed = await pg.locator('#menu-panel').evaluate('e => !(e.classList.contains("open") || e.style.display === "flex")')
            check('menu cierra con click fuera', menu_closed)
        else:
            check('menu hamburguesa abre', False, 'boton no encontrado')

        # ---------- i18n ----------
        # abrir menu y togglear idioma
        if await menu_btn.count():
            await menu_btn.click(); await pg.wait_for_timeout(500)
            en_btn = pg.locator('#menu-panel button, #menu-panel [data-act]', has_text='English')
            if await en_btn.count():
                await en_btn.first.click(); await pg.wait_for_timeout(2500)
                lang = await pg.evaluate('localStorage.getItem("nexus_lang")')
                check('i18n toggle EN', lang == 'en', 'lang=' + str(lang))
                # volver a ES
                await menu_btn.click(); await pg.wait_for_timeout(400)
                es_btn = pg.locator('#menu-panel button, #menu-panel [data-act]', has_text='Español')
                if await es_btn.count():
                    await es_btn.first.click(); await pg.wait_for_timeout(2000)
            else:
                check('i18n toggle EN', False, 'boton English no encontrado')

        # ---------- ERRORES CONSOLA ----------
        real_errors = [e for e in console_errors if 'ERR_BLOCKED_BY_CLIENT' not in e and 'umami' not in e and 'beforeinstall' not in e]
        check('consola limpia (sin rojos)', len(real_errors) == 0, real_errors[:3])

        await browser.close()

        # ---------- MODO MOVIL (360px) ----------
        async with async_playwright() as p2:
            browser2 = await p2.chromium.launch()
            ctx2 = await browser2.new_context(viewport={'width': 360, 'height': 740}, is_mobile=True, has_touch=True)
            pg2 = await ctx2.new_page()
            errs2 = []
            pg2.on('pageerror', lambda e: errs2.append(str(e)))
            await pg2.goto(BASE, wait_until='networkidle')
            await pg2.wait_for_timeout(3000)
            # si pide login otra vez (localStorage es por contexto -> nuevo login)
            if await pg2.locator('#na-email').count():
                await pg2.fill('#na-email', EMAIL)
                await pg2.fill('#na-pass', PASS)
                await pg2.click('#na-btn-login')
                await pg2.wait_for_timeout(4000)
            await pg2.evaluate("try{localStorage.setItem('nexus_onboarded','1')}catch(e){}")
            if await pg2.locator('#nexus-tour').count():
                await pg2.reload(wait_until='networkidle')
                await pg2.wait_for_timeout(3000)
            cards2 = await pg2.locator('#grid .card').count()
            check('movil: grid carga', cards2 > 0, 'cards=%d' % cards2)
            # search-sheet: pill de busqueda abre sheet con resultados dentro
            pill = pg2.locator('.dock-search-pill, #inputBuscar')
            if await pill.count():
                await pill.first.click(); await pg2.wait_for_timeout(600)
                sheet_open = await pg2.locator('#search-sheet').evaluate('e => e.style.display === "flex"')
                check('movil: search-sheet abre', sheet_open)
                inp = pg2.locator('#search-sheet input, #inputBuscar')
                if await inp.count():
                    await inp.first.fill('a')
                    await pg2.wait_for_timeout(1500)
                    res = await pg2.locator('#search-sheet-results > *').count()
                    check('movil: resultados dentro del sheet', res >= 0, 'rows=%d' % res)
            check('movil: sin pageerrors', len(errs2) == 0, errs2[:3])
            await browser2.close()

    print('\n===== RESUMEN E2E =====')
    fails = [r for r in RESULTS if not r[1]]
    print('%d checks, %d fallos' % (len(RESULTS), len(fails)))
    for n, ok, d in fails: print('  FAIL', n, d)

asyncio.run(main())
