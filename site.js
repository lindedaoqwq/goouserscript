(function () {
    'use strict';

    const installUrl = new URL('goouserscript.user.js', window.location.href).href;
    const installUrlField = document.getElementById('install-url');
    const toast = document.getElementById('toast');
    const toastText = toast ? toast.querySelector('span') : null;
    let toastTimer = null;

    if (installUrlField) {
        installUrlField.textContent = installUrl.replace(/^https?:\/\//, '');
        installUrlField.title = installUrl;
    }

    const year = document.getElementById('year');
    if (year) {
        year.textContent = String(new Date().getFullYear());
    }

    function showToast(message) {
        if (!toast || !toastText) return;
        toastText.textContent = message;
        toast.classList.add('show');
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => {
            toast.classList.remove('show');
        }, 2200);
    }

    function legacyCopy(text) {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();

        let copied = false;
        try {
            copied = document.execCommand('copy');
        } catch (_) {
            copied = false;
        }
        document.body.removeChild(textarea);
        return copied;
    }

    async function copyInstallUrl() {
        let copied = false;

        if (navigator.clipboard && window.isSecureContext) {
            try {
                await navigator.clipboard.writeText(installUrl);
                copied = true;
            } catch (_) {
                copied = legacyCopy(installUrl);
            }
        } else {
            copied = legacyCopy(installUrl);
        }

        showToast(copied ? '安装链接已复制' : '请右键安装按钮，选择“复制链接地址”');
    }

    document.querySelectorAll('[data-copy-install]').forEach((button) => {
        button.addEventListener('click', copyInstallUrl);
    });

    const revealElements = document.querySelectorAll('.reveal');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion || !('IntersectionObserver' in window)) {
        revealElements.forEach((element) => element.classList.add('is-visible'));
    } else {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('is-visible');
                observer.unobserve(entry.target);
            });
        }, {
            threshold: 0.08,
            rootMargin: '0px 0px -35px 0px'
        });

        revealElements.forEach((element) => observer.observe(element));
    }

    // Keep the FAQ compact: opening one answer closes the others.
    const faqItems = document.querySelectorAll('.faq-item');
    faqItems.forEach((item) => {
        item.addEventListener('toggle', () => {
            if (!item.open) return;
            faqItems.forEach((other) => {
                if (other !== item) other.open = false;
            });
        });
    });
})();
