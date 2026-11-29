"""Live regressions for anchor landing and the mobile hero. Run with preview URL."""
import sys
from playwright.sync_api import sync_playwright

url = sys.argv[1]
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)
    page.wait_for_function("document.fonts.status === 'loaded' && document.documentElement.classList.contains('hero-ready')")
    for section, target in [('work', '.case-index__head'), ('services', '#services h2'), ('process', '.process-grid'), ('about', '.about-grid')]:
        page.locator('.head .tabs > a[href="#' + section + '"]').click()
        page.wait_for_timeout(1600)
        top = page.locator(target).bounding_box()['y']
        assert 80 <= top <= 100, (section, top)
        print(f'Desktop #{section}: content top {top:.1f}px OK')
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(url)
    page.wait_for_timeout(1000)
    hero = page.locator('.hero').bounding_box()
    assert hero['height'] <= 844, hero
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    for expected in ('2 / 3', '3 / 3'):
        page.get_by_role('button', name='Следующий кейс').click()
        page.wait_for_timeout(600)
        assert page.locator('[data-hero-count]').inner_text() == expected
    assert page.get_by_role('button', name='Следующий кейс').is_disabled()
    page.get_by_role('button', name='Предыдущий кейс').click()
    page.wait_for_timeout(600)
    assert page.locator('[data-hero-count]').inner_text() == '2 / 3'
    page.locator('.hero-case[href="#smena"]').click()
    page.wait_for_timeout(1600)
    assert 80 <= page.locator('#smena .case-head').bounding_box()['y'] <= 100
    print(f'Mobile hero: {hero["height"]:.0f}px; carousel next/back and case link OK')
    page.locator('.mobile-menu__toggle').click()
    page.locator('.mobile-menu__panel a[href="#services"]').click()
    page.wait_for_timeout(1600)
    assert not page.locator('.mobile-menu').get_attribute('open')
    assert 80 <= page.locator('#services h2').bounding_box()['y'] <= 100
    print('Mobile menu: services landing OK')
    # Inspect the reported unnamed controls rather than assuming they are buttons.
    unnamed = page.locator('a, button, input, summary').evaluate_all("els => els.filter(e => !e.textContent.trim() && !e.getAttribute('aria-label') && !e.querySelector('img[alt]')).map(e => e.outerHTML)")
    print('Unnamed interactive elements:', unnamed)
    broken = page.locator('img').evaluate_all("els => els.filter(e => e.complete && !e.naturalWidth).map(e => e.getAttribute('src'))")
    assert not broken, broken
    print('Failed loaded images: 0 (unrequested lazy images excluded)')
    assert not errors, errors
    print('Browser runtime errors: 0')
    browser.close()
