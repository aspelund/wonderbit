"""Regression test for a forwarded browser. Run against a local player."""
import asyncio
import os
import sys
import time

from playwright.async_api import async_playwright, expect


async def check(browser, port):
    page = await browser.new_page()
    loop = asyncio.get_running_loop()
    inputs = []

    # Delay each message independently. Serial sleeps here would introduce
    # a bandwidth limit along with the intended 60 ms round trip.
    def forward(client):
        server = client.connect_to_server()

        def submit(data):
            inputs.append(len(data))
            loop.call_later(0.030, server.send, data)

        client.on_message(submit)
        server.on_message(lambda data: loop.call_later(0.030, client.send, data))

    await page.route_web_socket('**/stream', forward)
    await page.goto(f'http://127.0.0.1:{port}/')
    await page.click('[data-tab="machine"]')
    rate = page.locator('#rate')
    await expect(rate).to_contain_text('FPS')

    async def counter():
        return int((await page.locator('#counter').inner_text()).replace(',', ''))

    start = await counter()
    then = time.monotonic()
    await asyncio.sleep(4)
    fps = (await counter()-start)/(time.monotonic()-then)
    print(await page.title(), f'{fps:.1f} frames/s', await rate.get_attribute('title'))
    assert inputs[0] == 17922 and all(size == 1 for size in inputs[1:]), inputs[:10]
    assert 55 <= fps <= 65, fps
    await page.click('#run')
    paused = await counter()
    await asyncio.sleep(0.2)
    assert await counter() == paused
    await page.click('#step')
    await expect(page.locator('#counter')).to_have_text(str(paused+1))
    await page.close()


async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(executable_path=os.getenv('CHROME'))
        for port in sys.argv[1:] or ['8788']:
            await check(browser, int(port))
        await browser.close()


if __name__ == '__main__':
    asyncio.run(main())
