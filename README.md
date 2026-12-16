# bilibili-hide-ai-live

Userscript that hides videos labeled **含AI生成内容** (including 可能含AI生成内容) or **作者声明：该视频使用人工智能合成技术** on the bilibili homepage and search results (search.bilibili.com).
It also hides live-stream (直播) cards: any card linking to `live.bilibili.com`
that has no video link. Not applied on search's own 直播 tab (`search.bilibili.com/live`).

- The homepage feed doesn't carry the label, so each card's video is checked via
  `api.bilibili.com/x/web-interface/view` (`argue_info.argue_msg`), max 4 requests
  in parallel, results cached in `localStorage` for 7 days.
- Works with the 换一换 refresh button, infinite scroll and search paging.
- Keeps the grid aligned: bilibili styles cards by `:nth-of-type`, so remaining
  cards are given the margin/display of the slot they actually occupy.

## Install

Install a userscript manager (Userscripts for Safari, Tampermonkey, Violentmonkey)
and add `bilibili-hide-ai-live.user.js`.

Matched labels are set by `AI_RE` in the script.
