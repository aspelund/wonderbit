"""Opt-in billed integration check. Run with the WonderBit server on port 8788."""
from pathlib import Path
import base64
import os
import subprocess
import tempfile
from playwright.sync_api import sync_playwright, expect


def speech(text, voice):
    with tempfile.TemporaryDirectory() as folder:
        audio = Path(folder) / "prompt.aiff"
        subprocess.run(["say", "-v", voice, "-o", audio, "--", text], check=True)
        subprocess.check_output(["afconvert", "-f", "WAVE", "-d", "LEI16@48000",
                                       str(audio), str(audio.with_suffix(".wav"))])
        return base64.b64encode(audio.with_suffix(".wav").read_bytes()).decode()


# No device access. Chrome sends synthesized speech through the ordinary WebRTC track.
SYNTHETIC_MIC = """
navigator.mediaDevices.getUserMedia = async () => {
    const ac = new AudioContext()
    const out = ac.createMediaStreamDestination()
    window.speak = async data => {
        await ac.resume()
        const source = ac.createBufferSource()
        source.buffer = await ac.decodeAudioData(Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer)
        source.connect(out)
        source.start()
    }
    return out.stream
}
"""


def exercise(page, output):
    page.add_init_script(SYNTHETIC_MIC)
    page.goto('http://127.0.0.1:' + os.getenv('WONDERBIT_PORT','8788') + '/')
    page.click('[data-slot="blank"]')
    page.click('#voice')
    try:
        expect(page.locator('#voice')).to_have_text('End voice', timeout=50000)
        data = speech('Please program this blank cartridge. Draw an orange hot air balloon and let me steer it with the arrow keys.', 'Samantha')
        page.evaluate('d=>speak(d)', data)
        expect(page.locator('#undo')).to_be_enabled(timeout=120000)
        page.wait_for_timeout(200)
        page.locator('.bezel canvas').screenshot(path=output / 'before.png')
        source = page.locator('#code').input_value()
        (output / 'balloon.wb').write_text(source)
        print(source[:1800])
        page.keyboard.down('ArrowLeft')
        page.wait_for_timeout(350)
        page.keyboard.up('ArrowLeft')
        page.locator('.bezel canvas').screenshot(path=output / 'after.png')
        assert (output / 'before.png').read_bytes() != (output / 'after.png').read_bytes()
        page.click('[data-tab="machine"]')
        print(page.locator('#bound').inner_text())
    finally:
        if page.locator('#voice').inner_text() in ['End voice','Cancel']:
            page.click('#voice')
            expect(page.locator('#voice')).to_have_text('Start voice', timeout=10000)
        print(page.locator('#issue').inner_text(),page.locator('#caption').inner_text())


if __name__ == '__main__':
    folder = Path(tempfile.mkdtemp(prefix='wb-voice-'))
    print(folder,flush=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome',args=['--mute-audio'])
        try:
            exercise(browser.new_page(),folder)
        finally:
            browser.close()
