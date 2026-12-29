import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { validateExpectations, checkExpectations } from '../skills/redisweb/scripts/expect.mjs'

test('only accepts bounded JSON checks with known typed fields', () => {
  const valid = { selector: ' .buy ', text: 'Заказать', href: '/cart', actionable: true, inView: false }
  assert.deepEqual(validateExpectations([valid]), [{ ...valid, selector: '.buy' }])
  for (const bad of [null, {}, [], [null], [[]], [{}], [{ selector: ' ' }], Array(65).fill(valid),
    ...[ { selector: 1 }, { selector: 'a'.repeat(513) }, { text: [] }, { href: '' },
      { href: 'javascript:void(0)' }, { href: 'https://name:pw@example.org/' },
      { actionable: 'yes' }, { inView: 1 }, { action: 'submit' }
    ].map(fields => [{ ...valid, ...fields }])]) {
    assert.throws(() => validateExpectations(bad), /check/i)
  }
})

test('checks visible alternatives together at desktop and mobile widths without clicking or scrolling', async t => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html>
    <style>
      body {margin:0} .mobile {display:none}
      @media(max-width:600px){.mobile{display:block}.desktop{display:none}}
      #blocker {position:fixed;inset:0;background:#555;z-index:5}
      footer {margin-top:130vh}
    </style>
    <header>
      <img class="brand" alt="Logo" width="32" height="32"
        src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32'%3E%3Ccircle cx='16' cy='16' r='8'/%3E%3C/svg%3E">
      <a class="cart desktop" href="/cart?sku=1#item">Корзина</a>
      <a class="cart mobile" href="../cart?sku=1#item">Корзина</a>
    </header>
    <span class="price">1&nbsp;200 <b>₽</b><em hidden>нет</em></span>
    <button id="buy"><span>В корзину</span></button>
    <button hidden class="alternative">Верно</button><button class="alternative">Другое</button>
    <div style="opacity:0"><a id="ghost" href="/cart">Ghost</a></div>
    <div style="overflow:hidden;height:0"><button id="clipped">Clipped</button></div>
    <fieldset disabled><button id="off">Off</button></fieldset>
    <div inert><button id="inert">Inert</button></div>
    <button aria-disabled="true" id="aria">Locked</button>
    <button id="blocked" style="pointer-events:none">Locked</button>
    <a id="external" href="https://other.invalid/cart">External</a>
    <footer><button>Продолжить</button></footer>
    <div hidden id="blocker"></div>
    <script>window.clicks=0; document.addEventListener('click',()=>window.clicks++)</script>` }))
  await page.goto('http://127.0.0.1/store/index.html')
  const run = items => checkExpectations(page, validateExpectations(items))
  const buy = { selector: '#buy', text: 'В корзину', inView: true, actionable: true }
  const cart = { selector: '.cart', href: '/cart?sku=1#item', text: 'Корзина', actionable: true, inView: true }
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 800 })
    assert.deepEqual(await run([
      { selector: '.brand', inView: true }, { selector: '.price', text: '1  200\n₽' }, cart, buy,
      { selector: 'footer button', actionable: true }, { selector: '#external', href: 'https://other.invalid/cart' }
    ]), [])
  }
  const errors = await run([
    { selector: '.missing' }, { selector: 'button[' }, { selector: '#ghost' }, { selector: '#clipped' },
    { selector: 'footer button', inView: true }, { selector: '.alternative', text: 'Верно' },
    { selector: '#external', href: '/cart' }, { ...cart, href: '/cart?sku=2#item' },
    ...['#off', '#aria', '#inert', '#blocked'].map(selector => ({ selector, actionable: true }))
  ])
  assert.deepEqual(errors.map(x => x.split('): ').at(-1)), [
    'missing', 'invalid CSS selector', 'hidden', 'hidden', 'outside viewport', 'text mismatch',
    'href mismatch', 'href mismatch', 'disabled', 'disabled', 'disabled', 'pointer events disabled'
  ])
  assert.ok(errors[0].includes('.missing'))
  await page.evaluate(() => {
    document.querySelector('#blocker').hidden = false
    document.querySelector('.brand').hidden = true
  })
  assert.match((await run([{ selector: '.brand', inView: true }]))[0], /hidden/)
  const covered = await run([buy, cart])
  assert.equal(covered.length, 2)
  assert.ok(covered.every(x => x.includes('covered')))
  assert.deepEqual(await page.evaluate(() => [scrollY, window.clicks, document.activeElement.tagName]), [0, 0, 'BODY'])
  const redacted = await run([
    { selector: '.price', text: 'Private price' },
    { selector: '[href="https://other.invalid/cart"]', href: 'https://secret.invalid/' }
  ])
  assert.equal(redacted.length, 2)
  assert.doesNotMatch(redacted.join(' '), /Private|200|other\.invalid|secret\.invalid|https:\/\//)
  await page.goto('about:blank')
  await page.setContent('<a href="/basket">Basket</a>')
  assert.deepEqual(await run([{ selector: 'a', href: '/basket' }]), [])
})
