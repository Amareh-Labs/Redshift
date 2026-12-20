<p align="center">
  <img src="docs/banner.png" alt="Redshift Banner — Amareh Labs Studio" width="100%" />
</p>

<h1 align="center">Redshift</h1>

<p align="center">
  <strong>1v1 Martial Arts Shadow Fighting Game for Android &amp; Web</strong><br />
  Built with <strong>Phaser 3</strong>, <strong>TypeScript</strong>, <strong>Vite</strong>, and <strong>Capacitor</strong> by <strong>Amareh Labs Studio</strong>.
</p>

---

## Features

- **Fluid 60 FPS Combat Engine:** Deterministic fixed-timestep FSM, swept capsule-to-hurtbox weapon collisions, 8-frame input buffering, parry deflections, combo-breaker roll escapes, and wakeup mercy i-frames.
- **Directional Move Sets:** Unique attacks based on movement direction (`↑+SLASH` Rising Cut, `→+SLASH` Lunge Thrust, `←+SLASH` Spin Cleave, `↓+SLASH` Low Reap, `→+KICK` Spin Kick, `↓+KICK` Sweep Kick), plus regenerating throwing **`KUNAI`** blades and **`SPECIAL ART`** dashes.
- **Cinematic Finishers & Victory Taunts:** Execute opponents under 15% HP with slow-motion spotlight cinematics and weapon/elemental effects — **`DECAPITATION RUSH`**, **`SHADOW CROSS`**, **`SKY GUILLOTINE`**, and unlockable **`CRIMSON LOTUS`**. Winners stride over fallen foes with rotating taunts.
- **Best-of-3 Duels & Smart AI:** Classic two-rounds-to-win duels (`FINAL ROUND` on `1–1`) across selectable **`EASY`**, **`NORMAL`**, and **`NIGHTMARE`** difficulties with boss pre-duel quotes.
- **Multiple Game Modes:**
  - **Campaign:** 20 handcrafted stages across 4 Chapters with Major Boss fights.
  - **Endless Tower (Survival):** Escalating single-round waves with wave-clear rewards and high-score tracking.
  - **Training Dojo:** Infinite HP/Kunai, live floating damage numbers, directional move list, and `DUMMY: SPAR / IDLE` toggle.
  - **2P Versus (Local):** Two players battling side-by-side on one keyboard.
- **Deep Armory, Blacksmith & Style Customization:**
  - 8 Weapon archetypes (`Katana`, `Odachi`, `Dual Sai`, `Naginata`, `Kusarigama`, `Twin Axes`, `Shadow Scythe`, `Broadsword`) upgradable up to **LV.5**.
  - 8 Headgear styles (`Kasa`, `Kabuto`, `Oni Mask`, `Shinobi Hood`, `Horned War Helm`, `Dragon Crest Kabuto`, `Void Mask`) and 7 Armor sets rendered live in combat.
  - 14 unlockable fighters with distinct passive perks & stances.
  - Elemental Blade Enchants (**Fire** burn DoT, **Ice** slow, **Bolt** bonus crit stun, **Void** poison + energy gain).
  - Full per-part color customization (**Aura Rim**, **Eye Glow**, **Cape**, **Slash Trail**), selectable finishers, and touch button scaling (`SMALL / NORMAL / LARGE`).
  - First-launch player name prompt displayed on health bars, `VS` intro banners, and the Armory.
- **Quests & Achievements:** 6 tracked milestones paying out Gold & Shadow Orbs with persistent `localStorage` saves.
- **Atmospheric Visuals & Glitch-Free Audio:** 10 parallax arenas with smooth offscreen Canvas2D skies, cratered moons, drifting clouds, weather particles (sakura petals, rain, snow, embers, wisps), dust puffs, crescent slash arcs, chromatic split impact flashes, Verlet cloth physics, and procedural Web Audio SFX + ambient Japanese pentatonic music loop.

---

## Controls

| Action | Touch (Android) | Keyboard (P1 / Solo) | Keyboard (P2 — Versus) |
| --- | --- | --- | --- |
| Move / Crouch | Left Virtual Joystick | `A` / `D` / `S` | `←` / `→` / `↓` |
| Jump | `JUMP` Button / Swipe Up / Joystick Up | `W` / `Space` | `↑` |
| Slash / Directional Slash | `SLASH` Button | `J` | `I` |
| Kick / Sweep / Spin Kick | `KICK` Button | `K` | `O` |
| Block / Parry / Escape | `BLOCK` Button (Hold) | `L` | `P` |
| Roll / Combo-Breaker | `ROLL` Button | `Shift` | `[` |
| Throwing Blade (`KUNAI`) | `KUNAI` Button | `E` | `;` |
| Special Art | `ART` Button | `U` | `'` |
| Execution Finisher | `FINISHER` Button (HP ≤ 15%) | `F` | — |
| Pause | `II` Button | `Esc` / `P` | `Esc` |

---

## Project Structure

```text
src/
├── audio/       # Glitch-free procedural Web Audio SFX & ambient music loop
├── combat/      # FighterFSM, SkeletonRig, VerletChain, MoveSet, HitboxSystem, FighterAI, FinisherDirector
├── config/      # Responsive 16:9–20:9 viewport, FPS & scene constants
├── data/        # arenas.json, armory.json, fighters.json, stages.json, QuestsCatalog.ts
├── graphics/    # Offscreen Canvas2D ArenaRenderer & pooled VfxPool
├── platform/    # Capacitor Android NativeBridge (orientation, status bar, haptics)
├── scenes/      # StudioSplash, Preload, StoryIntro, MainMenu, ChapterSelect, Armory, Quests, Duel, DuelHud, Result
├── state/       # Versioned SaveManager persistence
├── types/       # Shared strict TypeScript interfaces
└── ui/          # Samurai buttons, currency header & native HTML name prompt modal
android/         # Capacitor Android Gradle project (SDK 34, landscape immersive)
public/assets/   # Amareh Labs studio mark & Redshift game logo
docs/            # GitHub banner artwork
```

---

## Build & Run

### Web Development
```bash
npm install
npm run dev
```

### Production Build & Android APK (Capacitor)
```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```
The compiled debug APK outputs to `android/app/build/outputs/apk/debug/app-debug.apk`.

---

## Credits

Designed and developed by **Amareh Labs Studio** — *Software & Automation Studio*.
