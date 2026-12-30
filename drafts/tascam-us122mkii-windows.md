---
title: TASCAM US-122MKII on Windows 11
date: 2026-12-23
summary: Getting an old USB audio interface to play Ableton Live and the browser at the same time, using TASCAM's own driver
thumbnail: assets/images/tascam-us122mkii-windows/live-audio-settings.jpg
---

My TASCAM US-122MKII is an old USB audio interface, and its Windows driver dates from 2014. I wanted to use it on Windows 11 with Ableton Live and still have sound from my browser, so I can play along to things without swapping outputs.

I expected to need something extra like FlexASIO for that. It turns out TASCAM's own driver can do it.

## The Setup

- **Interface:** TASCAM US-122MKII
- **Driver:** TASCAM 2.5.4.0
- **PC:** Windows 11 Pro
- **DAW:** Ableton Live 12 Lite

## What Was Wrong

Windows was already playing through the TASCAM at 48000 Hz. Live wasn't. It was using the MME/DirectX driver, listening to the TASCAM but playing out of the PC's Realtek speakers at 44100 Hz, with 279 ms of latency. That's over a quarter of a second, which is no good for playing anything.

## The Settings

In Live, under Options > Settings > Audio:

- **Driver Type:** ASIO
- **Audio Device:** US-122 MKII / US-144 MKII
- **In/Out Sample Rate:** 48000

![Live's audio settings using the TASCAM ASIO driver at 48000 Hz](assets/images/tascam-us122mkii-windows/live-audio-settings.jpg)

In Windows, the TASCAM is the default output, also at 48000 Hz.

That took the latency from 279 ms down to 25 ms, with a buffer of 128 samples.

## Testing It

This took longer than the setup did.

The first test played a tone from Live and some beeps from a browser. Everything on screen said it was working, but I didn't have any headphones plugged in. With headphones on, I could only hear Live.

That looked like the TASCAM driver blocking everything else while Live was using it. It wasn't. Slightly louder beeps came through fine with Live still running, so the first ones were most likely just too quiet. The Windows volume was at 44%, which turns down the browser but doesn't touch Live.

## Things Worth Knowing

- The Windows volume only affects Windows sound. Live has its own Main fader, and the headphone level on the interface changes both
- Changing the driver or sample rate in Live can briefly knock out Windows sound. Reloading the browser tab should bring it back
- If the browser is still silent, check the Volume mixer in Windows sound settings, in case it's playing through a different output
- If it crackles, try a buffer of 256 samples

## Update: When Everything Goes Quiet

A week later, on 30 December, nothing on the PC would play through the TASCAM. YouTube videos sat at 0:00 and my music player wouldn't start either. Windows said everything was fine.

Windows' side of the TASCAM had jammed. The fix was to unplug its USB cable, wait five seconds, plug it back in and reload the browser tab.

I don't know for certain what caused it, but there are two suspects:

- **Standby:** the TASCAM had connected while the laptop was asleep with the lid closed
- **Sample rate:** Live had gone back to 44100 Hz after an update, while Windows was still at 48000. Changing it back didn't clear the jam, but it's worth checking after Live updates

The full settings, troubleshooting notes and two small test scripts are on GitHub: [Brimbles/tascam-us122mkii-windows](https://github.com/Brimbles/tascam-us122mkii-windows).

I put this together with help from Claude, which did the poking around in Windows and Live while I listened for beeps.
