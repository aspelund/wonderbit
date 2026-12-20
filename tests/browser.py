"""Offline, real native console and browser. No microphone or external requests."""
import json
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]


def download(page, selector):
    with page.expect_download() as job:
        page.click(selector)
    return job.value.path().read_text()


def save(page):
    return json.loads(download(page, '#save'))


def exercise(page, url):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.route('**/session', lambda route: route.abort())
    page.add_init_script('''navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('Denied','NotAllowedError')
    }''')
    page.goto(url)
    expect(page.locator('#title')).to_have_text('Pearl Patrol')
    expect(page.locator('#back')).to_be_enabled()
    page.click('#run')
    expect(page.locator('#run')).to_have_text('Play')
    page.click('#reset')
    page.click('[data-tab="machine"]')
    expect(page.locator('#bound')).to_contain_text('141 cycles')
    expect(page.locator('#counter')).to_have_text('0')
    page.keyboard.down('ArrowRight')
    page.click('#step')
    expect(page.locator('#counter')).to_have_text('1')
    page.keyboard.up('ArrowRight')
    page.click('[data-tab="play"]')
    point = save(page)
    assert point['state'][0] == 30 and point['frame'] == 1
    page.click('[data-bit="16"]')
    page.click('[data-bit="2"]')
    page.click('#step')
    page.click('[data-tab="machine"]')
    expect(page.locator('#counter')).to_have_text('2')
    page.click('[data-tab="play"]')
    assert save(page)['state'][0] == 32
    page.click('#back')
    assert save(page)['frame'] == 0
    page.click('#replay')
    expect(page.locator('#position')).to_contain_text('matched every state')
    assert save(page)['state'][0] == 32
    page.set_input_files('#file', {'name': 'checkpoint.json', 'mimeType': 'application/json',
                                   'buffer': json.dumps(point).encode()})
    expect(page.locator('#run')).to_have_text('Play')
    assert save(page) == point
    page.click('[data-tab="source"]')
    original = page.locator('#code').input_value()
    assert download(page,'#export') == original
    page.fill('#code','jmp 0')
    page.click('#apply')
    expect(page.locator('#issue')).to_contain_text('budget')
    page.fill('#code', 'set 1 257')
    page.click('#apply')
    expect(page.locator('#issue')).to_contain_text('Line 1')
    edited = original.replace('Pearl Patrol','Reef Run',1).replace('set speed 2','set speed 3')
    page.fill('#code', edited)
    page.click('#apply')
    expect(page.locator('#stats')).to_contain_text('Applied')
    page.click('[data-tab="play"]')
    expect(page.locator('#title')).to_have_text('Reef Run')
    assert save(page)['state'] == point['state']
    page.click('[data-tab="source"]')
    page.click('#undo')
    expect(page.locator('#code')).to_have_value(original)
    page.click('[data-tab="play"]')
    assert save(page) == point
    page.click('[data-slot="orbit"]')
    page.click('[data-tab="machine"]')
    expect(page.locator('#bound')).to_contain_text('190 cycles')
    page.click('[data-tab="play"]')
    page.click('[data-slot="garden"]')
    page.click('#sound')
    expect(page.locator('#sound')).to_have_attribute('aria-pressed','true')
    page.click('[data-tab="machine"]')
    expect(page.locator('#bound')).to_contain_text('125 cycles')
    page.click('#map')
    expect(page.locator('#bytes')).to_contain_text('04 04')
    page.click('[data-tab="play"]')
    page.click('[data-slot="blank"]')
    expect(page.locator('#code')).to_be_visible()
    page.fill('#code', '.name Strobe\n.ram 192 32 32 1\naddi 192 1\nend\n.tile 1 ' + '55555555 '*8)
    page.click('#apply')
    expect(page.locator('#stats')).to_contain_text('Applied')
    page.reload()
    expect(page.locator('#code')).to_have_value('.name Strobe\n.ram 192 32 32 1\naddi 192 1\nend\n.tile 1 ' + '55555555 '*8)
    page.click('#original')
    expect(page.locator('#code')).to_have_value((root / 'carts/blank.wb').read_text())
    page.click('#verified')
    expect(page.locator('dialog')).to_be_visible()
    engine = os.getenv('WONDERBIT_ENGINE', 'rust')
    if engine == 'lean':
        expect(page.locator('#proof h2')).to_have_text('Verified console core')
    else:
        checked = os.getenv('WONDERBIT_CHECK') == '1'
        label, paired, title = {
            'rust': ('Native Rust', 'Rust + Lean', 'Native Rust console core'),
            'rattle': ('Rattle · experimental', 'Rattle + Lean', 'Experimental console core'),
            'proved': ('Rattle ✓', 'Rattle ✓ + Lean', 'Rattle frame correctness proof'),
        }[engine]
        expect(page.locator('#verified')).to_have_text(paired if checked else label)
        expect(page.locator('#proof h2')).to_have_text(title)
        if engine == 'proved':
            expect(page.locator('#proof')).to_contain_text('13,203 reply bytes match its AnTT model')
            expect(page.locator('#proof')).to_contain_text('frame engine terminates without panics')
        expect(page.locator('#proof')).to_contain_text(
            'match Lean byte for byte' if checked else 'without a Lean comparison')
    page.click('#demo')
    expect(page.locator('#title')).to_have_text('Tangerine Skies')
    page.click('[data-tab="machine"]')
    expect(page.locator('#bound')).to_contain_text('71 cycles')
    page.click('[data-tab="play"]')
    page.click('#recent')
    expect(page.locator('#title')).to_have_text('Pearl Patrol')
    page.click('#voice')
    expect(page.locator('#issue')).to_contain_text('Allow microphone')
    for w in [360,390,768,820,1024,1440]:
        page.set_viewport_size({'width':w,'height':844})
        for tab in ['source','machine','play']:
            page.click(f'[data-tab="{tab}"]')
            assert page.evaluate('document.body.scrollWidth <= innerWidth'), (w,tab)
    assert not errors, errors


if __name__ == '__main__':
    server = subprocess.Popen(['node', 'server.mjs'], cwd=root, env={**os.environ,'WONDERBIT_PORT':'0'},
                              stdout=subprocess.PIPE, text=True)
    try:
        origin = server.stdout.readline().strip().split()[-1]
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv('CHROME'))
            exercise(browser.new_page(), origin)
            browser.close()
        print('WonderBit browser checks passed')
    finally:
        server.terminate()
        server.wait()
