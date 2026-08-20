/*
 * Embeddable AI chat widget — single-file, zero-dependency, zero-build.
 *
 * Embed on any site with:
 *   <script src="https://yourdomain.com/widget.js" data-agent-id="pk_live_..." async></script>
 *
 * It reads its own <script> tag's data-agent-id, derives the backend URL from
 * the script's own src, injects a floating chat bubble, and streams replies
 * from POST /api/chat over Server-Sent Events.
 */
(function () {
  'use strict';

  // --- Resolve config from our own <script> tag -----------------------------
  // document.currentScript is only valid while this script first executes, so
  // capture it immediately.
  var scriptEl =
    document.currentScript ||
    (function () {
      var s = document.getElementsByTagName('script');
      return s[s.length - 1];
    })();

  var agentPublicKey = scriptEl && scriptEl.getAttribute('data-agent-id');
  if (!agentPublicKey) {
    console.error('[AI widget] Missing data-agent-id on the embed <script> tag.');
    return;
  }

  // The API lives on the same origin that served this script.
  var apiBase = new URL(scriptEl.src, window.location.href).origin;
  var chatUrl = apiBase + '/api/chat';

  // --- Session id (persisted per agent in localStorage) ---------------------
  var STORAGE_KEY = 'ai_widget_session_' + agentPublicKey;
  var sessionId;
  try {
    sessionId = window.localStorage.getItem(STORAGE_KEY);
    if (!sessionId) {
      sessionId = generateId();
      window.localStorage.setItem(STORAGE_KEY, sessionId);
    }
  } catch (e) {
    // localStorage may be blocked; fall back to an in-memory id.
    sessionId = generateId();
  }

  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'sess-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  }

  // --- Styles (scoped by the aiw- prefix, high z-index) ---------------------
  var COLOR = '#4f46e5';
  var css =
    '.aiw-root{position:fixed;bottom:20px;right:20px;z-index:2147483000;' +
    'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}' +
    '.aiw-bubble{width:60px;height:60px;border-radius:50%;background:' + COLOR + ';' +
    'box-shadow:0 6px 20px rgba(0,0,0,.25);cursor:pointer;display:flex;align-items:center;' +
    'justify-content:center;transition:transform .15s ease;border:none}' +
    '.aiw-bubble:hover{transform:scale(1.06)}' +
    '.aiw-bubble svg{width:28px;height:28px;fill:#fff}' +
    '.aiw-panel{position:absolute;bottom:76px;right:0;width:370px;max-width:calc(100vw - 40px);' +
    'height:520px;max-height:calc(100vh - 120px);background:#fff;border-radius:16px;' +
    'box-shadow:0 12px 40px rgba(0,0,0,.28);display:none;flex-direction:column;overflow:hidden}' +
    '.aiw-open .aiw-panel{display:flex}' +
    '.aiw-open .aiw-bubble{transform:scale(0)}' +
    '.aiw-header{background:' + COLOR + ';color:#fff;padding:16px 18px;font-weight:600;font-size:15px;' +
    'display:flex;align-items:center;justify-content:space-between}' +
    '.aiw-close{background:none;border:none;color:#fff;cursor:pointer;font-size:20px;line-height:1;padding:0 4px}' +
    '.aiw-msgs{flex:1;overflow-y:auto;padding:16px;background:#f7f7f8;display:flex;flex-direction:column;gap:10px}' +
    '.aiw-msg{max-width:82%;padding:10px 13px;border-radius:14px;font-size:14px;line-height:1.45;' +
    'white-space:pre-wrap;word-wrap:break-word}' +
    '.aiw-msg.user{align-self:flex-end;background:' + COLOR + ';color:#fff;border-bottom-right-radius:4px}' +
    '.aiw-msg.bot{align-self:flex-start;background:#fff;color:#1f2330;border:1px solid #e6e6ea;' +
    'border-bottom-left-radius:4px}' +
    '.aiw-msg.error{align-self:flex-start;background:#fdecec;color:#b42318;border:1px solid #f6c9c6}' +
    '.aiw-dots{display:inline-flex;gap:4px;align-items:center}' +
    '.aiw-dots span{width:6px;height:6px;border-radius:50%;background:#9aa0ac;animation:aiw-blink 1.2s infinite}' +
    '.aiw-dots span:nth-child(2){animation-delay:.2s}.aiw-dots span:nth-child(3){animation-delay:.4s}' +
    '@keyframes aiw-blink{0%,60%,100%{opacity:.3}30%{opacity:1}}' +
    '.aiw-input{display:flex;border-top:1px solid #ececf0;padding:10px;gap:8px;background:#fff}' +
    '.aiw-input textarea{flex:1;resize:none;border:1px solid #d9d9e0;border-radius:10px;padding:9px 11px;' +
    'font-size:14px;font-family:inherit;max-height:96px;outline:none}' +
    '.aiw-input textarea:focus{border-color:' + COLOR + '}' +
    '.aiw-send{background:' + COLOR + ';border:none;color:#fff;border-radius:10px;width:40px;cursor:pointer;' +
    'display:flex;align-items:center;justify-content:center}' +
    '.aiw-send:disabled{opacity:.5;cursor:default}' +
    '.aiw-send svg{width:18px;height:18px;fill:#fff}' +
    '.aiw-foot{text-align:center;font-size:11px;color:#9aa0ac;padding:6px}';

  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  // --- DOM ------------------------------------------------------------------
  var root = document.createElement('div');
  root.className = 'aiw-root';
  root.innerHTML =
    '<div class="aiw-panel" role="dialog" aria-label="Chat">' +
    '<div class="aiw-header"><span>Chat with us</span>' +
    '<button class="aiw-close" aria-label="Close">&times;</button></div>' +
    '<div class="aiw-msgs"></div>' +
    '<div class="aiw-input">' +
    '<textarea rows="1" placeholder="Type a message..." aria-label="Message"></textarea>' +
    '<button class="aiw-send" aria-label="Send">' +
    '<svg viewBox="0 0 24 24"><path d="M2 21l21-9L2 3v7l15 2-15 2v7z"/></svg></button>' +
    '</div>' +
    '<div class="aiw-foot">Powered by AI</div>' +
    '</div>' +
    '<button class="aiw-bubble" aria-label="Open chat">' +
    '<svg viewBox="0 0 24 24"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/></svg>' +
    '</button>';
  document.body.appendChild(root);

  var panelMsgs = root.querySelector('.aiw-msgs');
  var textarea = root.querySelector('textarea');
  var sendBtn = root.querySelector('.aiw-send');
  var bubbleBtn = root.querySelector('.aiw-bubble');
  var closeBtn = root.querySelector('.aiw-close');

  var greeted = false;
  var streaming = false;

  // --- Open / close ---------------------------------------------------------
  function open() {
    root.classList.add('aiw-open');
    if (!greeted) {
      addMessage('bot', 'Hi! 👋 How can I help you today?');
      greeted = true;
    }
    setTimeout(function () { textarea.focus(); }, 50);
  }
  function close() {
    root.classList.remove('aiw-open');
  }
  bubbleBtn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);

  // --- Messages -------------------------------------------------------------
  function addMessage(kind, text) {
    var el = document.createElement('div');
    el.className = 'aiw-msg ' + kind;
    el.textContent = text || '';
    panelMsgs.appendChild(el);
    scrollDown();
    return el;
  }

  function addTyping() {
    var el = document.createElement('div');
    el.className = 'aiw-msg bot';
    el.innerHTML = '<span class="aiw-dots"><span></span><span></span><span></span></span>';
    panelMsgs.appendChild(el);
    scrollDown();
    return el;
  }

  function scrollDown() {
    panelMsgs.scrollTop = panelMsgs.scrollHeight;
  }

  // --- Send + stream --------------------------------------------------------
  function send() {
    var text = textarea.value.trim();
    if (!text || streaming) return;

    addMessage('user', text);
    textarea.value = '';
    autoGrow();

    streaming = true;
    sendBtn.disabled = true;

    var botEl = addTyping();
    var firstChunk = true;

    streamReply(text, {
      onDelta: function (chunk) {
        if (firstChunk) {
          botEl.textContent = ''; // clear the typing dots
          firstChunk = false;
        }
        botEl.textContent += chunk;
        scrollDown();
      },
      onError: function (msg) {
        botEl.className = 'aiw-msg error';
        botEl.textContent = msg || 'Something went wrong. Please try again.';
        scrollDown();
      },
      onDone: function () {
        if (firstChunk) {
          // Stream ended with no text at all.
          botEl.textContent = '(no response)';
        }
      },
      onFinally: function () {
        streaming = false;
        sendBtn.disabled = false;
        textarea.focus();
      },
    });
  }

  function streamReply(message, cb) {
    fetch(chatUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentPublicKey: agentPublicKey,
        sessionId: sessionId,
        message: message,
      }),
    })
      .then(function (resp) {
        // Pre-stream errors (validation, rate limit, limit reached) arrive as JSON.
        if (!resp.ok) {
          return resp
            .json()
            .catch(function () { return {}; })
            .then(function (j) {
              cb.onError(j.error || 'Request failed (' + resp.status + ').');
              cb.onFinally();
            });
        }
        if (!resp.body || !resp.body.getReader) {
          cb.onError('Streaming is not supported in this browser.');
          cb.onFinally();
          return;
        }
        return readStream(resp.body.getReader(), cb);
      })
      .catch(function () {
        cb.onError('Could not reach the assistant. Please try again.');
        cb.onFinally();
      });
  }

  function readStream(reader, cb) {
    var decoder = new TextDecoder();
    var buffer = '';
    var done = false;

    function finish() {
      if (done) return;
      done = true;
      cb.onDone();
      cb.onFinally();
    }

    function pump() {
      return reader.read().then(function (res) {
        if (res.done) {
          finish();
          return;
        }
        buffer += decoder.decode(res.value, { stream: true });

        var idx;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          var frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          handleFrame(frame, cb, finish);
        }
        return pump();
      });
    }

    return pump().catch(function () {
      cb.onError('The connection was interrupted.');
      cb.onFinally();
      done = true;
    });
  }

  function handleFrame(frame, cb, finish) {
    // A frame is one or more lines; we only care about `data:` payloads.
    var lines = frame.split('\n');
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (line.indexOf('data:') !== 0) continue;
      var payload = line.slice(5).trim();
      if (!payload) continue;
      var evt;
      try {
        evt = JSON.parse(payload);
      } catch (e) {
        continue;
      }
      if (evt.type === 'delta') {
        cb.onDelta(evt.text || '');
      } else if (evt.type === 'error') {
        cb.onError(evt.message);
        finish();
      } else if (evt.type === 'done') {
        finish();
      }
    }
  }

  // --- Input behaviour ------------------------------------------------------
  function autoGrow() {
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 96) + 'px';
  }
  textarea.addEventListener('input', autoGrow);
  textarea.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  });
  sendBtn.addEventListener('click', send);
})();
