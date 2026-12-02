/**
 * Checks the "Get in touch" dialog on both pages: that a closed dialog takes
 * no space, that the button opens it instead of leaving the page, that the
 * page behind is locked, that each blank complains in turn, that a filled note
 * is posted to FormSubmit with the right fields, that a failed send keeps the
 * note and offers the mail app instead, that the hidden bot trap works, and
 * that every way out (Esc, the button, the backdrop) closes it and releases
 * the page.
 *
 *   node tools/contact.mjs [origin]
 *
 * No email is sent: requests to formsubmit.co are intercepted and answered
 * here, the way the service answers, so every outcome can be driven on purpose.
 */

import puppeteer from 'puppeteer-core';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ORIGIN = (process.argv[2] || 'http://127.0.0.1:8123').replace(/\/$/, '');
const ADDRESS = 'pt47275@gmail.com';
const ENDPOINT = `https://formsubmit.co/ajax/${ADDRESS}`;

const results = [];
const check = (name, pass, detail) => {
  results.push(pass);
  console.log(`${pass ? 'OK  ' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--hide-scrollbars', '--no-sandbox'],
});

const errors = [];

/**
 * A page whose requests to FormSubmit never leave the machine. `answer` decides
 * what the "service" says back: 'ok', 'held' (not yet activated) or 'down'.
 */
async function open(pagePath, {width = 1440, height = 900, reduceMotion = false} = {}) {
  const page = await browser.newPage();
  await page.setViewport({width, height});
  if (reduceMotion) await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: 'reduce'}]);
  page.on('pageerror', (e) => errors.push(`${pagePath}: ${e}`));
  page.on('console', (m) => {
    // A refused request in the 'down' case is the point of that check.
    if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|formsubmit/i.test(m.text())) errors.push(`${pagePath}: ${m.text()}`);
  });

  page.posts = [];
  page.answer = 'ok';
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    if (!request.url().startsWith('https://formsubmit.co/')) return request.continue();
    const cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'};
    if (request.method() === 'OPTIONS') return request.respond({status: 204, headers: cors});
    page.posts.push({url: request.url(), headers: request.headers(), body: request.postData()});
    if (page.answer === 'down') return request.abort('failed');
    const message =
      page.answer === 'held'
        ? 'This form needs Activation. We\u2019ve sent you an email containing an \u2018Activate Form\u2019 link.'
        : 'The form was submitted successfully.';
    return request.respond({
      status: 200,
      headers: {...cors, 'Content-Type': 'application/json'},
      body: JSON.stringify({success: page.answer === 'held' ? 'false' : 'true', message}),
    });
  });

  await page.goto(`${ORIGIN}/${pagePath}`, {waitUntil: 'networkidle0'});
  await wait(1400);
  return page;
}

const state = (page) =>
  page.evaluate(() => {
    const d = document.querySelector('dialog.hello');
    return {
      open: d?.open ?? null,
      locked: document.documentElement.dataset.modalOpen ?? null,
      overflow: document.documentElement.style.overflow,
      focus: document.activeElement?.getAttribute('name') || document.activeElement?.className || '',
      hint: d?.querySelector('[data-hello-hint]').textContent ?? '',
      invalid: [...(d?.querySelectorAll('[aria-invalid="true"]') ?? [])].map((f) => f.name),
      formShown: d ? !d.querySelector('[data-hello-form]').hidden : null,
      doneShown: d ? !d.querySelector('[data-hello-done]').hidden : null,
      thanks: d?.querySelector('[data-hello-thanks]').textContent ?? '',
      reply: d?.querySelector('[data-hello-reply]').textContent ?? '',
      fallbackShown: d ? !d.querySelector('[data-hello-fallback]').hidden : null,
      mailto: d?.querySelector('[data-hello-mailto]').getAttribute('href') ?? '',
    };
  });

const pressGetInTouch = async (page) => {
  await page.click('.topbar [data-hello]');
  await wait(900);
};

/** Clear a blank the way a person would, then type into it. */
async function retype(page, selector, text) {
  await page.click(selector);
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyA');
  await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  await page.type(selector, text);
}

async function fillAndSend(page, {name = 'Riya Shah', email = 'riya@example.com', chip = 3, note = ''} = {}) {
  await retype(page, 'input[name="name"]', name);
  await retype(page, 'input[name="email"]', email);
  await page.click(`.hello__chip:nth-child(${chip})`);
  if (note) await retype(page, 'input[name="note"]', note);
  await page.click('.hello__send');
  await wait(700);
}

// ----------------------------------------------------------------- work page

const page = await open('index.html');

const closed = await page.evaluate(() => {
  const d = document.querySelector('dialog.hello');
  if (!d) return null;
  const r = d.getBoundingClientRect();
  return {display: getComputedStyle(d).display, area: Math.round(r.width * r.height)};
});
check('the dialog is built, and takes no space while closed', closed?.display === 'none' && closed.area === 0, JSON.stringify(closed));

const urlBefore = page.url();
await pressGetInTouch(page);
let s = await state(page);
check('Get in touch opens the dialog instead of leaving the page', s.open === true && page.url() === urlBefore);
check('the page behind is locked', s.locked === 'true' && s.overflow === 'hidden');
check('the cursor lands in the first blank', s.focus === 'name', s.focus);

const y0 = await page.evaluate(() => window.scrollY);
await page.mouse.move(40, 450);
await page.mouse.wheel({deltaY: 800});
await wait(500);
check('wheeling does not scroll the page behind', (await page.evaluate(() => window.scrollY)) === y0);

// Each blank complains in turn, and nothing is sent until all are filled.
await page.click('.hello__send');
s = await state(page);
check('an empty note asks for a name first', s.open && s.invalid.includes('name') && /name/i.test(s.hint), s.hint);

await page.type('input[name="name"]', 'Riya Shah');
await page.type('input[name="email"]', 'riya@');
await page.click('.hello__send');
s = await state(page);
check('a half-written email is caught', s.invalid.includes('email') && /email/i.test(s.hint), s.hint);

await retype(page, 'input[name="email"]', 'riya@example.com');
await page.click('.hello__send');
s = await state(page);
check('a missing purpose is caught', s.invalid.includes('purpose') && /about/i.test(s.hint), s.hint);
check('nothing is sent while a blank is missing', page.posts.length === 0, `${page.posts.length} requests`);

// A complete note goes to FormSubmit.
await page.click('.hello__chip:nth-child(3)'); // a photo shoot
await page.type('input[name="note"]', 'Coverage for a college fest & a few portraits?');
await page.click('.hello__send');
await wait(700);

const post = page.posts[0];
let body = {};
try {
  body = JSON.parse(post?.body || '{}');
} catch {}
check('a complete note is posted once, to FormSubmit, as JSON', page.posts.length === 1 && post.url === ENDPOINT && /json/.test(post.headers['content-type'] || ''), post?.url);
check(
  'it carries the name, email, reason and note',
  body.name === 'Riya Shah' && body.email === 'riya@example.com' && body.about === 'A photo shoot' && body.message === 'Coverage for a college fest & a few portraits?',
  JSON.stringify({name: body.name, email: body.email, about: body.about, message: body.message}),
);
check(
  'the email it becomes is titled and answers the visitor',
  body._subject === 'Portfolio · A photo shoot, from Riya Shah' && body._replyto === 'riya@example.com' && body._honey === undefined,
  body._subject,
);
s = await state(page);
check('it thanks them by first name and says where the reply goes', s.doneShown && s.thanks === 'Thanks, Riya.' && s.reply.includes('riya@example.com'), `${s.thanks} ${s.reply}`);

await page.keyboard.press('Escape');
await wait(300);
s = await state(page);
check('Esc closes it and releases the page', s.open === false && s.locked === null && s.overflow === '');
const afterSend = await page.evaluate(() => ({
  focus: document.activeElement?.matches('.topbar [data-hello]'),
  name: document.querySelector('input[name="name"]').value,
}));
check('focus goes back to the button', afterSend.focus);
check('a sent note is cleared for next time', afterSend.name === '' && s.formShown);

// Before activation, FormSubmit holds the note and says so. That is not a failure.
page.answer = 'held';
await pressGetInTouch(page);
await fillAndSend(page, {name: 'Arjun', chip: 1});
s = await state(page);
check('a note held for activation still counts as sent', s.doneShown && s.thanks === 'Thanks, Arjun.' && !s.fallbackShown, s.thanks);
await page.keyboard.press('Escape');
await wait(300);

// The service is unreachable: keep the note, offer the mail app.
page.answer = 'down';
await pressGetInTouch(page);
await fillAndSend(page, {name: 'Meera Rao', chip: 2, note: 'A dashboard & a model'});
s = await state(page);
const kept = await page.$eval('input[name="name"]', (f) => f.value);
check('a failed send keeps the note and says so', s.formShown && !s.doneShown && kept === 'Meera Rao' && /didn.t go through/i.test(s.hint), s.hint);
const fallbackUrl = s.mailto ? new URL(s.mailto) : null;
check(
  'and offers the same note as a ready-written email instead',
  s.fallbackShown && fallbackUrl?.pathname === ADDRESS && fallbackUrl.searchParams.get('subject') === 'A project, from Meera Rao' && fallbackUrl.searchParams.get('body').includes('A dashboard & a model'),
  s.mailto.slice(0, 70),
);
check('the button is usable again after a failure', await page.$eval('.hello__send', (b) => !b.disabled));

// Close keeps an unsent draft; the backdrop closes too.
await page.click('.hello__top [data-hello-close]');
await wait(300);
s = await state(page);
check('the Close button closes it', s.open === false && s.locked === null);
await pressGetInTouch(page);
check('an unsent note is kept as a draft', (await page.$eval('input[name="name"]', (f) => f.value)) === 'Meera Rao');
await page.mouse.click(8, 450); // outside the card
await wait(300);
s = await state(page);
check('clicking the backdrop closes it', s.open === false && s.locked === null);

// A bot that fills the hidden field is thanked and sent nowhere.
page.answer = 'ok';
const before = page.posts.length;
await pressGetInTouch(page);
await page.$eval('input[name="_honey"]', (f) => {
  f.value = 'http://spam.example';
});
await fillAndSend(page, {name: 'Bot', chip: 4});
s = await state(page);
check('a note with the hidden bot field filled is never sent', page.posts.length === before && s.doneShown, `${page.posts.length - before} requests`);
await page.close();

// --------------------------------------------- the other page, a phone, calm

const hobbies = await open('hobbies.html');
await pressGetInTouch(hobbies);
check('it works on the off-the-clock page too', (await state(hobbies)).open === true);
await hobbies.close();

const phone = await open('index.html', {width: 390, height: 844});
await pressGetInTouch(phone);
const fit = await phone.evaluate(() => {
  const r = document.querySelector('dialog.hello').getBoundingClientRect();
  return {left: Math.round(r.left), right: Math.round(r.right), vw: window.innerWidth};
});
check('on a phone the card fits inside the screen', fit.left >= 0 && fit.right <= fit.vw, JSON.stringify(fit));
await phone.close();

const calm = await open('index.html', {reduceMotion: true});
await pressGetInTouch(calm);
const anim = await calm.evaluate(() => getComputedStyle(document.querySelector('dialog.hello')).animationName);
check('reduced motion: it opens without animating', (await state(calm)).open === true && anim === 'none', anim);
await calm.close();

check('no console errors', errors.length === 0, errors.join(' | '));

await browser.close();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
