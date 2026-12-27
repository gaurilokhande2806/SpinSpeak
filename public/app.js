const $ = s => document.querySelector(s);
const SPEAK = 60, RESEARCH = 600;
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

let mode = 'cuff', category = 'All', topic = '';
let timer = null, session = 0, rec = null, stream = null, audioCtx = null, wav = null, busy = false;
const bags = {};

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const msg = t => $('#msg').textContent = t;
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pool = () => mode === 'research' ? RESEARCH_TOPICS : category === 'All' ? Object.values(TOPICS).flat() : TOPICS[category];

// Shuffle bag: every topic appears once before any repeats.
function draw() {
  const key = mode === 'research' ? 'research' : category;
  if (!bags[key]?.length) bags[key] = shuffle([...pool()]);
  if (bags[key].at(-1) === topic) bags[key].unshift(bags[key].pop());
  return bags[key].pop();
}

function reset() {
  session++; // invalidates any pending permission request or AI reply
  clearInterval(timer);
  release();
  busy = false; wav = null;
  ['#research', '#speak', '#after'].forEach(s => $(s).hidden = true);
  $('#feedback').replaceChildren();
  $('#pick').hidden = false;
  $('#spin').disabled = false;
  document.querySelectorAll('#chips button').forEach(b => b.disabled = false);
  msg('');
}

function setMode(m) {
  reset();
  mode = m; topic = '';
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('#stage').hidden = m === 'history';
  $('#history').hidden = m !== 'history';
  if (m === 'history') return renderHistory();
  const research = m === 'research';
  $('#headline').textContent = research ? 'Dig in. Then deliver.' : 'Spin it. Say it.';
  $('#sub').textContent = research ? '10 minutes to research, then 1 minute to speak without stopping.' : 'A random topic, one minute, honest AI feedback.';
  $('#chips').hidden = research;
  $('#strip').style.transform = '';
  $('#strip').replaceChildren(el('div', 'slot', 'Press spin to get your topic'));
  $('#go').hidden = true;
}

function spin() {
  reset();
  topic = draw();
  const names = [...Array(18)].map(() => pool()[Math.random() * pool().length | 0]);
  names.push(topic);
  const strip = $('#strip');
  strip.style.transition = 'none';
  strip.style.transform = 'translateY(0)';
  strip.replaceChildren(...names.map(n => el('div', 'slot', n)));
  strip.offsetHeight; // restart the animation
  strip.style.transition = 'transform 2.4s cubic-bezier(.12,.7,.1,1)';
  strip.style.transform = `translateY(-${(names.length - 1) * strip.firstChild.offsetHeight}px)`;
  $('#spin').disabled = true;
  $('#go').hidden = true;
  const id = session;
  setTimeout(() => {
    if (id !== session) return;
    $('#spin').disabled = false;
    $('#spin').textContent = 'Spin again';
    $('#go').hidden = false;
    $('#go').textContent = mode === 'research' ? 'Start 10 min research' : 'Start speaking';
  }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : 2450);
}

// Uses the wall clock so the timer stays right even if you switch tabs to research.
function countdown(seconds, onTick, onEnd) {
  clearInterval(timer);
  const end = Date.now() + seconds * 1000;
  const tick = () => {
    const left = Math.max(0, (end - Date.now()) / 1000);
    onTick(left);
    if (!left) { clearInterval(timer); onEnd(); }
  };
  timer = setInterval(tick, 200);
  tick();
}

function startResearch() {
  $('#pick').hidden = true;
  $('#research').hidden = false;
  $('#notes').value = '';
  $('#search').href = 'https://www.google.com/search?q=' + encodeURIComponent(topic);
  $('#wiki').href = 'https://en.wikipedia.org/w/index.php?search=' + encodeURIComponent(topic);
  countdown(RESEARCH, left => {
    const s = Math.ceil(left);
    $('#rclock').textContent = `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`;
  }, () => { msg('Research time is over.'); startSpeaking(); });
}

function release() {
  if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); }
  stream?.getTracks().forEach(t => t.stop());
  audioCtx?.close();
  rec = stream = audioCtx = null;
}

async function startSpeaking() {
  if (busy) return;
  clearInterval(timer);
  busy = true;
  const id = ++session;
  ['#pick', '#research', '#after'].forEach(s => $(s).hidden = true);
  document.querySelectorAll('#chips button').forEach(b => b.disabled = true);
  $('#feedback').replaceChildren();
  $('#speak').hidden = false;
  $('#stop').hidden = true;
  $('#sclock').textContent = SPEAK;
  $('#state').textContent = 'allow mic';
  $('#ring').style.setProperty('--p', 0);
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (id !== session) return s.getTracks().forEach(t => t.stop());
    stream = s;
  } catch {
    if (id !== session) return;
    reset(); $('#go').hidden = false;
    return msg('Microphone blocked or missing. Allow it in your browser settings, then try again.');
  }
  audioCtx = new AudioContext();
  const analyser = audioCtx.createAnalyser();
  audioCtx.createMediaStreamSource(stream).connect(analyser);
  const data = new Uint8Array(analyser.fftSize);
  const meter = () => {
    if (id !== session || !audioCtx) return;
    analyser.getByteTimeDomainData(data);
    $('#level').style.width = Math.min(100, Math.max(...data.map(v => Math.abs(v - 128)))) + '%';
    requestAnimationFrame(meter);
  };

  // 3-2-1, then record
  $('#state').textContent = 'get ready';
  countdown(3, left => $('#sclock').textContent = Math.ceil(left) || 'Go', () => {
    const chunks = [];
    rec = new MediaRecorder(stream);
    rec.ondataavailable = e => chunks.push(e.data);
    rec.onstop = () => finish(new Blob(chunks, { type: chunks[0]?.type }), id);
    rec.start();
    meter();
    $('#stop').hidden = false;
    $('#state').textContent = 'speak now';
    countdown(SPEAK, left => {
      $('#sclock').textContent = Math.ceil(left);
      $('#ring').style.setProperty('--p', (1 - left / SPEAK) * 100);
    }, stopSpeaking);
  });
}

function stopSpeaking() {
  clearInterval(timer);
  $('#stop').hidden = true;
  if (rec?.state === 'recording') rec.stop();
}

// Convert whatever the browser recorded into 16 kHz mono WAV, which Gemini accepts.
async function toWav(blob) {
  const ac = new AudioContext();
  const input = await ac.decodeAudioData(await blob.arrayBuffer());
  ac.close();
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.ceil(Math.min(input.duration, 75) * rate), rate);
  const src = off.createBufferSource();
  src.buffer = input; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); view.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  str(36, 'data'); view.setUint32(40, pcm.length * 2, true);
  let peak = 0;
  pcm.forEach((v, i) => {
    peak = Math.max(peak, Math.abs(v));
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true);
  });
  return { blob: new Blob([view], { type: 'audio/wav' }), seconds: input.duration, peak };
}

async function finish(blob, id) {
  release();
  $('#speak').hidden = true;
  msg('Preparing your recording…');
  let out;
  try { out = await toWav(blob); } catch { out = null; }
  if (id !== session) return;
  busy = false;
  $('#pick').hidden = false;
  $('#go').hidden = false;
  $('#go').textContent = 'Speak again';
  document.querySelectorAll('#chips button').forEach(b => b.disabled = false);
  if (!out) return msg('Could not read the recording. Please try again in Chrome or Edge.');
  wav = out;
  $('#go').hidden = true;
  $('#after').hidden = false;
  URL.revokeObjectURL($('#playback').src);
  $('#playback').src = URL.createObjectURL(wav.blob);
  if (wav.seconds < 3 || wav.peak < 0.02) {
    $('#retry').hidden = true;
    return msg('I could barely hear anything. Check your microphone and speak again.');
  }
  analyse();
}

const base64 = blob => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.split(',')[1]);
  r.onerror = no;
  r.readAsDataURL(blob);
});

async function analyse() {
  const id = session, current = wav;
  $('#retry').hidden = true;
  msg('Your coach is listening… this can take up to a minute.');
  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio: await base64(current.blob), topic, mode })
    });
    const data = await res.json().catch(() => ({}));
    if (id !== session) return;
    if (!res.ok) throw new Error(data.error || `Server error (${res.status}).`);
    if (!data.heard_speech) return msg('The coach heard no clear speech. Try again closer to the mic.');
    msg('');
    render(data, current.seconds);
  } catch (e) {
    if (id !== session) return;
    msg(e.message);
    $('#retry').hidden = false;
  }
}

function card(title, cls = '') {
  const c = el('div', 'card fb ' + cls);
  c.append(el('h3', '', title));
  $('#feedback').append(c);
  return c;
}
function bullets(title, items, cls) {
  if (!items?.length) return;
  const ul = el('ul');
  ul.append(...items.map(i => el('li', '', i)));
  card(title, cls).append(ul);
}

function render(d, seconds) {
  const words = (d.transcript.match(/\S+/g) || []).length;
  const wpm = Math.round(words / seconds * 60);
  const top = card('Your result');
  top.append(el('div', 'score', d.score + '/100'), el('p', '', d.summary));
  top.append(el('span', 'tag', `${Math.round(seconds)} of ${SPEAK} seconds`));
  top.append(el('span', 'tag', `${wpm} words/min ${wpm < 110 ? '(slow)' : wpm > 170 ? '(fast)' : '(good pace)'}`));
  (d.filler_words || []).forEach(f => top.append(el('span', 'tag', `"${f.word}" × ${f.count}`)));
  const bars = el('div', 'bars');
  Object.entries(d.scores).forEach(([k, v]) => {
    const track = el('i'), fill = el('b');
    fill.style.width = v * 10 + '%';
    track.append(fill);
    bars.append(el('span', '', k), track, el('span', '', v + '/10'));
  });
  top.append(bars);
  bullets('What you did well', d.did_well, 'good');
  if (d.mistakes?.length) {
    const c = card('Mistakes and fixes', 'bad');
    d.mistakes.forEach(m => {
      const f = el('div', 'fix');
      f.append(el('s', '', m.said), el('div', '', '→ ' + m.better), el('small', '', m.why));
      c.append(f);
    });
  }
  bullets('Avoid next time', d.avoid, 'bad');
  bullets('How to improve', d.improve);
  if (d.better_opening) card('A stronger opening').append(el('p', '', d.better_opening));
  card('What the coach heard').append(el('p', '', d.transcript));

  const history = store.get('history', []);
  history.unshift({ date: new Date().toISOString(), topic, mode, score: d.score, tip: d.improve?.[0] || '' });
  store.set('history', history.slice(0, 50));
}

function renderHistory() {
  const box = $('#history'), history = store.get('history', []);
  box.replaceChildren(el('h1', '', 'My progress'));
  if (!history.length) return box.append(el('p', '', 'No talks yet. Spin your first topic!'));
  const days = new Set(history.map(h => new Date(h.date).toDateString()));
  let streak = 0;
  const day = new Date();
  if (!days.has(day.toDateString())) day.setDate(day.getDate() - 1);
  while (days.has(day.toDateString())) { streak++; day.setDate(day.getDate() - 1); }
  const avg = Math.round(history.reduce((a, h) => a + h.score, 0) / history.length);
  box.append(el('p', '', `${history.length} talks · average ${avg}/100 · ${streak}-day streak`));
  history.forEach(h => {
    const c = el('div', 'card fb');
    c.append(el('h3', '', `${h.score}/100 — ${h.topic}`), el('div', '', `${new Date(h.date).toLocaleDateString()} · ${h.mode === 'research' ? 'Deep Research' : 'Off the Cuff'}`), el('p', '', h.tip));
    box.append(c);
  });
}

['All', ...Object.keys(TOPICS)].forEach(name => {
  const b = el('button', name === 'All' ? 'on' : '', name);
  b.onclick = () => {
    category = name;
    document.querySelectorAll('#chips button').forEach(x => x.classList.toggle('on', x === b));
    spin();
  };
  $('#chips').append(b);
});
document.querySelectorAll('nav button').forEach(b => b.onclick = () => setMode(b.dataset.mode));
$('#spin').onclick = spin;
$('#go').onclick = () => mode === 'research' && !wav ? startResearch() : startSpeaking();
$('#ready').onclick = startSpeaking;
$('#again').onclick = startSpeaking;
$('#stop').onclick = stopSpeaking;
$('#retry').onclick = analyse;
$('#cancel').onclick = () => { reset(); $('#go').hidden = false; };
setMode('cuff');
