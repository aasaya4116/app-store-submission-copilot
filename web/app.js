;(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const ui = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const icon = id => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#' + id);
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
  };
  const statusNames = { block: 'Blockers', verify: 'To verify', pass: 'Passed' };
  const fileNames = { notes: 'reviewer-notes', testPlan: 'test-plan', reply: 'review-reply' };
  const replyOption = $('draft-kind').querySelector('[value="reply"]');
  const limit = 128 * 1024;
  let data = {};
  let sections, report;
  let step = 0;
  let filter, expanded = false, dirty = false, noticeTimer;

  function notify(message) {
    clearTimeout(noticeTimer);
    $('notice').textContent = message;
    noticeTimer = setTimeout(() => { $('notice').textContent = ''; }, 4500);
  }

  function focusAt(element, container = element) {
    element.focus({ preventScroll: true });
    container.scrollIntoView({ block: 'start' });
  }

  function goTo(index, fieldId) {
    step = index;
    drawProgress();
    drawForm();
    const field = fieldId && $('answer-' + fieldId);
    if (field) focusAt(field, field.parentElement);
    else focusAt($('form-title'), document.querySelector('.questions'));
  }

  function drawProgress() {
    const all = sections.flatMap(section => section.fields);
    const answered = field => Boolean(data[field.id]?.trim());
    const count = all.filter(answered).length;
    const label = count + ' / ' + all.length;
    if ($('fraction').textContent !== label) $('fraction').textContent = label;
    $('progress').max = Math.max(1, all.length);
    $('progress').value = count;
    $('step-list').replaceChildren();
    $('jump').replaceChildren();
    sections.forEach((section, index) => {
      const number = index + 1;
      const button = ui('button');
      button.type = 'button';
      const marker = ui('span', '', 'step-index');
      const group = report.checks.filter(check => check.section === section.id);
      if (group.some(check => check.status === 'block')) {
        marker.dataset.status = 'block';
        marker.append('!', ui('span', 'Contains blockers', 'sr'));
      } else if (group.length && group.every(check => check.status === 'pass')) {
        marker.append(icon('check'), ui('span', 'Passed', 'sr'));
      } else marker.textContent = number;
      button.append(marker, section.title);
      if (step === index) button.setAttribute('aria-current', 'step');
      button.addEventListener('click', () => goTo(index));
      $('step-list').append(button);
      $('jump').add(new Option(number + '. ' + section.title, index, false, index === step));
    });
  }

  function makeField(field, prefix = '', onEdit) {
    const item = ui('div', '', 'field');
    if (['version', 'build'].includes(field.id)) item.classList.add('half');
    const label = ui('label', field.label);
    const control = ui(field.type === 'text' ? 'input' : field.type);
    control.id = label.htmlFor = prefix + 'answer-' + field.id;
    control.name = field.id;
    control.autocomplete = 'off';
    if (field.type === 'select') {
      control.add(new Option('Choose an answer', ''));
      field.options.forEach(([value, title]) => control.add(new Option(title, value)));
    } else {
      control.maxLength = field.type === 'textarea' ? 1500 : 500;
      control.placeholder = field.placeholder || '';
    }
    control.value = data[field.id] || '';
    item.append(label, control);
    if (field.help) {
      const hint = ui('p', field.help);
      hint.id = prefix + 'help-' + field.id;
      item.append(hint);
    }
    const problem = ui('p', '', 'problem');
    problem.id = prefix + 'problem-' + field.id;
    problem.hidden = true;
    item.append(problem);
    control.setAttribute('aria-describedby', [field.help && prefix + 'help-' + field.id, problem.id].filter(Boolean).join(' '));
    control.addEventListener(field.type === 'select' ? 'change' : 'input', () => {
      // Conditional questions may change. Keep the active input and caret
      // untouched for ordinary keystrokes.
      const oldFields = sections[step].fields.map(f => f.id).join(',');
      update({ [field.id]: control.value });
      if (onEdit) return onEdit();
      if (oldFields !== sections[step].fields.map(f => f.id).join(',')) {
        drawForm();
        ($(control.id) || $('form-title')).focus({ preventScroll: true });
      }
    });
    return item;
  }

  // Keep problems visible beside the answer, including on small screens
  // where the live checks are below the form.
  function drawProblems(prefix = '') {
    for (const check of report.checks) {
      const control = $(prefix + 'answer-' + check.field);
      if (!control) continue;
      const problem = $(prefix + 'problem-' + check.field);
      const hint = $(prefix + 'help-' + check.field);
      const blocked = check.status === 'block';
      control.setAttribute('aria-invalid', String(blocked));
      if (hint) hint.hidden = blocked && hint.textContent === check.detail;
      problem.hidden = !blocked;
      problem.textContent = blocked ? check.detail : '';
    }
  }

  function drawForm() {
    const section = sections[step];
    $('step-number').textContent = 'Step ' + (step + 1) + ' of ' + sections.length;
    $('form-title').textContent = section.title;
    $('description').textContent = section.description;
    $('fields').replaceChildren(...section.fields.map(f => makeField(f)));
    drawProblems();
    $('prev').hidden = step === 0;
    $('next-step').querySelector('span').textContent = step === sections.length - 1 ? 'View drafts' : 'Continue';
  }

  function finding(check, open) {
    const item = ui('details');
    item.open = open;
    item.dataset.status = check.status;
    const heading = ui('summary', check.title);
    heading.append(icon('down'));
    const actions = ui('div', '', 'finding-actions');
    const target = sections.findIndex(s => s.id === check.section);
    if (target !== -1) {
      const edit = ui('button', 'Go to question');
      edit.type = 'button';
      edit.append(icon('next'));
      edit.addEventListener('click', () => goTo(target, check.field));
      actions.append(edit);
    }
    if (check.source?.startsWith('https://developer.apple.com/')) {
      const reference = ui('a', check.reference || 'Apple guidance');
      reference.href = check.source;
      reference.target = '_blank';
      reference.rel = 'noopener noreferrer';
      reference.append(icon('arrow'));
      actions.append(reference);
    }
    item.append(heading, ui('p', check.detail), actions);
    return item;
  }

  function drawChecks() {
    const counts = { block: 0, verify: 0, pass: 0 };
    for (const check of report.checks) counts[check.status]++;
    const statuses = Object.keys(counts);
    const selected = counts[filter] ? filter : statuses.find(key => counts[key]);
    const summary = statuses.map(key => statusNames[key] + ' ' + counts[key]).join(', ');
    if ($('summary').textContent !== summary) $('summary').textContent = summary;
    $('counts').replaceChildren(...statuses.map(key => {
      const button = ui('button');
      button.dataset.status = key;
      button.type = 'button';
      button.disabled = counts[key] === 0;
      button.setAttribute('aria-pressed', String(key === selected));
      button.append(ui('strong', String(counts[key])), statusNames[key]);
      button.addEventListener('click', () => {
        filter = key;
        expanded = false;
        drawChecks();
        $('counts').querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      });
      return button;
    }));
    const matching = report.checks.filter(check => check.status === selected);
    const visible = expanded ? matching : matching.slice(0, 4);
    $('findings').replaceChildren(...visible.map((check, i) => finding(check, i === 0)));
    $('expand').hidden = matching.length <= 4;
    $('expand').textContent = expanded ? 'Show fewer' : 'Show all ' + matching.length;
  }

  function showView(drafts, move = false) {
    $('drafts').hidden = !drafts;
    $('checks').hidden = drafts;
    $('checks-button').setAttribute('aria-pressed', String(!drafts));
    $('drafts-button').setAttribute('aria-pressed', String(drafts));
    if (move) focusAt($(drafts ? 'drafts-button' : 'checks-button'), $('results'));
  }

  function drawDocument() {
    if (report.reply) {
      if (!replyOption.isConnected) $('draft-kind').add(replyOption);
    } else {
      if ($('draft-kind').value === 'reply') $('draft-kind').value = 'notes';
      replyOption.remove();
    }
    const text = report[$('draft-kind').value];
    $('document').textContent = text || 'Answer the questions to start a draft.';
    $('copy-draft').disabled = $('save-draft').disabled = !text;
  }

  function update(changes) {
    dirty = true;
    if (['version', 'build'].some(id => data[id] && Object.hasOwn(changes, id) && changes[id] !== data[id])) {
      // A prior approval or successful run cannot be carried to a new binary.
      const previous = ['reviewState', 'testedBuild', 'smoke', 'guestTest', 'demoTest', 'deleteTest', 'resolved'];
      if (previous.some(id => data[id])) notify('Candidate changed. Reconfirm the review status and device tests for this build.');
      for (const id of previous) delete data[id];
    }
    for (const [field, value] of Object.entries(changes)) {
      if (value) data[field] = value;
      else delete data[field];
    }
    refresh();
  }

  function refresh() {
    sections = ReviewKit.sections(data);
    report = ReviewKit.audit(data);
    drawProgress();
    drawProblems();
    drawChecks();
    drawDocument();
    tools.context();
  }

  // No persistence. Replacement requires consent after any unsaved edit.
  function replace(dataToLoad, example = false) {
    const dialog = document.querySelector('dialog');
    const apply = () => {
      data = { ...dataToLoad };
      dirty = expanded = false;
      filter = undefined;
      step = 0;
      $('sample-badge').hidden = !example;
      $('example').querySelector('span').textContent = example ? 'Reset example' : 'Try an example';
      $('draft-kind').value = 'notes';
      tools.reset();
      refresh();
      tools.open('guide');
      showView(false);
      focusAt($('guide-body'), document.querySelector('main'));
      notify(example ? 'Example loaded. Choose New for a blank review.' : Object.keys(data).length ? 'Answers imported.' : 'New review started.');
    };
    if (!dirty && !tools.hasFiles()) return apply();
    dialog.returnValue = '';
    dialog.addEventListener('close', () => {
      if (dialog.returnValue === 'replace') apply();
    }, { once: true });
    dialog.showModal();
  }

  function download(text, filename, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = ui('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  $('new').addEventListener('click', () => replace({}));
  $('example').addEventListener('click', () => replace(ReviewKit.example, true));
  $('import').addEventListener('click', () => $('picker').click());
  $('picker').addEventListener('change', async () => {
    const [file] = $('picker').files;
    $('picker').value = '';
    if (!file) return;
    if (file.size > limit) return notify('Choose a JSON file no larger than 128 KiB.');
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      return notify('Could not read the JSON file. Your answers are unchanged.');
    }
    try {
      replace(ReviewKit.parse(parsed));
    } catch (error) {
      notify(error.message);
    }
  });
  $('export').addEventListener('click', () => {
    try {
      const visible = [...sections.flatMap(section => section.fields.map(f => f.id)), ...ReviewKit.extras.map(f => f.id)];
      const answers = Object.fromEntries(visible.filter(id => data[id]).map(id => [id, data[id]]));
      const text = JSON.stringify(ReviewKit.parse(answers), null, 2) + '\n';
      download(text, 'review-answers.json', 'application/json');
      dirty = false;
      notify('Save the JSON to resume. Feedback, screenshots and imported Apple reports are excluded.');
    } catch (error) {
      notify(error.message);
    }
  });
  $('fields').addEventListener('submit', event => event.preventDefault());
  $('jump').addEventListener('change', event => goTo(Number(event.target.value)));
  $('prev').addEventListener('click', () => goTo(step - 1));
  $('next-step').addEventListener('click', () => {
    if (step < sections.length - 1) goTo(step + 1);
    else showView(true, true);
  });
  $('jump-results').addEventListener('click', () => showView(false, true));
  $('back-to-form').addEventListener('click', () => goTo(step));
  $('expand').addEventListener('click', () => {
    expanded = !expanded;
    drawChecks();
    if (!expanded) showView(false, true);
  });
  $('checks-button').addEventListener('click', () => showView(false));
  $('drafts-button').addEventListener('click', () => showView(true));
  $('draft-kind').addEventListener('change', () => {
    drawDocument();
    $('document').scrollTop = 0;
  });
  $('save-draft').addEventListener('click', () => {
    const key = $('draft-kind').value;
    download(report[key], fileNames[key] + '.txt', 'text/plain;charset=utf-8');
  });
  $('copy-draft').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('document').textContent);
      notify('Draft copied.');
    } catch {
      const selection = window.getSelection();
      selection.selectAllChildren($('document'));
      notify('Draft selected. Use Copy on your device.');
    }
  });

  const tools = mountTools({
    $, ui, icon, notify, makeField, drawForm, drawProblems, download, update, goTo, focusAt,
    current: () => ({ data, sections, report }),
    showDrafts() {
      $('draft-kind').value = report.reply ? 'reply' : 'notes';
      drawDocument();
      showView(true, true);
    }
  });
  refresh();
  tools.open('guide');
})();
