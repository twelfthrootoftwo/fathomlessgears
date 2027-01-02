# Changelog

## Version 0.1:

- Character sheets for fish and fishers
- Fish types and sizes can be set, which will set:
    - Default attribute values
    - Hit location & column rolls
- Attack rolls (Close, Far, Mental) will check for a targeted token and, if found, automatically roll against the target's Evade/Willpower and will roll hit location if the attack hits
- Simple styling for character sheets and rolls
- Ballast calculation and initiative roll

## Version 0.2

- Complete overhaul of actor sheets
- Upload the official .fsh data file to access frames/size categories and internals for both fish and fishers
- Utility functions for scanning and weight calculations
- Roll intercept dialog to view applied modifiers, and adjust modifiers/die count before rolling

## Version 0.2.1

User testing performed on this patch!

- Updated internal import to accommodate new .fsh format for action text & attacks
- Tweaks to chat message display of attacks
- Fix update process for new item import process
- Attributes properly cap on actor sheet

## Version 0.2.2

- Add pointer & loading feedback for fsh import
- Bug fixes
- Improved internal message layout

## Version 0.2.3

- Fix bugs around custom bonuses in roll dialog & sheet
- Expandable rolls in chat messages

## Version 0.2.4

- Fix a bug where character sheet buttons would not activate with multiple sheets open

## Version 0.2.5

- Add support for Gearwright July 12 datafiles

## Version 0.3.5

- Add interactive grid tools to actor sheets and HUD
- Add import functionality for actor saves from Gearwright
- Improvements to datafile update process
- Bugfix: AP costs not importing correctly

## Version 0.3.6

- Add a setting to configure the location of the grid HUD (Game Settings -> Configure Settings -> Fathomless Gears)
- Fix a bug where removing the value in the custom attribute modifier box would cause an error when rolling the attribute
- Fix a bug where custom weight additions were ignored by the weight calculator

## Version 0.3.7

- Add Status Icon Counters as a dependency
- Add Stalwart icon
- Attribute-only conditions modify attributes (up to cap of 3)

## Version 0.4.0

- Redesigned roll dialog with toggles for all attribute/roll modifiers
- Blind and Focused are detected by the roll dialog
- Chat messages with attribute rolls show the modifiers applied

## Version 0.4.1

- Fixed Focus and Custom Mod showing up as roll tags when they weren't active
- Grid HUD for fish shows remaining HP
- Grid HUD location defaults to top right
- Added a setting to turn off the grid HUD appearing on hover

## Version 0.5.0

- Added item imports for backgrounds, developments, maneuvers, & deep words
- Fisher imports will detect & import premade and custom backgrounds, developments, maneuvers & deep words
- New layout for fisher sheets

## Version 0.5.1

- Fixed import buttons for fresh characters
- Renamed sheet tabs for fisher sheet
- Relocated import button for fish

## Version 0.5.5

- Added deep words for Ascended Form fish
- Fix background creation (it will not create a new background item in the game's items tab on fisher import)
- Fix a bug where power stat could not be rolled
- Fix a bug where conditions were not being fully removed
- Fix a bug where native Foundry CSS was overridden by system styles
- Fix a bug where deep words were not found on actor import
- Fix a bug where players could view fish grids without scanning via the grid HUD

## Version 0.6.3

- Fish templates will import from Gearwright saves
- Fish sizes (and Jolly Roger) tokens will automatically resize the actor's default token
- Added a macro to bulk generate ballast tokens (size 1 tokens with the ballast value shown as a marker, sutable for the ballast chart)
- Added a display of attributes to the grid HUD
- Enriched the Remaining HP display for fish on the grid HUD (it will now also count tranq and catch counters)

## Version 0.7.1

- Condition timing tweaks
- Rolltable fixes
- History table on sheet

## Version 0.8.7

- Support actor data format for Gearwright 2.5+
- Chat messages & actor sheets will format tags & conditions into tooltips that can be viewed on hover and sent to chat on click (licenced data)
- Conditions can be dragged and dropped onto tokens
- Ballast/non-ballast tokens will share conditions, even for unlinked actors
- Ballast/non-ballast tokens will only draw conditions relevant to token type
- Added Fisher History (Injury & Touch of the Deep) items
- Added roll tables for Injury, Touch of the Deep, Meltdown (licenced data), accessible via HUD
- Added basic actions accessible via HUD
- Clear Conditions function removes all conditions & associated attribute modifiers, accessible via HUD
- Restyle of actor sheets
- Grid HUD shows fisher repairs & core integrity, and fish template & weight
- Focused condition will clear after making a roll consuming Focused

## Version 0.9.0

- Added all public fisher data to native packs
- Enforce data schemas for all actors & items
- Added HUD actions for gear frame ability, reserve AP, calculate repair costs
- Updated intro dialog & pre-initialise actor sheet cover

## Version 0.9.2

- Updated packaged data to release version
- Fish attack rolls will now indicate crits (but will still roll location)
- Fix ballast modifiers applying before caps (very heavy fish can now reduce their ballast)
- Fix import of siltstalker grid
- Fix overflowing pilot portrait
- Format text on default action messages
- Fix import of fishers with homebrew deep words

## Version 0.10.0

- Compatibility with Foundry v12, Status Icon Counters v3, and Token Action HUD v2

## Version 0.10.1

- Ballast tokens will copy the name of their parent token
- Burdened & quickened icons flipped horizontally, so that the arrow is visible with the icon numbering
- Added option to import fish name and fisher callsign as actor name when importing an actor from Gearwright
- Fix a bug where ascended form would not grant deep words on import

## Version 0.10.2

- Major facelift to attack message layout, including prompt buttons for rolled tags
- New fishers will now have tokens linked by default
- Fix a bug where attribute labels on the actor sheet would sometimes disappear when triggering a sheet refresh
- Fix a bug where Blind and Hover conditions would not autoformat to items
- Fix a bug where the roll dialog would not complete with focus on an unlinked actor
- Fix a bug where target values for Fathomless tags would incorrectly update when multiple Fathomless values are used in sequence

## Version 1.0.0-rc3

- Added support for labels & narrative checks
- Grid HUD is visible from actor sidebar
- Fisher history table can now be edited
- Relocated hit location, meltdown, scan toggle buttons to the sheet sidebar
- Added injury, Touch of the Deep, and repair cost buttons to fisher sheet
- Fish that have not been scanned will have their grid HUD appear in dark mode
- Rotated hook icons
- Fixed initiative formula
- Fixed a CSS conflict with Bar Brawl
- Added "Frenzy" as an alternate spelling of Frenzied condition
- Added a catch counter drag-and-drop to reel messages
- Fix a bug where all users would attempt to calculate ballast when GM creates a fish
- Chat message roll mode will now be applied to system-specific messages

## Version 1.0.1-rc2

- Fix a bug where conditions would not apply for non-owners
- Fix a bug where sheet would not show updated stats if open when a condition is applied
- Fix a bug where sheet button for scanning fish would also roll a meltdown
- Added elevation ruler integration

## Version 1.1.0-rc1

- Identify items via json string keys, to allow better handling of non-alphanumeric characters in item names
- Fix a bug where actor sheets would not close

## Version 1.1.0-rc3

- Fix migration of existing actors and items to string keys
- Fix sheets not updating after an internal breaks

## Unreleased

Compatibility with Foundry v13 and v14. Foundry v12 is no longer supported: stay on 1.1.0-rc3.

- Windows and sheets moved to ApplicationV2; `template.json` replaced with data models
- Attribute modifiers from v12 worlds are converted when the GM first loads the world, which can take a while in a large one. Have the GM load it before any players
- Unlinked tokens in a v12 scene that is kept in a compendium are not converted. Import the scene before updating to v13
- Requires Token Action HUD Core 2.1 and Status Icon Counters 3.0.4 or later (3.1 on v14)
- Movement ruler uses Foundry's own token ruler in place of the Elevation Ruler module, and counts custom Speed and conditions
- Importing a character again keeps spent repair kits, core and marbles, with an option to refill them
- Initiative ties count custom Speed
- Cards can be dragged from one actor's sheet to another
- A fisher's description is edited in its own window, and its secret sections are hidden from players who do not own it
- Grid HUD follows the sidebar when it opens or closes
- Ballast tokens are placed to the left when there is no room on the right
- Fix a bug where dropping or breaking several internals quickly could lose modifiers
- Fix a bug where a new actor's sheet would not open after creating it
- Fix a bug where custom ballast was shown twice on the sheet
- Fix a bug where a condition with no counter could turn totals into `NaN`
- Fix a bug where overwriting a file in the .FSH Manager could drop others from its list
- Fix a bug where locking the grid HUD with no grid on show hid every later one
- Fix a bug where conditions changed quickly on an unlinked fish or its ballast token could be lost from both
- Fix a bug where an unlinked fish's existing conditions were not copied to a new ballast token, and were then lost from the fish
- Fix a bug where the grid HUD covered the scene controls in the Top Left and Bottom Left positions
- Fix a bug where the grid HUD's text ran past its bottom edge for a fish
- Fix a bug where removing a condition just after adding it could leave totals without the other conditions
