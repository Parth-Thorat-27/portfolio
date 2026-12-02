/**
 * "Get in touch" opens a short fill-in-the-blanks note, and the note is
 * delivered straight to Parth's inbox.
 *
 * The site is static and has no server of its own, so delivery goes through
 * FormSubmit (formsubmit.co), a free form-to-email service that needs no
 * account or API key: the page posts the note to it and it emails the note on.
 * The visitor's name, email and note pass through that service; nothing else
 * is collected and nothing is stored here.
 *
 * One-time setup: FormSubmit holds the first message sent to a new address and
 * emails that address an "Activate Form" link. Once it is clicked, the held
 * message and every later one are delivered.
 *
 * If the service cannot be reached, the note is not lost: the visitor is offered
 * the same note as a ready-written email in their own mail app instead.
 *
 * Progressive enhancement: the button is a plain mailto: link in the markup.
 * Without this script, or in a browser without <dialog>, it still works.
 *
 * The dialog is built here rather than written into both pages, so there is
 * one copy of it. It follows the certificate viewer's contract: a native
 * <dialog> for the focus trap, Esc and the top layer; data-modal-open on <html>
 * so the momentum scroller holds the page still behind it.
 */

(() => {
  const triggers = [...document.querySelectorAll('[data-hello]')];
  if (!triggers.length) return;

  const dialog = document.createElement('dialog');
  if (typeof dialog.showModal !== 'function') return;

  // The address lives in one place: the button's own mailto: link.
  const address = triggers[0].getAttribute('href').replace(/^mailto:/, '').split('?')[0];
  // After activation FormSubmit also offers a random alias that can replace the
  // address here, to keep it out of the page source.
  const ENDPOINT = `https://formsubmit.co/ajax/${address}`;
  const root = document.documentElement;

  const PURPOSES = [
    {value: 'a role', label: 'A role'},
    {value: 'a project', label: 'A project'},
    {value: 'a photo shoot', label: 'A photo shoot'},
    {value: 'just saying hi', label: 'Just saying hi'},
  ];

  // Static markup only. Everything a visitor types is written back with
  // textContent, into JSON, or into a URL through encodeURIComponent; never as HTML.
  dialog.className = 'hello';
  dialog.setAttribute('aria-labelledby', 'hello-t');
  dialog.dataset.nativeScroll = '';
  dialog.innerHTML = `
    <div class="hello__card">
      <svg class="hello__art" aria-hidden="true"><use href="#fig-opener" /></svg>

      <div class="hello__top" style="--i: 0">
        <p class="hello__kicker">Get in touch · three blanks, thirty seconds</p>
        <button class="hello__btn" type="button" data-hello-close>
          Close
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" stroke-width="1.4" /></svg>
        </button>
      </div>

      <form class="hello__form" novalidate data-hello-form>
        <h2 class="hello__title" id="hello-t" style="--i: 1">Say h<span class="script">e</span>llo.</h2>

        <p class="hello__note" style="--i: 2">
          Hi Parth — I’m
          <input class="hello__field" name="name" type="text" autocomplete="name" placeholder="your name" aria-label="Your name" required />,
          and the best place to reach me is
          <input class="hello__field hello__field--email" name="email" type="email" autocomplete="email" placeholder="you@example.com" aria-label="Your email" required />.
        </p>

        <fieldset class="hello__purpose" style="--i: 3">
          <legend class="hello__note hello__note--legend">I’m getting in touch about</legend>
          <div class="hello__chips">
            ${PURPOSES.map(
              (p) => `<label class="hello__chip"><input type="radio" name="purpose" value="${p.value}" /><span>${p.label}</span></label>`,
            ).join('')}
          </div>
        </fieldset>

        <p class="hello__note hello__note--small" style="--i: 4">
          In a line, if you like:
          <input class="hello__field hello__field--wide" name="note" type="text" maxlength="500" placeholder="what’s on your mind (optional)" aria-label="A line about it (optional)" />
        </p>

        <!-- A field people never see. Bots fill in every field they find, so a
             note that arrives with this one filled is dropped without sending. -->
        <input class="hello__honey" name="_honey" type="text" tabindex="-1" autocomplete="off" aria-hidden="true" />

        <p class="hello__hint" role="status" aria-live="polite" data-hello-hint></p>
        <p class="hello__alt hello__fallback" hidden data-hello-fallback>
          <a class="hello__link" data-hello-mailto href="">Send it from your mail app instead</a>,
          or write to <span class="hello__addr" data-hello-addr></span>.
        </p>

        <div class="hello__actions" style="--i: 5">
          <button class="hello__send" type="submit" data-hello-submit>
            <span data-hello-submit-label>Send it</span>
            <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 9 9 3M4.2 3H9v4.8" fill="none" stroke="currentColor" stroke-width="1.3" /></svg>
          </button>
          <p class="hello__alt">Goes straight to my inbox.</p>
        </div>
      </form>

      <div class="hello__done" hidden data-hello-done>
        <h2 class="hello__title" data-hello-thanks></h2>
        <p class="hello__note" data-hello-reply></p>
        <div class="hello__actions">
          <button class="hello__send" type="button" data-hello-close>Done</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(dialog);

  const form = dialog.querySelector('[data-hello-form]');
  const hint = dialog.querySelector('[data-hello-hint]');
  const fallback = dialog.querySelector('[data-hello-fallback]');
  const mailtoLink = dialog.querySelector('[data-hello-mailto]');
  const submit = dialog.querySelector('[data-hello-submit]');
  const submitLabel = dialog.querySelector('[data-hello-submit-label]');
  const done = dialog.querySelector('[data-hello-done]');
  const thanks = dialog.querySelector('[data-hello-thanks]');
  const reply = dialog.querySelector('[data-hello-reply]');
  dialog.querySelector('[data-hello-addr]').textContent = address;

  let opener = null;
  let sending = false;

  // ------------------------------------------------------------ open, close

  function open(trigger) {
    opener = trigger;
    showForm();
    root.dataset.modalOpen = 'true';
    root.style.overflow = 'hidden';
    dialog.showModal();
    form.elements.name.focus();
  }

  function showForm() {
    form.hidden = false;
    done.hidden = true;
  }

  for (const trigger of triggers) {
    trigger.addEventListener('click', (event) => {
      // A modified click is someone asking for the plain link; let them have it.
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open(trigger);
    });
  }

  for (const button of dialog.querySelectorAll('[data-hello-close]')) {
    button.addEventListener('click', () => dialog.close());
  }

  // The card fills the dialog, so a click on the dialog element itself can
  // only have come from the backdrop.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  // One place for every exit: the buttons, the backdrop and Esc.
  dialog.addEventListener('close', () => {
    delete root.dataset.modalOpen;
    root.style.overflow = '';
    // A sent note is finished with; an unsent one is kept as a draft.
    if (!done.hidden) {
      form.reset();
      fallback.hidden = true;
      showForm();
    }
    opener?.focus({preventScroll: true});
  });

  // ------------------------------------------------------------- validation

  /** The first blank that still needs filling, with what to say about it. */
  function firstProblem() {
    const {name, email} = form.elements;
    if (!name.value.trim()) return {field: name, text: 'Every good note starts with a name.'};
    if (!email.value.trim() || !email.checkValidity()) {
      return {field: email, text: 'That email doesn’t look quite right — I’d like to be able to write back.'};
    }
    if (!form.querySelector('input[name="purpose"]:checked')) {
      return {field: form.querySelector('input[name="purpose"]'), text: 'Pick what it’s about — any of the four will do.'};
    }
    return null;
  }

  // Clear a blank's complaint as soon as it is being fixed.
  form.addEventListener('input', (event) => {
    event.target.removeAttribute('aria-invalid');
    if (!firstProblem()) hint.textContent = '';
  });

  // -------------------------------------------------------------- sending

  /** The note, read once from the form, in every shape it is sent in. */
  function compose() {
    const name = form.elements.name.value.trim();
    const email = form.elements.email.value.trim();
    const purpose = form.querySelector('input[name="purpose"]:checked').value;
    const note = form.elements.note.value.trim();
    const label = `${purpose[0].toUpperCase()}${purpose.slice(1)}`;
    const subject = `${label}, from ${name}`;

    // Mail clients expect CRLF line breaks in a mailto: body.
    const mailBody = ['Hi Parth,', '', note || `I’m getting in touch about ${purpose}.`, '', `— ${name}`, email].join('\r\n');

    return {
      name,
      email,
      mailto: `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(mailBody)}`,
      // What FormSubmit emails on. Plain fields become rows of the email;
      // the underscored ones are its settings.
      payload: {
        name,
        email,
        about: label,
        message: note || '(no note)',
        _subject: `Portfolio · ${subject}`,
        _replyto: email, // so pressing Reply answers the visitor
        _template: 'table',
        _captcha: 'false', // a captcha cannot be shown to a background request
        _url: window.location.href,
      },
    };
  }

  /**
   * Hand the note to FormSubmit. It answers {success: "true"} once the address
   * is activated. Before that it holds the note and emails the activation link,
   * answering with a message about activation: the note is not lost, so that
   * counts as sent too.
   */
  async function deliver(payload) {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Accept: 'application/json'},
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => ({}));
    const accepted = String(result.success) === 'true' || /activat/i.test(String(result.message || ''));
    if (!response.ok || !accepted) throw new Error(result.message || `HTTP ${response.status}`);
  }

  function setSending(on) {
    sending = on;
    submit.disabled = on;
    form.setAttribute('aria-busy', String(on));
    submitLabel.textContent = on ? 'Sending…' : 'Send it';
  }

  function showDone(note) {
    thanks.textContent = `Thanks, ${note.name.split(/\s+/)[0]}.`;
    reply.textContent = `It’s on its way to my inbox. I’ll write back to ${note.email}.`;
    form.hidden = true;
    done.hidden = false;
    done.querySelector('.hello__send').focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending) return;

    for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
    fallback.hidden = true;
    const problem = firstProblem();
    if (problem) {
      problem.field.setAttribute('aria-invalid', 'true');
      hint.textContent = problem.text;
      problem.field.focus();
      return;
    }

    hint.textContent = '';
    const note = compose();

    // Only a bot fills the hidden field. Let it think it worked.
    if (form.elements._honey.value) {
      showDone(note);
      return;
    }

    setSending(true);
    try {
      await deliver(note.payload);
      showDone(note);
    } catch {
      // Keep everything they wrote, and give them another way to send it.
      hint.textContent = 'That didn’t go through — the connection may have dropped.';
      mailtoLink.href = note.mailto;
      fallback.hidden = false;
    } finally {
      setSending(false);
    }
  });
})();
