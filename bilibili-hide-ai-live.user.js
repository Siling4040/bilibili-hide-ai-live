// ==UserScript==
// @name         Bilibili 首页屏蔽含AI生成内容视频和直播
// @description  Hide AI-generated videos (含AI生成内容 / 作者声明：该视频使用人工智能合成技术) and live-stream cards on the bilibili homepage and search
// @version      1.5
// @match        *://www.bilibili.com/
// @match        *://www.bilibili.com/?*
// @match        *://www.bilibili.com/index.html*
// @match        *://search.bilibili.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // The homepage feed doesn't expose the label, so each video's
    // argue_info (the "含AI生成内容" declaration) is looked up via the view API.
    // Matching is a substring test, so "可能含AI生成内容" is blocked too.
    // Labels seen in argue_info.argue_msg:
    //   含AI生成内容 / 可能含AI生成内容 / 作者声明：该视频使用人工智能合成技术
    const AI_RE = /含AI生成内容|人工智能合成/;
    const CARD_SEL = '.feed-card, .bili-feed-card, .bili-video-card, .bili-live-card, .floor-single-card, .recommended-card, .video-list > div';
    const CACHE_KEY = 'hideAI.cache.v2';
    const CACHE_TTL = 7 * 24 * 3600 * 1000;
    const MAX_CONCURRENT = 4;
    // Live-stream cards are hidden unconditionally (except on search's own 直播 tab).
    const BLOCK_LIVE = !(location.hostname === 'search.bilibili.com' && location.pathname.startsWith('/live'));

    // Hide checked-and-flagged cards; .hide-ai-card is set on the outermost card wrapper.
    const style = document.createElement('style');
    style.textContent = '.hide-ai-card{display:none!important}';
    (document.head || document.documentElement).appendChild(style);

    let cache = {};
    try { cache = JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch (e) { cache = {}; }
    const now = Date.now();
    for (const k in cache) if (now - cache[k].t > CACHE_TTL) delete cache[k];
    let saveTimer = null;
    function saveCache() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch (e) {}
        }, 1000);
    }

    const pending = new Map(); // bvid -> Promise<boolean>
    const queue = [];
    let active = 0;

    function pump() {
        while (active < MAX_CONCURRENT && queue.length) {
            const job = queue.shift();
            active++;
            job().finally(() => { active--; pump(); });
        }
    }

    function isAI(bvid) {
        if (cache[bvid]) return Promise.resolve(cache[bvid].ai);
        if (pending.has(bvid)) return pending.get(bvid);
        const p = new Promise((resolve) => {
            queue.push(async () => {
                try {
                    const r = await fetch('https://api.bilibili.com/x/web-interface/view?bvid=' + bvid,
                        { credentials: 'include' });
                    const j = await r.json();
                    stats.api++;
                    if (j.code !== 0) { stats.apiFail++; stats.lastErr = j.code; resolve(false); return; } // don't cache failures
                    const msg = (j.data && j.data.argue_info && j.data.argue_info.argue_msg) || '';
                    const ai = AI_RE.test(msg);
                    cache[bvid] = { ai, t: Date.now() };
                    saveCache();
                    resolve(ai);
                } catch (e) {
                    stats.apiFail++; stats.lastErr = String(e);
                    resolve(false);
                } finally {
                    pending.delete(bvid);
                }
            });
            pump();
        });
        pending.set(bvid, p);
        return p;
    }

    function outerCard(el) {
        // Climb to the outermost card wrapper so no empty grid slot is left behind.
        let card = el.closest(CARD_SEL);
        if (!card) return null;
        let up;
        while (card.parentElement && (up = card.parentElement.closest(CARD_SEL))) card = up;
        return card;
    }

    const stats = { scans: 0, cards: 0, live: 0, hidden: 0, api: 0, apiFail: 0 };
    function setHidden(card, bvid, hide) {
        if (card.dataset.hideAiBvid !== bvid) return;
        card.classList.toggle('hide-ai-card', hide);
        relayout(card.parentElement);
    }

    // Bilibili styles grid items by DOM position (:nth-of-type margin-top, and
    // display:none past the Nth card). A display:none card still counts, so
    // the following cards get the wrong slot's style. Fix: give the k-th
    // *visible* item the style that the k-th DOM slot naturally has.
    const touched = new Set();
    function relayout(container) {
        if (!container) return;
        const kids = [...container.children];
        // 1. reset our overrides and measure the natural per-slot style
        const ai = kids.map((k) => k.classList.contains('hide-ai-card'));
        kids.forEach((k) => {
            if (k.dataset.hideAiSlot) {
                k.style.removeProperty('margin-top');
                k.style.removeProperty('display');
                delete k.dataset.hideAiSlot;
            }
            k.classList.remove('hide-ai-card');
        });
        const slots = kids.map((k) => {
            const cs = getComputedStyle(k);
            return { mt: cs.marginTop, display: cs.display };
        });
        kids.forEach((k, i) => { if (ai[i]) k.classList.add('hide-ai-card'); });
        if (!ai.some(Boolean)) { touched.delete(container); return; }
        touched.add(container);
        // 2. map visible items onto slots in order
        let j = 0;
        kids.forEach((k, i) => {
            if (ai[i]) return;
            const slot = slots[j++];
            k.dataset.hideAiSlot = '1';
            k.style.setProperty('margin-top', slot.mt, 'important');
            k.style.setProperty('display', slot.display, 'important');
        });
    }

    function scan() {
        stats.scans++;
        const seen = new Set();
        // Live-stream cards: any card linking to live.bilibili.com that isn't a video card.
        let live = 0;
        if (BLOCK_LIVE) document.querySelectorAll('a[href*="live.bilibili.com"]').forEach((a) => {
            const card = outerCard(a);
            if (!card || seen.has(card) || card.querySelector('a[href*="/video/BV"]')) return;
            seen.add(card);
            live++;
            card.dataset.hideAiBvid = 'live'; // invalidates any pending video lookup for this element
            card.classList.add('hide-ai-card');
        });
        stats.live = live;
        document.querySelectorAll('a[href*="/video/BV"]').forEach((a) => {
            const m = a.href.match(/\/video\/(BV[0-9A-Za-z]{10})/);
            if (!m) return;
            const card = outerCard(a);
            if (!card || seen.has(card)) return;
            seen.add(card);
            const bvid = m[1];
            card.dataset.hideAiBvid = bvid;
            // Label rendered on the card itself (re-checked every scan, since
            // the refresh button reuses card elements and swaps their content).
            if (AI_RE.test(card.textContent)) { card.classList.add('hide-ai-card'); return; }
            const c = cache[bvid];
            if (c) { card.classList.toggle('hide-ai-card', c.ai); return; }
            card.classList.remove('hide-ai-card');
            isAI(bvid).then((ai) => setHidden(card, bvid, ai));
        });
        const containers = new Set(touched);
        seen.forEach((c) => containers.add(c.parentElement));
        containers.forEach(relayout);
        stats.cards = seen.size;
        stats.hidden = document.querySelectorAll('.hide-ai-card').length;
        document.documentElement.dataset.hideAi = JSON.stringify(stats);
    }

    let scheduled = false;
    function schedule() {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => { scheduled = false; scan(); });
    }

    new MutationObserver(schedule).observe(document.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['href'],
    });
    document.addEventListener('DOMContentLoaded', schedule);
    window.addEventListener('resize', schedule); // slot styles depend on media queries
    schedule();
})();
