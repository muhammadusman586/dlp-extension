(function () {
  'use strict';

  var WORKER_URL = 'https://dlp-risk-evaluator.muhammad-usman-ramza.workers.dev';
  var currentHost = null;
  var dismissTimer = null;

  function measureInputCaret(el) {
    var isInput = el.tagName === 'INPUT';
    var pos = el.selectionStart;
    if (pos == null) pos = el.value.length;

    var computed = window.getComputedStyle(el);
    var mirror = document.createElement('div');
    var props = [
      'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing',
      'wordSpacing', 'textTransform', 'paddingTop', 'paddingRight',
      'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth',
      'borderBottomWidth', 'borderLeftWidth', 'boxSizing',
    ];
    for (var i = 0; i < props.length; i++) {
      mirror.style[props[i]] = computed[props[i]];
    }
    if (!isInput) {
      mirror.style.width = computed.width;
      mirror.style.whiteSpace = 'pre-wrap';
      mirror.style.wordWrap = 'break-word';
    } else {
      mirror.style.whiteSpace = 'pre';
    }
    mirror.style.position = 'fixed';
    mirror.style.left = '-9999px';
    mirror.style.top = '-9999px';
    mirror.style.visibility = 'hidden';
    mirror.style.overflow = 'hidden';

    var textBefore = el.value.substring(0, pos);
    mirror.textContent = textBefore;

    var cursor = document.createElement('span');
    cursor.textContent = '|';
    mirror.appendChild(cursor);

    document.body.appendChild(mirror);
    var cursorRect = cursor.getBoundingClientRect();
    var mirrorRect = mirror.getBoundingClientRect();
    document.body.removeChild(mirror);

    var elRect = el.getBoundingClientRect();
    var offsetX = cursorRect.left - mirrorRect.left;
    var offsetY = cursorRect.top - mirrorRect.top;

    var scrollLeft = el.scrollLeft || 0;
    var scrollTop = el.scrollTop || 0;

    return {
      top: elRect.top + offsetY - scrollTop,
      left: elRect.left + offsetX - scrollLeft,
      bottom: elRect.top + offsetY - scrollTop + cursorRect.height,
      right: elRect.left + offsetX - scrollLeft + 1,
    };
  }

  function getCaretRect() {
    var active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
      return measureInputCaret(active);
    }

    var sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      var range = sel.getRangeAt(0);
      var rect = range.getBoundingClientRect();
      if (rect.width !== 0 || rect.height !== 0) {
        return rect;
      }
      var marker = document.createElement('span');
      range.insertNode(marker);
      var markerRect = marker.getBoundingClientRect();
      var parent = marker.parentNode;
      if (parent) {
        parent.removeChild(marker);
        parent.normalize();
      }
      if (markerRect.height > 0) {
        return markerRect;
      }
    }
    return {
      top: window.innerHeight / 2,
      left: window.innerWidth / 2,
      bottom: window.innerHeight / 2,
      right: window.innerWidth / 2,
    };
  }

  function removeCurrent() {
    if (dismissTimer !== null) {
      clearTimeout(dismissTimer);
      dismissTimer = null;
    }
    if (currentHost && currentHost.parentNode) {
      currentHost.parentNode.removeChild(currentHost);
    }
    currentHost = null;
  }

  var RISK_STYLES = {
    'High Risk':   { color: '#9a1b1b', background: '#fde2e2', border: '#e5484d' },
    'Medium Risk': { color: '#7a4f00', background: '#fff3cd', border: '#d4a72c' },
    'Low Risk':    { color: '#1a5276', background: '#d6eaf8', border: '#5dade2' },
    'Safe':        { color: '#1a7f37', background: '#dafbe1', border: '#4ac26b' },
  };

  function showToast(rect, text, riskLevel) {
    removeCurrent();

    var colors = RISK_STYLES[riskLevel] || RISK_STYLES['Safe'];

    var host = document.createElement('div');
    host.setAttribute(
      'style',
      'position:fixed !important;' +
        'z-index:2147483647 !important;' +
        'display:block !important;' +
        'visibility:visible !important;' +
        'opacity:1 !important;' +
        'pointer-events:none !important;' +
        'margin:0 !important;' +
        'padding:0 !important;' +
        'border:none !important;' +
        'background:transparent !important;' +
        'width:auto !important;' +
        'height:auto !important;' +
        'top:' + (rect.bottom + 4) + 'px !important;' +
        'left:' + rect.left + 'px !important;',
    );

    var shadow = host.attachShadow({ mode: 'closed' });

    var style = document.createElement('style');
    style.textContent =
      ':host { all: initial; }' +
      '.dlp-toast {' +
      '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;' +
      '  font-size: 13px;' +
      '  line-height: 1.4;' +
      '  color: ' + colors.color + ';' +
      '  background: ' + colors.background + ';' +
      '  border: 1px solid ' + colors.border + ';' +
      '  border-radius: 6px;' +
      '  padding: 6px 12px;' +
      '  box-shadow: 0 2px 8px rgba(0,0,0,0.15);' +
      '  white-space: nowrap;' +
      '  animation: dlp-fade-in 0.15s ease-out;' +
      '}' +
      '@keyframes dlp-fade-in {' +
      '  from { opacity: 0; transform: translateY(-4px); }' +
      '  to { opacity: 1; transform: translateY(0); }' +
      '}';
    shadow.appendChild(style);

    var toast = document.createElement('div');
    toast.className = 'dlp-toast';
    toast.textContent = text;
    shadow.appendChild(toast);

    document.body.appendChild(host);
    currentHost = host;

    dismissTimer = setTimeout(function () {
      removeCurrent();
    }, 4000);
  }

  function evaluatePayload(pastedText, rect) {
    var destinationUrl = window.location.href;

    fetch(WORKER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pastedText: pastedText,
        destinationUrl: destinationUrl,
      }),
    })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        var label = 'Payload Evaluated — ' + data.risk;
        showToast(rect, label, data.risk);
      })
      .catch(function () {
        showToast(rect, 'Payload Evaluated', 'Safe');
      });
  }

  document.addEventListener(
    'paste',
    function (e) {
      if (!document.body) return;
      var pastedText = '';
      if (e.clipboardData) {
        pastedText = e.clipboardData.getData('text/plain');
      }
      requestAnimationFrame(function () {
        var rect = getCaretRect();
        showToast(rect, 'Evaluating…', 'Safe');
        if (pastedText) {
          evaluatePayload(pastedText, rect);
        } else {
          showToast(rect, 'Payload Evaluated', 'Safe');
        }
      });
    },
    { capture: true },
  );
})();
