// ==UserScript==
// @name         goouserscript
// @namespace    xyz.tree0.gooreplacer
// @description  nope
// @author       lindedaoqwq
// @license      MIT
// @version      1.2.0
// @grant        none
// @match        *://*/*
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    // ============================================
    // Gooreplacer 重定向规则
    // ============================================
    const REDIRECT_RULES = [
        {
            name: 'reCaptcha 镜像',
            test: (u) => /^https?:\/\/(www\.)?google\.com\/recaptcha\//i.test(u),
            rewrite: (u) => u.replace(/^(https?:\/\/)(www\.)?google\.com(\/recaptcha\/.*)$/i, '$1recaptcha.net$3')
        },
        {
            name: 'Google AJAX 镜像',
            test: (u) => /^https?:\/\/ajax\.googleapis\.com\//i.test(u),
            rewrite: (u) => u.replace(/^https?:\/\/ajax\.googleapis\.com(\/.*)$/i, 'https://ajax.loli.net$1')
        },
        {
            name: 'ipify -> api64',
            test: (u) => /^https?:\/\/api\.ipify\.org(\/.*)?$/i.test(u),
            rewrite: (u) => u.replace(/^https?:\/\/api\.ipify\.org/i, 'https://api64.ipify.org')
        }
    ];

    // ============================================
    // Gooreplacer 屏蔽规则（仅中国大陆生效）
    // ============================================
    const BLOCK_RULES = [
        /^https?:\/\/www\.google\.com\/jsapi(\?|$)/i,
        /^https?:\/\/firebase\.googleapis\.com\//i,
        /^https?:\/\/accounts\.google\.com\/gsi\/client(\?|$)/i,
        /^https?:\/\/analytics\.tiktok\.com\//i,
        /^https?:\/\/connect\.facebook\.net\//i
    ];

    const GEO_CACHE_KEY = 'goouserscript:mainland';
    const GEO_CACHE_TTL = 30 * 60 * 1000;
    const GEO_ENDPOINTS = [
        { url: 'https://goouserscript.pages.dev/cdn-cgi/trace', type: 'trace' },
        { url: 'https://api.country.is/', type: 'country' },
        { url: 'https://ipinfo.io/json', type: 'country' }
    ];

    function detectMainlandByLocale() {
        try {
            const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
            return timeZone === 'Asia/Shanghai' || timeZone === 'Asia/Urumqi';
        } catch (_) {
            return false;
        }
    }

    function readGeoCache() {
        try {
            const cached = JSON.parse(localStorage.getItem(GEO_CACHE_KEY) || 'null');
            if (cached && typeof cached.inMainland === 'boolean' && Date.now() - cached.ts < GEO_CACHE_TTL) {
                return cached.inMainland;
            }
        } catch (_) {}
        return null;
    }

    function writeGeoCache(value) {
        try {
            localStorage.setItem(GEO_CACHE_KEY, JSON.stringify({ inMainland: value, ts: Date.now() }));
        } catch (_) {}
    }

    let inMainlandChina = detectMainlandByLocale();

    function fetchWithTimeout(fetchImpl, url, timeout = 2500) {
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = setTimeout(() => {
            if (controller) controller.abort();
        }, timeout);
        const options = {
            cache: 'no-store',
            credentials: 'omit',
            headers: { Accept: 'application/json, text/plain' }
        };
        if (controller) options.signal = controller.signal;
        return fetchImpl.call(window, url, options).finally(() => clearTimeout(timer));
    }

    async function detectMainlandByIp(fetchImpl) {
        if (typeof fetchImpl !== 'function') return null;
        for (const endpoint of GEO_ENDPOINTS) {
            try {
                const response = await fetchWithTimeout(fetchImpl, endpoint.url);
                if (!response.ok) continue;
                let country = '';
                if (endpoint.type === 'trace') {
                    const text = await response.text();
                    const match = /^loc=([A-Z]{2})$/m.exec(text);
                    if (match) country = match[1];
                } else {
                    const data = await response.json();
                    country = typeof data.country === 'string' ? data.country.toUpperCase() : '';
                }
                if (/^[A-Z]{2}$/.test(country)) {
                    return country === 'CN';
                }
            } catch (_) {}
        }
        return null;
    }

    function initGeoDetection(fetchImpl) {
        const cached = readGeoCache();
        if (cached !== null) {
            inMainlandChina = cached;
            console.log(`[goouserscript] 地区判断（缓存）：${inMainlandChina ? '中国大陆，屏蔽规则已启用' : '非中国大陆，屏蔽规则不生效'}`);
            return;
        }
        detectMainlandByIp(fetchImpl).then((result) => {
            if (result === null) {
                console.log(`[goouserscript] 地区检测失败，按时区判断：${inMainlandChina ? '中国大陆' : '非中国大陆'}`);
                return;
            }
            inMainlandChina = result;
            writeGeoCache(result);
            console.log(`[goouserscript] 地区判断：${inMainlandChina ? '中国大陆，屏蔽规则已启用' : '非中国大陆，屏蔽规则不生效'}`);
        });
    }

    function normalizeUrl(url) {
        if (!url || typeof url !== 'string') return '';
        try {
            return new URL(url, location.href).href;
        } catch (_) {
            return url;
        }
    }

    function isBlocked(url) {
        if (!inMainlandChina) return false;
        const full = normalizeUrl(url);
        return BLOCK_RULES.some(reg => reg.test(full));
    }

    function rewriteUrl(url) {
        const full = normalizeUrl(url);
        for (const rule of REDIRECT_RULES) {
            if (rule.test(full)) {
                const newUrl = rule.rewrite(full);
                console.log(`[goouserscript] 重定向 (${rule.name}):`, full, '->', newUrl);
                return newUrl;
            }
        }
        return url;
    }

    // ============================================
    // 1. Hook fetch
    // ============================================
    const origFetch = window.fetch;
    initGeoDetection(origFetch);
    if (typeof origFetch === 'function') {
        window.fetch = function (input, init) {
            let url = '';
            if (typeof input === 'string') {
                url = input;
            } else if (input && typeof input.url === 'string') {
                url = input.url;
            }

            if (url && isBlocked(url)) {
                console.log('[goouserscript] 已屏蔽 fetch:', url);
                return Promise.reject(new TypeError('Blocked by goouserscript'));
            }

            if (url) {
                const newUrl = rewriteUrl(url);
                if (newUrl !== url) {
                    if (typeof input === 'string') {
                        input = newUrl;
                    } else if (input instanceof Request) {
                        input = new Request(newUrl, input);
                    }
                }
            }
            return origFetch.call(this, input, init);
        };
    }

    // ============================================
    // 2. Hook XMLHttpRequest
    // ============================================
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        let finalUrl = url;
        if (typeof finalUrl === 'string') {
            if (isBlocked(finalUrl)) {
                console.log('[goouserscript] 已屏蔽 XHR:', finalUrl);
                this.__goouserscriptBlocked = true;
                finalUrl = 'about:blank';
            } else {
                finalUrl = rewriteUrl(finalUrl);
            }
        }
        return origOpen.call(this, method, finalUrl, ...rest);
    };

    XMLHttpRequest.prototype.send = function (...args) {
        if (this.__goouserscriptBlocked) {
            setTimeout(() => {
                try {
                    this.dispatchEvent(new ProgressEvent('error'));
                    this.dispatchEvent(new ProgressEvent('loadend'));
                } catch (_) {}
            }, 0);
            return;
        }
        return origSend.apply(this, args);
    };

    // ============================================
    // 3. Hook DOM 属性赋值
    // ============================================
    function hookProperty(proto, prop) {
        if (!proto) return;
        try {
            const desc = Object.getOwnPropertyDescriptor(proto, prop);
            if (!desc || !desc.set) return;

            Object.defineProperty(proto, prop, {
                configurable: true,
                enumerable: desc.enumerable,
                get: desc.get,
                set: function (val) {
                    if (typeof val === 'string' && val) {
                        if (isBlocked(val)) {
                            console.log('[goouserscript] 已阻止属性赋值:', prop, val);
                            return;
                        }
                        const newVal = rewriteUrl(val);
                        if (newVal !== val) {
                            val = newVal;
                        }
                    }
                    return desc.set.call(this, val);
                }
            });
        } catch (e) {}
    }

    hookProperty(HTMLScriptElement.prototype, 'src');
    hookProperty(HTMLImageElement.prototype, 'src');
    hookProperty(HTMLIFrameElement.prototype, 'src');
    hookProperty(HTMLLinkElement.prototype, 'href');
    hookProperty(HTMLMediaElement.prototype, 'src');

    const origSetAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
        if (typeof value === 'string' && /^(src|href|data)$/i.test(name)) {
            if (isBlocked(value)) {
                console.log('[goouserscript] 已阻止 setAttribute:', name, value);
                return;
            }
            const newVal = rewriteUrl(value);
            if (newVal !== value) {
                value = newVal;
            }
        }
        return origSetAttribute.call(this, name, value);
    };

    // ============================================
    // 4. 处理已存在的 DOM 元素
    // ============================================
    function processElement(el) {
        if (!el || el.nodeType !== 1) return;

        const tag = el.tagName;
        const attrMap = {
            SCRIPT: 'src',
            IFRAME: 'src',
            IMG: 'src',
            LINK: 'href',
            EMBED: 'src',
            OBJECT: 'data',
            SOURCE: 'src',
            VIDEO: 'src',
            AUDIO: 'src'
        };

        const attr = attrMap[tag];
        if (!attr) return;

        const raw = el.getAttribute && el.getAttribute(attr);
        if (!raw) return;

        if (isBlocked(raw)) {
            console.log('[goouserscript] 移除被屏蔽元素:', tag, raw);
            if (el.parentNode) el.parentNode.removeChild(el);
            return;
        }

        const newUrl = rewriteUrl(raw);
        if (newUrl !== raw) {
            if (tag === 'SCRIPT' && el.parentNode && (el.src === raw || el.getAttribute('src') === raw)) {
                try {
                    const newScript = document.createElement('script');
                    for (const a of el.attributes) {
                        if (a.name.toLowerCase() !== 'src') {
                            newScript.setAttribute(a.name, a.value);
                        }
                    }
                    newScript.src = newUrl;
                    newScript.async = true;
                    el.parentNode.insertBefore(newScript, el);
                    el.parentNode.removeChild(el);
                    console.log('[goouserscript] 已替换 script:', raw, '->', newUrl);
                    return;
                } catch (e) {
                    console.warn('[goouserscript] 替换 script 失败，改为 setAttribute:', e);
                }
            }

            try {
                origSetAttribute.call(el, attr, newUrl);
            } catch (e) {
                try { el[attr] = newUrl; } catch (_) {}
            }
        }
    }

    function scanAll(root = document) {
        if (!root || !root.querySelectorAll) return;
        const selector = 'script[src],iframe[src],img[src],link[href],embed[src],object[data],source[src],video[src],audio[src]';
        const list = root.querySelectorAll(selector);
        for (let i = 0; i < list.length; i++) {
            processElement(list[i]);
        }
    }

    // ============================================
    // 5. MutationObserver 实时监听
    // ============================================
    let observer = null;

    function startObserver() {
        if (observer) return;
        const target = document.documentElement || document.body;
        if (!target) return;

        observer = new MutationObserver((mutations) => {
            for (const m of mutations) {
                if (m.type === 'attributes') {
                    processElement(m.target);
                } else if (m.addedNodes && m.addedNodes.length) {
                    for (const node of m.addedNodes) {
                        if (node.nodeType === 1) {
                            processElement(node);
                            scanAll(node);
                        }
                    }
                }
            }
        });

        observer.observe(target, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['src', 'href', 'data']
        });
    }

    const waitObserverTimer = setInterval(() => {
        if (document.documentElement) {
            startObserver();
            scanAll(document);
            clearInterval(waitObserverTimer);
        }
    }, 10);

    document.addEventListener('DOMContentLoaded', () => {
        scanAll(document);
        startObserver();
    }, { once: true });

    // ============================================
    // 6. 低频兜底扫描
    // ============================================
    setInterval(() => {
        if (document.readyState === 'interactive' || document.readyState === 'complete') {
            scanAll(document);
        }
    }, 5000);

    if (document.documentElement) {
        scanAll(document);
    }

    console.log('[goouserscript] userscript 已加载');
})();
