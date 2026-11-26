DEAD TRIGGER 2 - OFFLINE (WebGL 1.3.3)
======================================

Runs the 2017 browser version of Dead Trigger 2 on your own computer, with no internet,
no Facebook login and no game servers. Levels come from the Android 1.3.3 release.
A small built-in stand-in server (game/server.js) runs inside the page and keeps your
account, money, items, crafting, quests and world map progress.

HOW TO START
------------
Windows:      double-click start.bat
              (uses Python if installed, otherwise a built-in PowerShell server)
macOS/Linux:  run ./start.sh in a terminal (needs Python 3)

Your browser opens http://127.0.0.1:8642/ . Keep the start window open while playing;
close it (or press Ctrl+C) to stop. Opening game/index.html directly from disk does NOT
work - the game must be served by the start script.

The first start takes a while: the game is about 880 MB and loads files as they are needed.
A desktop browser with WebGL is required (Chrome, Edge or Firefox recommended).

SAVED PROGRESS
--------------
Progress is stored in your browser's local storage for http://127.0.0.1:8642 .
- Use the same browser and the same address to keep your progress.
- Clearing site data / cookies for 127.0.0.1 erases it.
- Private/incognito windows do not keep it.
Developer tools console: DT2Offline.reset() deletes the offline account and starts over.

WHAT WORKS
----------
- Title screen, PLAY, account creation without Facebook
- Tutorial missions
- Hideout: quests and rewards, crafting with the game's own prices and timers, collecting
  from the pallet, station upgrades, finishing early with gold, shop, gold exchange
- World map with story missions (USA campaign first), mission start and end, money and XP
- All sound and music

KNOWN LIMITS
------------
- Not every mission has been played through; report anything that breaks.
- Challenge goals based on kill counts are not tracked yet.
- Most hideout stations are drawn as plain white blocks.
- Multiplayer-like features (friends, tournaments ranking, purchases) do nothing offline.
- Gold is credited to the save immediately, but the number on the HUD refreshes with the
  next profile sync (opening the world map, entering a mission, or reloading the page).

MOUSE LOOK
----------
The page loads game/mousefix.js, which asks the browser for raw (unadjusted) pointer-lock
movement. Chrome otherwise feeds pointer-lock movement through the Windows mouse
acceleration curve, and on many mice that makes the view jump while you keep moving the
mouse (Chromium bug 1174298). The same file drops the occasional impossible movement
delta that some browsers still report.

The same script keeps the right button for aiming: the context menu, selection drag and
middle-click auto-scroll are suppressed, so right-button aiming does not trigger browser
mouse gestures. A gesture add-on installed in the browser can still intercept the button
before the page sees it - turn it off for this page if aiming misbehaves.

Side effect: the mouse may feel slightly different from before (no OS acceleration).
To turn the fix off, delete the <script src="mousefix.js"></script> line in game/index.html.

DISPLAY OPTIONS (画面设置)
--------------------------
game/display.js adds one round button in the top right corner. Drag it anywhere you like
(the position is remembered); a single click opens the panel. The button and the panel only
appear outside missions - they are hidden while the mouse is locked, so nothing floats over
the game while you play. F2 opens the panel from the keyboard.

Panel contents:

- 分辨率
  原生                leave everything alone; the game renders at the window size
  自适应屏幕分辨率    render at devicePixelRatio, i.e. the screen's real pixel grid
  1080P / 2K / 4K     render at a fixed height
  The larger presets matter when Windows display scaling makes the window smaller than the
  monitor; mouse coordinates are scaled by the same factor, so hit testing keeps working.
- 帧率上限: 不限 / 60 / 90 / 120 / 30
- ＋ 10,000 金币: credits gold to the save (same as the "+" next to the gold counter).

The panel shows the live frame rate and the current render size, and remembers every choice.

FREE GOLD (金币)
----------------
The "+" next to the gold counter opens a store page that is driven by the Madfinger payment
service and stays empty offline. game/cheats.js consumes clicks on that one button instead:
the payment page does not open, 10,000 gold is credited to the save and a short
confirmation appears on screen. The money "+" is untouched and still opens the gold store.
The same action is available as a button in the settings panel.

The hit box only covers the "+" glyph itself and is only active in the hideout - inside a
mission the game locks the mouse and the server reports a running mission, so the same area
behaves normally there.

URL OPTIONS (for troubleshooting)
---------------------------------
  http://127.0.0.1:8642/index.html?debug         log requests in the browser console
  http://127.0.0.1:8642/index.html?trace         also log quest/crafting/mission replies
  http://127.0.0.1:8642/index.html?skiptutorial  mark the tutorial as done (new accounts)
  http://127.0.0.1:8642/index.html?golddebug     show the click position and whether it hit
                                                the gold "+" box (use it if gold stops working)

The game content is copyrighted by MADFINGER Games. This package is for your private use.
