"""Focused portfolio contract + all local resource checks.
Run: skpy tools/check_portfolio.py [http://127.0.0.1:PORT/]
"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, unquote
from urllib.request import urlopen
import json
import re
import sys
import unittest
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / 'index.html').read_text(encoding='utf-8')
CSS = (ROOT / 'hero.css').read_text(encoding='utf-8')
REDESIGN = (ROOT / 'redesign.css').read_text(encoding='utf-8')
JS = (ROOT / 'workshop.js').read_text(encoding='utf-8')
MOTION = (ROOT / 'portfolio-motion.js').read_text(encoding='utf-8')
BASE_URL = sys.argv.pop(1) if len(sys.argv) > 1 else None


class Document(HTMLParser):
    def __init__(self):
        super().__init__()
        self.elements = []
        self.feed(HTML)

    def handle_starttag(self, tag, attributes):
        self.elements.append((tag, dict(attributes)))


DOCUMENT = Document()


def local_resources():
    resources = set()
    for tag, attrs in DOCUMENT.elements:
        key = 'href' if tag == 'link' else 'src'
        value = attrs.get(key, '')
        if value and not urlsplit(value).scheme:
            resources.add(urlsplit(value).path)
    for filename in ('workshop.css', 'hero.css', 'redesign.css'):
        text = (ROOT / filename).read_text(encoding='utf-8')
        for value in re.findall(r'url\([\"\']?([^\)\"\']+)', text):
            if not urlsplit(value).scheme and not unquote(value).startswith('#'):
                resources.add(value)
    return sorted(resources)


class PortfolioChecks(unittest.TestCase):
    def test_resources_are_self_contained(self):
        for resource in local_resources():
            with self.subTest(resource=resource):
                path = (ROOT / unquote(resource)).resolve()
                self.assertTrue(path.is_relative_to(ROOT))
                self.assertTrue(path.is_file(), resource)
                self.assertGreater(path.stat().st_size, 0)
                if path.suffix in ('.webp', '.png', '.jpg'):
                    with Image.open(path) as image:
                        image.verify()

    def test_hero_offers_direct_contact_and_case_browse(self):
        hero = HTML.split('<section class="hero"', 1)[1].split('</section>', 1)[0]
        links = re.findall(r'<a\b[^>]+href="([^"]+)"', hero)
        self.assertEqual(links, ['#work', 'https://t.me/IOpaWho', '#case-flowers', '#smena', '#luma', 'work/atelier.html', 'work/nord.html', 'work/ceh.html'])
        self.assertIn('Обсудить проект в Telegram', hero)
        self.assertIn('Смотреть проекты', hero)
        self.assertEqual(hero.count('class="line-in"'), 2)
        self.assertIn('Напрямую со мной', hero)
        self.assertNotIn('Стадия каждого обозначена честно', hero)
        layout = json.loads((ROOT / 'assets' / 'hero-layout.json').read_text(encoding='utf-8'))
        self.assertEqual(layout['text']['cta'], 'Смотреть проекты')
        self.assertIn('От идеи и структуры', layout['text']['facts'])
        self.assertIn('Напрямую со мной', layout['text']['facts'])
        self.assertEqual(layout['copy']['left'], 4.8)
        self.assertEqual(layout['copy']['width'], 42)
        self.assertEqual(layout['extra'][0]['src'], 'assets/hero/extra-1-sm.webp')

    def test_hero_copy_matches_layout_and_demo_claims(self):
        layout = json.loads((ROOT / 'assets/hero-layout.json').read_text(encoding='utf-8'))
        self.assertIn(layout['text']['intro'], HTML)
        for line in layout['text']['title']:
            self.assertIn(line, HTML)
        self.assertIn('class="hero-purpose"', HTML)
        self.assertNotIn('букет за две минуты', HTML)
        self.assertNotIn('Цифр и отзывов у макета нет', HTML)
        self.assertIn('Коммерческих заказов пока не было', HTML)
        layout_js = (ROOT / 'hero-layout.js').read_text(encoding='utf-8')
        self.assertLess(layout_js.index('if (layout) applyText(layout.text)'), layout_js.index('if (!layout || !mqDesktop.matches)'))

    def test_case_catalog_selects_each_project(self):
        catalog = HTML.split('<section class="case-index"', 1)[1].split('</section>', 1)[0]
        destinations = re.findall(r'<a class="case-shelf__media" href="([^"]+)"', catalog)
        self.assertEqual(destinations, ['#case-flowers', '#smena', '#luma', 'work/atelier.html', 'work/nord.html', 'work/ceh.html'])
        self.assertIn('assets/lyublyu-hero.webp', catalog)
        self.assertIn('assets/smena-hero.webp', catalog)
        self.assertIn('cases/luma/screenshots/dashboard.jpg', catalog)
        self.assertIn('assets/atelier-hero.webp', catalog)
        self.assertIn('assets/nord-hero.webp', catalog)
        self.assertIn('assets/ceh-hero.webp', catalog)
        self.assertIn('Демо-сайт', catalog)
        self.assertIn('Концепт продукта', catalog)
        # у каждой карточки есть второй вход — живое демо, и оно не спрятано
        self.assertEqual(catalog.count('data-showroom'), 6)
        self.assertEqual(catalog.count('class="case-shelf__play"'), 6)

    def test_live_previews_exist_and_are_lazy(self):
        sources = re.findall(r'data-preview="([^"]+)"', HTML)
        self.assertEqual(len(sources), 3)
        for src in sources:
            path = src.split('?')[0]
            self.assertTrue((ROOT / path).is_file(), src)
            self.assertLess((ROOT / path).stat().st_size, 900_000, src + ' слишком тяжёлый для превью')
        self.assertIn('preload="none"', HTML)
        # смотровая объявлена один раз и связана с тремя демо
        self.assertEqual(HTML.count('id="showroom"'), 1)
        demos = re.findall(r'data-demo="(cases/[^"]+)"', HTML)
        self.assertEqual(sorted(set(demos)), ['cases/atelier/', 'cases/ceh/', 'cases/luma/', 'cases/lyublyu/', 'cases/nord/', 'cases/smena/'])
        for demo in set(demos):
            self.assertTrue((ROOT / demo / 'index.html').is_file(), demo)
        # ширина макета в смотровой меняется перетаскиванием и с клавиатуры
        v3js = (ROOT / 'v3.js').read_text(encoding='utf-8')
        v3css = (ROOT / 'v3.css').read_text(encoding='utf-8')
        self.assertEqual(HTML.count('data-grip'), 1)
        self.assertIn('role="separator"', HTML)
        self.assertIn('data-width', HTML)
        self.assertIn('ArrowRight', v3js)
        self.assertIn('is-resizing', v3css)

    def test_hero_frame_fits_and_keeps_the_floor(self):
        """Кадр помещается в окно целиком, а фон живёт внутри кадра — иначе стойка уезжает с пола."""
        self.assertIn('.hero-plate > .hero-bg', CSS)
        self.assertIn('--plate-stretch', CSS)
        self.assertIn('--plate-stretch', HTML)
        self.assertIn('height: clamp(620px, 100svh, 1200px)', CSS)
        self.assertIn('Math.min(hero.clientWidth / 1600, hero.clientHeight / 900)', HTML)
        self.assertNotIn('window.innerHeight / 900', HTML)

    def test_hero_appears_only_when_placed(self):
        """Сцена не показывается, пока не посчитан масштаб и не применена раскладка."""
        layout_js = (ROOT / 'hero-layout.js').read_text(encoding='utf-8')
        self.assertIn('html.hero-ready .hero-stage', CSS)
        self.assertIn("classList.add('hero-ready')", layout_js)
        self.assertLess(HTML.index('--stage-scale'), HTML.index('<section class="case-index"'))

    def test_real_screen_and_supplied_layers(self):
        for name in ('workshop', 'stand', 'glass', 'screen-main'):
            self.assertIn('assets/hero/' + name + '.webp', HTML)
        self.assertEqual(HTML.count('<figure class="exhibit-panel '), 1)
        self.assertNotIn('has-plate', HTML)
        self.assertNotIn('stage-canvas', HTML)
        self.assertNotIn('hero-plate-v3', HTML)
        # The main screen is the supplied screenshot, not a fake UI.
        for new, original in [('screen-main', 'lyublyu-hero')]:
            with Image.open(ROOT / 'assets' / 'hero' / (new + '.webp')) as image:
                with Image.open(ROOT / 'assets' / (original + '.webp')) as source:
                    self.assertEqual(image.size, source.size)

    def test_anchor_destinations_and_contacts_preserved(self):
        ids = [attrs['id'] for _, attrs in DOCUMENT.elements if 'id' in attrs]
        self.assertEqual(len(ids), len(set(ids)))
        for tag, attrs in DOCUMENT.elements:
            href = attrs.get('href', '')
            if tag == 'a' and href.startswith('#'):
                self.assertIn(href[1:], ids)
        telegram = [a for t, a in DOCUMENT.elements if t == 'a' and a.get('href') == 'https://t.me/IOpaWho']
        self.assertEqual(len(telegram), 4)  # шапка + герой + калькулятор + контакты
        menu = HTML.split('<details class="mobile-menu">', 1)[1].split('</details>', 1)[0]
        self.assertEqual(re.findall(r'<a href="([^"]+)"', menu), ['#work', '#services', '#estimate', '#process', '#about', '#faq', '#contact'])
        self.assertEqual(HTML.count('<details class="faq-item">'), 7)
        self.assertEqual(HTML.count('<li class="step">'), 6)
        self.assertIn('id="process"', HTML)
        self.assertIn('id="faq"', HTML)
        self.assertIn('rel="canonical" href="https://yuriimasl.github.io/portfolio-v3/"', HTML)
        self.assertIn('redesign.css?v=20261129c', HTML)
        self.assertIn('portfolio-motion.js?v=20261120d8', HTML)
        self.assertNotIn('.reveal', HTML)
        self.assertNotIn('.reveal', REDESIGN)
        self.assertNotIn('.reveal', MOTION)
        self.assertIn('<dt>Сайт под ключ</dt>', HTML)
        self.assertIn('<dt>Каталог товаров и услуг</dt>', HTML)
        self.assertIn('<dt>Редизайн сайта</dt>', HTML)
        self.assertNotIn('Отвечу в тот же день', HTML)
        self.assertIn("if (menu) menu.open = false", JS)
        self.assertIn('tel:+79292322074', HTML)
        # демо витрины теперь живёт внутри проекта, а не на отдельном домене
        self.assertIn('href="cases/lyublyu/"', HTML)
        self.assertTrue((ROOT / 'cases' / 'lyublyu' / 'index.html').is_file())

    def test_motion_fallback_and_native_scrolling(self):
        self.assertIn('prefers-reduced-motion: reduce', MOTION)
        self.assertIn('ScrollTrigger.batch', MOTION)
        self.assertIn('gsap.matchMedia', MOTION)
        self.assertIn('closeMenus(true)', MOTION)
        self.assertIn("event.key !== 'Escape'", MOTION)
        self.assertIn("range.addEventListener('input', paint)", JS)
        self.assertNotIn('Lenis', JS + MOTION)
        self.assertNotIn('preventDefault', JS + MOTION)
        self.assertNotIn('repeat: -1', JS + MOTION)
        self.assertNotIn('gsap.utils.toArray', JS)
        self.assertIn('@media (max-width: 560px)', CSS)
        self.assertIn('min-height: 44px', CSS)
        self.assertIn('@media (prefers-reduced-motion: reduce)', REDESIGN)
        self.assertNotRegex(CSS, r'\.hero-copy\s*\{[^}]*opacity:\s*0')

    def test_smena_case_is_presented(self):
        self.assertIn('id="smena"', HTML)
        self.assertIn('href="cases/smena/"', HTML)
        self.assertIn('assets/smena-hero.webp', HTML)
        self.assertIn('assets/smena-mobile.webp', HTML)
        self.assertIn('шесть демо-кейсов', HTML)
        self.assertIn('Цветочный салон', HTML)
        self.assertIn('Кофейня и обжарка', HTML)
        self.assertIn('LUMA', HTML)
        self.assertIn('придуманы', HTML)

    def test_smena_case_files_exist(self):
        case = ROOT / 'cases' / 'smena'
        html = case / 'index.html'
        self.assertTrue(html.is_file(), html)
        self.assertGreater(html.stat().st_size, 0)
        text = html.read_text(encoding='utf-8')
        self.assertIn('<h1', text)
        self.assertIn('Смена', text)
        for rel in (
            'styles.css',
            'script.js',
            'assets/fonts/fonts.css',
            'assets/img/hero.jpg',
            'assets/img/bar2.jpg',
            'assets/img/table2.jpg',
        ):
            path = case / rel
            self.assertTrue(path.is_file(), path)
            self.assertGreater(path.stat().st_size, 0)
        for name, size in (('smena-hero.webp', (1430, 900)), ('smena-mobile.webp', (390, 844))):
            path = ROOT / 'assets' / name
            self.assertTrue(path.is_file(), path)
            with Image.open(path) as image:
                self.assertEqual(image.size, size)

    def test_luma_case_files_exist(self):
        case = ROOT / 'cases' / 'luma'
        html = case / 'index.html'
        self.assertTrue(html.is_file(), html)
        text = html.read_text(encoding='utf-8')
        self.assertIn('LUMA', text)
        self.assertIn('Интерактивная демонстрация', text)
        for rel in (
            'styles.css',
            'app.js',
            'assets/nina.svg',
            'assets/mark.svg',
            'assets/alisa.svg',
            'screenshots/dashboard.jpg',
            'screenshots/calendar.jpg',
            'screenshots/calendar-day.jpg',
            'screenshots/appointments.jpg',
            'screenshots/booking.jpg',
            'screenshots/client-home.jpg',
            'screenshots/mobile-booking.jpg',
        ):
            path = case / rel
            self.assertTrue(path.is_file(), path)
            self.assertGreater(path.stat().st_size, 0)
        for name, size in (
            ('dashboard.jpg', (1440, 900)),
            ('calendar.jpg', (1440, 900)),
            ('booking.jpg', (1440, 900)),
            ('mobile-booking.jpg', (375, 844)),
        ):
            with Image.open(case / 'screenshots' / name) as image:
                self.assertEqual(image.size, size)

    def test_discovery_files_and_noindex(self):
        sitemap = (ROOT / 'sitemap.xml').read_text(encoding='utf-8')
        for loc in (
            'https://yuriimasl.github.io/portfolio-v3/',
            'https://yuriimasl.github.io/portfolio-v3/cases/smena/',
            'https://yuriimasl.github.io/portfolio-v3/cases/luma/',
        ):
            self.assertIn(f'<loc>{loc}</loc>', sitemap)
        robots = (ROOT / 'robots.txt').read_text(encoding='utf-8')
        self.assertIn('Sitemap: https://yuriimasl.github.io/portfolio-v3/sitemap.xml', robots)
        self.assertIn('Disallow: /editor.html', robots)
        self.assertIn('noindex', (ROOT / 'editor.html').read_text(encoding='utf-8'))

    @unittest.skipUnless(BASE_URL, 'Pass the live preview URL to check HTTP resources')
    def test_http_all_resources(self):
        for resource in [''] + local_resources():
            with self.subTest(resource=resource):
                with urlopen(urljoin(BASE_URL, resource), timeout=8) as response:
                    self.assertEqual(response.status, 200)
                    self.assertTrue(response.read())
        print(f'HTTP resources: {len(local_resources()) + 1} OK')

    @unittest.skipUnless(BASE_URL, 'Pass the live preview URL to check HTTP resources')
    def test_smena_http(self):
        for rel in (
            'cases/smena/',
            'cases/smena/styles.css',
            'cases/smena/script.js',
            'cases/smena/assets/img/hero.jpg',
            'cases/smena/assets/img/bar2.jpg',
            'cases/smena/assets/img/table2.jpg',
        ):
            with self.subTest(rel=rel):
                with urlopen(urljoin(BASE_URL, rel), timeout=8) as response:
                    self.assertEqual(response.status, 200)
                    self.assertTrue(response.read())
        print('Smena HTTP resources: 6 OK')

    @unittest.skipUnless(BASE_URL, 'Pass the live preview URL to check HTTP resources')
    def test_luma_http(self):
        for rel in (
            'cases/luma/',
            'cases/luma/styles.css',
            'cases/luma/app.js',
            'cases/luma/assets/nina.svg',
            'cases/luma/assets/mark.svg',
            'cases/luma/assets/alisa.svg',
            'cases/luma/screenshots/dashboard.jpg',
            'cases/luma/screenshots/calendar.jpg',
            'cases/luma/screenshots/calendar-day.jpg',
            'cases/luma/screenshots/appointments.jpg',
            'cases/luma/screenshots/booking.jpg',
            'cases/luma/screenshots/client-home.jpg',
            'cases/luma/screenshots/mobile-booking.jpg',
        ):
            with self.subTest(rel=rel):
                with urlopen(urljoin(BASE_URL, rel), timeout=8) as response:
                    self.assertEqual(response.status, 200)
                    self.assertTrue(response.read())
        print('LUMA HTTP resources: 13 OK')


if __name__ == '__main__':
    unittest.main(verbosity=2)
