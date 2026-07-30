# How NEON PURGE Works

This document is a contributor-friendly technical walkthrough and can be adapted into a public blog post/tutorial.

## Game structure

- Main entry: `index.html`
- Rendering: HTML5 canvas layers (`bg`, `game`, UI overlays)
- Input: keyboard/mouse + mobile controls
- State: menu, playing, paused, dead, and panel transitions

## Core loop

1. Read input
2. Update player/enemy/projectile state
3. Resolve collisions and damage
4. Update progression (wave, XP, drops, events)
5. Render world + HUD

## Systems contributors can improve first

- Enemy behavior tuning
- Weapon/skill balance
- UI readability and accessibility
- Mobile control responsiveness
- Performance under heavy enemy count

## Turning this into discoverable content

When posting externally, include:

- Problem/goal of the build
- Before/after gameplay clip
- Specific implementation lessons
- Link to issue(s) where help is needed
