---
title: Hedgehog Player
date: 2026-11-25
summary: A family music player and library for Windows that plays from the NAS, keeps music on each PC for when the NAS is off, and syncs music to old iPods and MP3 players
thumbnail: assets/images/hedgehog-player/thumbnail.png
---

Hedgehog Player is a music player I'm building for our family's Windows PCs. All our music lives on the Unraid server, and I wanted one app that everyone, kids included, can use to play it, look after the library, and load music onto old iPods and MP3 players.

![Playing an album in Hedgehog Player](assets/images/hedgehog-player/playing.png)

## The Player

The player came first, and I wanted it to sound right before anything else:

- Plays MP3, FLAC, WAV, OGG, Opus, AAC and ALAC
- Gapless playback, so live albums and DJ mixes don't stop between tracks
- Crossfade that turns itself off between songs on the same album
- ReplayGain volume levelling, so quiet and loud albums play at the same level
- A 10-band equaliser with presets
- Windows media keys and the "now playing" overlay
- A mini player that can stay on top of other windows

![The equaliser](assets/images/hedgehog-player/equaliser.png)

![The mini player](assets/images/hedgehog-player/mini-player.png)

## The Library

The library builds itself from the music on the NAS: songs, albums with artwork, artists, genres and composers, with instant search. It also does playlists and smart playlists, ratings and play counts, tag editing for one song or many at once, and volume measurement for songs that don't have ReplayGain tags yet. Album art comes from the files, a cover image in the folder, or MusicBrainz.

![Albums in Hedgehog Player](assets/images/hedgehog-player/albums.png)

## Music Even When the NAS Is Off

Each PC quietly copies the songs you play, the whole album by default, so they keep playing when the server is off or the laptop is away from home. You can also choose to keep music on the PC for good: a single song, an album, an artist, a playlist, or the whole library with one button. When the NAS can't be reached, songs that can't play are marked, and **Playable now only** hides them.

![Hedgehog Player with the NAS offline](assets/images/hedgehog-player/offline.png)

![The whole library kept on this PC](assets/images/hedgehog-player/keep-on-pc.png)

## Syncing iPods and MP3 Players

The kids have a drawer of old iPods, so Hedgehog Player can fill them again without iTunes. Plug one in and it appears under **Devices** with its model and free space. Pick everything, or just some playlists, artists, albums and genres, and press **Sync now**.

- Works with iPod classic, video, mini and nano (up to the 4th generation), including the checksum the newer ones need before they'll show any music
- Album art, playlists and smart playlists go across too
- Play counts and ratings from the iPod come back into the library
- Songs the iPod can't play, like FLAC, are converted to AAC or MP3 on the way, using every CPU core and a cache so they aren't converted twice
- Ordinary USB MP3 players work too: songs are copied into artist and album folders
- Only what changed is copied, so later syncs are quick

![Syncing an iPod](assets/images/hedgehog-player/ipod-sync.png)

## How It Uses Jellyfin

Hedgehog Player leans on a Jellyfin server running on the Unraid box. Rather than every PC scanning thousands of files over the network, Jellyfin indexes the music once and each PC syncs the library from it in seconds, along with album artwork. The songs themselves still play straight from the NAS's mapped drive, and ratings, play counts and playlists stay on each PC. It can also just scan a music folder without Jellyfin, but with a big library Jellyfin makes it much quicker.

Setting it up takes four steps:

- Install Jellyfin on Unraid and give its container your music share, e.g. as <code>/data/music</code>
- Add a **Music** library in Jellyfin pointing at that folder
- Create an API key under **Dashboard**, then **API Keys**
- In Hedgehog's settings, enter the server address and key, pick the library, and tell it where the same folder is on the PC (e.g. <code>M:\</code>)

## Installing It

There's a normal Windows installer that needs no admin rights. It's small because it fetches .NET from Microsoft only if the PC doesn't already have it. Installed copies check for new versions, download them in the background, and update when the app closes, so every PC in the house stays on the same version without anyone thinking about it.

## What's Next

The player, library and device sync are done. Next up:

- Themes, including Winamp skins
- Colours that follow the album art
- A kids mode with a simpler screen, explicit songs hidden, and a PIN to switch back
