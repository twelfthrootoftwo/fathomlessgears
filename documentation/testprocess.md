## Testing

### Local

1. Import latest .fsh, check all expected types (frame, pc/npc internals, size categories) have imported
2. Create PC and NPC

#### Attributes

3. Assign frame to PC, size to NPC, reload, check attributes have saved
4. Assign attribute & resource internals to PC, reload, check attributes have saved
5. Break attribute & resource internals, reload, check attributes have saved & internals are broken
6. Repair internals then rome, reload, check attribtues have saved

#### Interaction

7. Give PC and NPC attacking internals & active internals
8. Place tokens on a scene, make targeted rolls in both directions, check internal attacks print properly & size categories are detected
9. Trigger internals from sheet and HUD
10. Trigger location roll from sheet and HUD
11. Place multiple NPC copies, select all, run weight calc script

### Local (Player)

12. Log in as player, check no access to NPC
13. Scan NPC token, check player now has access to token sheet but can't interact
14. Check breaking NPC internals creates message for player
15. Revoke scan, check player loses access to token sheet
16. Check breaking NPC internals doesn't show message for player

### Online

17. Test performance assigning frame & internals

### Foundry versions

Run the above on both v13 and v14, in light and dark themes, with the console open. Reload with the browser cache disabled after each update. Also check:

18. Open an item sheet from the sidebar and from a compendium, rename the item, reload, check the name has saved
19. Edit a name, a resource and a custom modifier on a sheet, reload, check they have saved
20. Drop three internals quickly, then break two quickly, check every modifier is counted
21. Import the same Gearwright file twice, check nothing doubles and spent resources are kept unless Refill is ticked
22. Add and remove a condition with the sheet open, check the totals update
23. Roll an injury and a Touch of the Deep, drag them to the history table, then heal, move and delete them
24. Roll while Focused, check it clears once
25. Hover an actor on the map and in the sidebar, check the grid HUD is fully on screen, then lock and unlock it
26. Move a token past 1x and 2x its Speed, check the ruler colours change, including with Slowed
27. Use every Token Action HUD category, and right-click an item to open its sheet
