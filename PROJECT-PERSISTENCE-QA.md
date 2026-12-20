# COLORLESS project persistence QA

Run these checks on the deployed preview using iPhone Safari as well as a desktop browser.

## Project storage
- Upload a photo and confirm a new card appears under Recent projects.
- Confirm the editor opens with the uploaded reference.
- Change the project grid (columns, rows, colour, opacity, numbering) and wait for the save indicator to show "✓ Saved".
- Return to Home, reopen the project, and verify the image and all grid settings are restored.
- Rename is not currently part of this release; project deletion remains explicit and user initiated.
- Confirm older projects remain in Recent projects after creating more than twelve projects.

## Crop
- Open Crop, move the crop frame, resize each corner, and try Free, 1:1, 5:4, 4:5, 3:2, and 16:9.
- Switch to another tool, return to Crop, and confirm the crop frame is retained.
- Leave the editor, reopen the project, and confirm the unfinished crop frame is retained.
- Apply the crop, leave the editor, reopen the project, and confirm the cropped image is retained.
- Undo the applied crop and confirm the prior image returns; redo and confirm the crop is reapplied.

## Undo and redo
- Change a grid setting, apply a filter, and apply Simplify.
- Undo each operation and confirm the prior state returns.
- Redo each operation and confirm the edited state returns.
- Undo once, make a different edit, and confirm the redo branch is cleared.
- Close the tab, reopen the project, and confirm both Undo and Redo remain available and behave correctly.

## Safari lifecycle and storage
- Wait for the save indicator to show "✓ Saved" before closing the tab.
- Reopen Safari and the COLORLESS site, then reopen the project.
- Confirm the photo, grid, crop state, and edit history are restored.
- Repeat after backgrounding Safari and returning to it.
- Test storage quota failure and confirm the UI reports a save failure rather than silently claiming the project was saved.

## Important storage boundary
Projects are stored locally in the browser's IndexedDB. They persist across normal Safari sessions on the same device and browser profile, but are not cloud-synced between devices. Clearing Safari website data or using a private-browsing session can remove or prevent persistent storage.
