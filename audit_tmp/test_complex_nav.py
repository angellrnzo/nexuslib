#!/usr/bin/env python3
"""Test back navigation after multiple category changes + hamburger menu."""
import asyncio
from playwright.async_api import async_playwright

BASE = 'http://localhost:8960/?env=standby'
EMAIL = 'devin-test@nexuslib.dev'
PASS = 'TestNexus2026!'

async def login(pg):
    await pg.goto(BASE, wait_until='networkidle')
    await pg.wait_for_timeout(3000)
    if await pg.locator('#na-email').count():
        await pg.fill('#na-email', EMAIL)
        await pg.fill('#na-pass', PASS)
        await pg.click('#na-btn-login')
        await pg.wait_for_timeout(5000)
    await pg.evaluate("try{localStorage.setItem('nexus_onboarded','1')}catch(e){}")
    await pg.reload(wait_until='networkidle')
    await pg.wait_for_timeout(3000)

async def test_complex_navigation():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=False)
        ctx = await browser.new_context(
            viewport={'width': 360, 'height': 740},
            is_mobile=True,
            has_touch=True
        )
        pg = await ctx.new_page()
        
        console_errors = []
        pg.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: console_errors.append('PAGEERROR: ' + str(e)))
        
        await login(pg)
        
        # Get visible categories in order
        visible_cats = await pg.evaluate("nexusCatVisibleIds()")
        print(f"Visible categories: {visible_cats}")
        
        # Start at home (first category)
        initial_cat = await pg.evaluate("NEXUS.state.currentCategory")
        print(f"Initial (home): {initial_cat}")
        
        # Navigate through 3 different categories
        test_cats = [c for c in visible_cats if c != initial_cat][:3]
        print(f"Will navigate to: {test_cats}")
        
        for i, cat in enumerate(test_cats):
            print(f"\n--- Navigation {i+1}: to {cat} ---")
            cat_tab = pg.locator(f'.tab-btn[data-cat="{cat}"]')
            if await cat_tab.count():
                await cat_tab.first.click()
                await pg.wait_for_timeout(2500)
                
                current_cat = await pg.evaluate("NEXUS.state.currentCategory")
                history_state = await pg.evaluate("history.state")
                history_len = await pg.evaluate("history.length")
                cat_mark = await pg.evaluate("NEXUS.state._catMark")
                
                print(f"Current category: {current_cat}")
                print(f"History state: {history_state}")
                print(f"History length: {history_len}")
                print(f"_catMark: {cat_mark}")
            else:
                print(f"Tab for {cat} not found")
        
        # Now open hamburger menu
        print("\n--- Opening hamburger menu ---")
        menu_btn = pg.locator('#btn-menu, [data-act="toggleMenu"], .menu-wrap button').first
        if await menu_btn.count():
            await menu_btn.click()
            await pg.wait_for_timeout(600)
            menu_open = await pg.locator('#menu-panel').evaluate('e => e.classList.contains("open")')
            print(f"Menu open: {menu_open}")
            
            # Check state before back
            cat_before = await pg.evaluate("NEXUS.state.currentCategory")
            state_before = await pg.evaluate("history.state")
            print(f"Before back - category: {cat_before}, history state: {state_before}")
            
            # Press back (should close menu first)
            await pg.go_back()
            await pg.wait_for_timeout(1000)
            
            # Check after back
            cat_after = await pg.evaluate("NEXUS.state.currentCategory")
            state_after = await pg.evaluate("history.state")
            menu_open_after = await pg.locator('#menu-panel').evaluate('e => e.classList.contains("open")')
            print(f"After back - category: {cat_after}, history state: {state_after}, menu open: {menu_open_after}")
            
            # Press back again (should go to home)
            await pg.go_back()
            await pg.wait_for_timeout(1000)
            
            cat_after2 = await pg.evaluate("NEXUS.state.currentCategory")
            state_after2 = await pg.evaluate("history.state")
            print(f"After 2nd back - category: {cat_after2}, history state: {state_after2}")
            
            if cat_after2 == initial_cat:
                print("\nSUCCESS: Back navigation works correctly!")
            else:
                print(f"\nFAIL: Expected {initial_cat}, got {cat_after2}")
        else:
            print("Menu button not found")
        
        print("\nConsole errors:", [e for e in console_errors if 'ERR_BLOCKED_BY_CLIENT' not in e and 'umami' not in e][:5])
        await browser.close()

asyncio.run(test_complex_navigation())
