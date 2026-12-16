# bilibili-hide-ai

Userscript that hides videos labeled **含AI生成内容** (including 可能含AI生成内容) on the bilibili homepage.

- The homepage feed doesn't carry the label, so each card's video is checked via
  `api.bilibili.com/x/web-interface/view` (`argue_info.argue_msg`), max 4 requests
  in parallel, results cached in `localStorage` for 7 days.
- Works with the 换一换 refresh button and infinite scroll.
- Keeps the grid aligned: bilibili styles cards by `:nth-of-type`, so remaining
  cards are given the margin/display of the slot they actually occupy.

## Install

Install a userscript manager (Userscripts for Safari, Tampermonkey, Violentmonkey)
and add `bilibili-hide-ai.user.js`.

To block only the definite label, change `msg.includes(KEYWORD)` to `msg === KEYWORD`.
