---
title: StickMap: VKB Sticks for Star Citizen on Linux
date: 2026-12-19
summary: A Linux app for mapping my two VKB Gladiator NXT EVO sticks for Star Citizen, with tap, hold and modifier layers, printable binding charts and a little test-flight game
thumbnail: assets/images/stickmap/thumbnail.jpg
---

I've moved my gaming PC over to Linux (CachyOS), and nearly everything came with me without a fight. Star Citizen runs fine through the LUG Helper. The one thing I couldn't bring over was my HOSAS setup.

I fly with two VKB Gladiator NXT EVO sticks, one in each hand. On Windows I used Sub's Curated Bindings, which is a brilliant pack, but it relies on Joystick Gremlin and vJoy to work its magic: tap a button for one thing, hold it for another, hold the left pinky button for a whole second layer. Getting that lot working was fiddly even on Windows, and none of it runs on Linux. VKB's own configuration tool doesn't either.

So I made my own.

![The Mappings tab, with the right stick's bindings and the editor open](assets/images/stickmap/mappings.jpg)

## Requirements

- No vJoy, no kernel modules, no running things as root
- Use the bindings I already know, rather than relearning everything
- See every binding on a picture of the stick, not in a spreadsheet
- Something I can print out and keep next to the desk
- A way to check the buttons do what I think without loading the game
- It should just start with the game, so I don't have to remember to open it

## How It Works

StickMap reads both sticks and creates two virtual joysticks, *StickMap Left* and *StickMap Right*. Star Citizen only ever sees the virtual ones. In between, StickMap handles the clever bits: tap or hold, and the modifier layer (hold the left pinky button and every control gets a second set of actions).

The game is told which action goes on which virtual button by a key layout file that StickMap writes into the game folder. Pick the "StickMap" profile in Options once and that's it.

## Bringing My Old Bindings Across

Rather than mapping 150-odd actions by hand, StickMap imports Joystick Gremlin profiles. I pointed it at the zip I'd been using on Windows and it came out matching the chart from the pack almost exactly. It reads the list of actions straight from the game files, so the names match what's in game and stay up to date after a patch.

Changing anything is easy. Press a button on the stick and the app jumps straight to it, lights that control up green on a drawing of the stick and shows what's on it. Hit **+** to search for an action and add it.

## Charts

One button exports everything as a PDF (a big A3 overview plus a table for each stick) and as PNG images. It's colour-coded by category, so combat, flight, mining, salvage and so on stand out.

![The exported binding chart](assets/images/stickmap/chart.jpg)

## Test Flight

This is my favourite bit. There's a tiny space game built into the app: fly through the green gates, shoot the red drones, fire missiles, try decoupled mode, boost and brake. It uses the same actions Star Citizen would get, so it's a quick way to check a binding without waiting for the game to load.

You fly it from a chase camera behind the ship (V switches to the cockpit). Every button press and stick movement gets written on screen, with the button number and what it's mapped to, something like "Right stick button 1 (Main trigger stage 1) pressed, mapped to Weapon Preset - Fire". Anything that isn't mapped shows up in orange, which makes gaps easy to spot.

![The test-flight game](assets/images/stickmap/test-flight.jpg)

## Setup

The Setup tab writes the layout into the game, exports the charts and adds StickMap to the LUG Helper launch script. That way it starts in the background whenever I launch the game and hides the real sticks so the game doesn't see double. There's a button to take it back out again.

![The Setup tab](assets/images/stickmap/setup.jpg)

## Still To Do

I haven't put it through a proper session in the 'verse yet, so a few things might need a tweak: an axis or two that's inverted the wrong way, or the game numbering the two sticks the other way round. Both are a click to fix in the app.

## Get It

It's free and open source (MIT). It's built for the Gladiator NXT EVO, but the code isn't complicated if you want to adapt it to something else. The code and setup instructions are on GitHub: [Brimbles/stickmap](https://github.com/Brimbles/stickmap).
