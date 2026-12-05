#!/usr/bin/env python3
"""Test back navigation on mobile viewport."""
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

async def test_back_navigation():
    async with async_playwright() as p:
        # Test on mobile viewport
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
        
        # Check initial category
        initial_cat = await pg.evaluate("NEXUS.state.currentCategory")
        print(f"Initial category: {initial_cat}")
        
        # Navigate to a different category (Peliculas_Series)
        # Click the category tab
        cat_tab = pg.locator('.tab-btn[data-cat="Peliculas_Series"]')
        if await cat_tab.count():
            await cat_tab.first.click()
            await pg.wait_for_timeout(3000)
            
            current_cat = await pg.evaluate("NEXUS.state.currentCategory")
            print(f"After navigation: {current_cat}")
            
            # Check history length
            history_len = await pg.evaluate("history.length")
            print(f"History length: {history_len}")
            
            # Check history state
            history_state = await pg.evaluate("history.state")
            print(f"History state: {history_state}")
            
            # Press back using browser back
            await pg.go_back()
            await pg.wait_for_timeout(2000)
            
            # Check category after back
            back_cat = await pg.evaluate("NEXUS.state.currentCategory")
            print(f"After back: {back_cat}")
            
            # Check history length after back
            history_len2 = await pg.evaluate("history.length")
            print(f"History length after back: {history_len2}")
            
            if back_cat == initial_cat or back_cat == 'Juegos':
                print("✓ Back navigation works - returned to home")
            else:
                print(f"✗ Back navigation failed - expected home, got {back_cat}")
        else:
            print("Category tab not found")
        
        print("Console errors:", console_errors)
        await browser.close()

asyncio.run(test_back_navigation())
