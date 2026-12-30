<!--
Release notes for public releases, newest first. Each release is a "## <version>" section, and the
release workflow publishes the section whose version matches the tag. Add the next release's
section at the top before tagging; the release fails if the section is missing or empty.
Text inside comments like this one is not shown on GitHub.
-->

## 1.8.33
### Check these after updating
- "Rename existing folder notes" no longer gives folder notes an empty name after a fixed name such as `index` (#384, thanks @ysfce). Notes lost that way are still in their folders, as a file named `.md`: show hidden files in your system's file manager and rename it to `<folder name>.md` to get the note back
- Enter now confirms the dialogs for deleting, replacing and creating folder notes
- A list item of your own that embeds a note with a hidden overview link list is no longer hidden

### Folder overview
- Fixed overviews in the list style making Obsidian slower each time they were drawn (thanks @kriss-spy)
- "Auto-update links without opening the overview" now also covers new, renamed and moved notes, and works if no note was open at startup
- "Collapse all in the tree by default" now works when an overview is first drawn, and overviews without a style of their own use the default style
- In the reading view, a list of your own right before or after a hidden overview link list is no longer hidden
- A click on a link in an overview at the start of a callout now opens the note, not the settings of the overview
- The folder field now suggests all folders, not only those among the first 100 files. So does the one in the settings of excluded folders

### Creating and renaming
- Fixed creating a folder note from a selection or a file, which could take over an existing note or folder, or put the file into a second folder of the same name
- If a folder note cannot be created, also automatically, a notice now says so, and the selected text stays as it is
- Fixed "Auto-create on folder creation" staying off after an error, and new folders getting no folder note after the file type dialog was closed once
- "Create folder note for every folder" now goes on after a folder that fails, and leaves out the subfolders of the templates folder
- Fixed the missing name fields of "Rename existing folder notes"
- "Rename existing folder notes" and "Switch storage location" now name the notes that could not be renamed or moved, instead of only saying that they are finished
- Renaming a folder in the file explorer no longer saves its title from Front Matter Title as its name (#401, thanks @HurrairaBaloch)
- If a folder cannot be renamed after its folder note was renamed, the note gets its old name back, and a notice says so (#364, thanks @HurrairaBaloch)

### Settings and file explorer
- "Hide folder note name in the path" now works for canvas and base folder notes too (#366, thanks @Fisherman121)
- A changed name, file type or storage location now shows in the file explorer without a restart
- A whitelisted pattern now has the toggle "Hide folder note in file explorer"
- "Remove folder from excluded folders" now says which parent folder or pattern still excludes the folder
- The dialog for a custom file type adds the type only with "Add" or Enter, and "Don't ask again" no longer counts if the dialog is canceled
- Dragging a folder into a note works if no note was open at startup, and turning the plugin off now stops all of it

## 1.8.32
### Check these after updating
- Removed the setting "Deleted folder notes". Deleted folder notes now go where Obsidian's own setting "Deleted files" (under "Files and links") says, like any other file. Check that setting if yours differed: if Obsidian is set to delete files permanently, folder notes are now deleted permanently too (#375)
- A whitelisted pattern now applies only to the folders it matches. Before, its options applied to every excluded folder, so other excluded folders may behave differently now
- Excluding or whitelisting `/` with its subfolders now covers every folder, not only the top-level ones

### Creating, renaming and deleting
- Fixed "Delete folder notes when deleting the folder", which did nothing: the folder note is now deleted with its folder
- Fixed the "Create ... folder note for this folder" commands and "Turn into folder note", which could give the old folder note the wrong file type, such as a canvas with Markdown text inside
- Fixed "Turn into folder note" for excluded folders, where it could rename the folder instead, and for detached folder notes, which it renamed instead of attaching them again
- Fixed renaming a folder note at the top level of the vault, stored next to its folder: the folder is now renamed too
- Fixed a moved note that jumped back to its old folder
- Fixed folder names with `$&` in them, and folder names that repeat a part of the folder note name
- Fixed folders that looked like they have a folder note, or didn't, after a note was renamed, moved or deleted

### Excluded folders
- "Disable folder name sync" now also works when an excluded folder is renamed
- Excluding `Notes/Work` with its subfolders no longer covers folders inside `Notes/Workshop`
- The collapsing options of excluded and whitelisted folders now work, and so does "Hide folder note in file explorer" of a whitelisted folder
- If several entries cover the same folder, the lowest one in the list counts, and a folder counts more than a pattern. The settings now say so
- Fixed moving, emptying and deleting entries in the lists

### Path, tabs and titles
- Fixed Obsidian freezing on a click on a folder in the path above a note, after its folder note was deleted
- Fixed "Hide folder note name in the path" also hiding the title of ordinary notes
- Fixed tabs of ordinary notes showing the folder's name, and "Display folder name in tab title" not turning off at once in Obsidian 1.13 and later
- "Focus existing tab instead of creating a new one" now also finds canvas, base and PDF folder notes, and tabs restored at startup
- Folder names from the Front Matter Title plugin are now applied at startup on Obsidian below 1.6.6 too

## 1.8.31
- Fixed the underline of folders with a folder note, which was missing on iOS and iPadOS below 26.2 since 1.8.29 (#383, thanks @BalderSKY)
- Fixed the two deprecated API warnings Obsidian's automated plugin review reported for 1.8.29

## 1.8.30
- Folder names from the Front Matter Title plugin are now applied reliably on startup, and restored when another plugin or a file explorer refresh resets them (#168, #365, thanks @Moyf)
- Fixed two of the remaining warnings Obsidian's automated plugin review reported for 1.8.29

## 1.8.29
- Fixed the remaining issues Obsidian's automated plugin review reported for 1.8.28
- New public API for other plugins: `plugin.api` with `getEnabledFolderNote` and `convertNoteToFolderNote` (#334, thanks @Moyf)
- Removed `!important` from the styles; no visual change, except that the explorer-style folder overview again hides the collapse arrow of a folder that holds only its folder note

## 1.8.28
- Fixed the issues Obsidian's automated plugin review reported for 1.8.27

## 1.8.27
- Fix for #93: no more freezing when moving or renaming large folders
- Fix for #331: folder notes sometimes not opening on folder click
- Fix for #287: overview links disappearing from the graph view
- Fix for #330, #332, #315, #335, #283, #345, #309, #337
- Fixed folder overviews making Obsidian laggy over time (#353)
- New advanced setting "File explorer reveal margin" (#274)
- Settings now support Obsidian's new settings API, with sub-pages for each section
- New "Include subfolders" toggle for exclude patterns, so a pattern also covers the subfolders of a matching folder (#362, thanks @mnaoumov)
- Folder overview: fix for #356, the title showing up even when "Show the title" is off
- Folder overview: sort by the Front Matter Title when that integration is enabled

## 1.8.26
Fix for #328

## 1.8.25
Small fix for plugin not loading on some mobile devices.

## 1.8.24
- Fix for #274
- Fixed an issue with the option to hide the folder note name in the path
- Fixed many issues reported by the ESLint plugin from Obsidian
- Fixed a bug where when you had auto-create for folder notes enabled non-supported file types would trigger an auto folder note creation

Transition to the new settings api is coming soon

I've also enabled GitHub Sponsors on my profile

## 1.8.19
- Option to hide folder note name in the path and only show the folder name when the folder note is currently open
- Fix for #312
- Fix for #306
- Fix for #284
- Fix for #304

## 1.8.18
- Fix #296
- Fix #293
- Fix #300
- Make.md integration (#299)
- Option to use wiki links in folder overviews

More updates coming in a month and maybe I'll fix #284 in the next few days

## 1.8.17
- Remove empty command on mobile
- Update folder overview (real) link list in the background so that you don't have to keep the file open in order to update the links in the graph view
- Added .base as a default file type option
- Fix #275
- Fix #258 / #256
- Fix #256
- Fix #268
- Support folder overview in a callout

I've created two channels for beta users and also a role on the discord.
For the people who donate to me on ko-fi I've also create a role and a channel.
https://discord.gg/4UQEDfQmuH

## 1.8.16
- Fix #259
- Fix #253
- Add information about why you can't select a template file when you use templater & don't have the templates folder plugin set

## 1.8.15
- Fix #256
- Fix duplicated template using templates
- Frontmatter title plugin integration for the folder overview feature

## 1.8.13
- Fix #248
- Fix #250
- Fix https://github.com/LostPaul/obsidian-folder-overview/issues/16

## 1.8.12
- Fixed https://github.com/LostPaul/obsidian-folder-overview/issues/14 (when you had a large overview and scrolled in reading mode it disappeared after some time)

## 1.8.11
- Links from the folder overview can now appear in the graph view when the option "use actual links" has been enabled
- Added "Edit folder overview" to the context menu when right clicking on a folder overview
- Added a notice when using "Insert folder overview" for the first time, with information about the feature

## 1.8.10
- Fix #247
- Fix choose folder note type modal

## 1.8.8
- Fixed issue where the folder path couldn't be changed in folder overview
- Removed Enter key listener to caused accidental file openings

## 1.8.7
### Folder Notes v1.8.0 Public Update
- Performance improvements especially for larger vaults
- Fixed css issues with some themes
- [Folder overview](https://lostpaul.github.io/obsidian-folder-notes/Folder%20overview/) is now a separate plugin (but you don't need to install it to use it, to have the folder note plugin installed is enough to use it and you need to have the folder notes plugin installed to use the folder overview plugin)
- Added a few confirmation modals to avoid accidental actions
- You can now detach folder notes from folders to move them somewhere else and stop the name sync
- Hide/show individual folder notes in the file explorer
- Override excluded folders with a whitelist
- Fixed a few bugs
- Updated the docs & setting description/title names

[I also created an discord server](https://discord.gg/4UQEDfQmuH)

## 1.7.35
Small change that makes it possible to use the plugin and https://github.com/LostPaul/obsidian-folder-overview at the same time.

## 1.7.32
- Fix for #148 & #156

## 1.7.31
- Fix the template path issue (#146)
- Fix the collapse icon style issue (#148)

## 1.7.30
- Fix style loading issues with the latest Obsidian version (see #145)

## 1.7.26
- You can choose now if you want to move folder notes to the Obsidian/System trash or if you want to permanently the folder note
- and you can also renable the modal that asks if you want to delete the folder note exactly like it's possible in Obsidian for the normal files
- This also fixes #142 as well as #120

Sorry again for only a minor update again but it was necessary because of the more serious bug.
But I'm currently working simultaneously on a beta version that will include some bigger changes.

New updates shouldn't take too long anymore in the feature because I've changed the way I can release changes, now there's a branch only for beta updates and if I need to release an urgent change I can now just update the last release in a different branch without having to change anything in the main branch or in beta branch. This means I can more easily and faster fix bugs without also releasing other features.

## 1.7.22
- Removed unnecessary console.logs to fix #107

More useful updates coming soon 👀

## 1.7.20
- Fixed excluded folders path bug and style reload issues

## 1.7.14
- Fixed #84

## 1.7.12
- Fixed #81
- Fixed collapse icon hiding even though the folder is not empty
- Changed the code structure a bit

## 1.7.11
- Fixed #79
- Removed setting headers for each tab in the plugin settings

## 1.7.10
- Fix active file class getting applied to normal folders with no folder notes

## 1.7.9
- Fix hide collapse icon feature
- Option to use folder name in the tab title instead of the note name
- Add active file class to newly created folder notes

## 1.7.5
- Added option to hide collapse indicator when a folder has no other files than the folder note #51

## 1.7.4
- Copy Obsidian URL from folder note through the folder #77

## 1.7.3
- Fixed right click #76

## 1.7.2
- The middle click from your mice now opens a file in a new tab (#74)

## 1.7.1
- Added default settings for excluded folders
- The documentation has been updated with almost all the major features

**Full Changelog**: https://github.com/LostPaul/obsidian-folder-notes/compare/1.6.0...1.7.0

## 1.6.16
- Option to open folder notes only with ctrl/alt and collapse the folder with the normal click
- Fixed ITS theme style bug for the folder overview #53
- Fixed an issue with the disable collapsing setting
- Fixed an issue that the bold/italic styles went away after restarting Obsidian

## 1.6.15
- Show hover popup when using ctrl on folder notes

## 1.6.14
- Fix template issue #68
- Added option to folder overview to remove collapse icon when a folder note has no other files#69

## 1.6.13
- Added a "helpUrl" in the manifest to support the [HelpMate plugin](https://github.com/TfTHacker/obsidian42-HelpMate)

## 1.6.11
Fix #63

## 1.6.10
Fix #64

## 1.6.9
Fix #58

## 1.6.8
- Fixed the issue #35 and a issue when renaming all folder notes
- The plugin now creates a command for every supported folder note file type, as an actual command and in the context menu
- Fixed issue #57

## 1.6.6
Fixed #56

## 1.6.5
- Bold and cursive options for the name of folder notes in the path and file explorer
- Fixed a few bugs

## 1.6.3
- Fixed the second issue of #53
- Fixed an issue with the create folder note command

## 1.6.2
- Fixed a template bug

## 1.6.1
- Fixed a bug with Excalidraw

## 1.6.0
- Support for Excalidraw and unlimited other file extensions
- Option to choose the file extension before creating a new folder note
- Template support for every extension including Excalidraw

## 1.5.15
- Fixed issue with the core template plugin
- Two new commands
- One for inserting a folder overview in a note
- and the other one for creating a new folder from a selected text

## 1.5.14
- Fixed #49

## 1.5.13
- Tabs for the settings page
![RjA1e8XrWOte8iNRhg6M](https://github.com/LostPaul/obsidian-folder-notes/assets/70213368/28bbf2b9-56f5-47f1-aeb8-3f3f29515fb5)

## 1.5.12
- Fix turning canvas into markdown note
- Exclude source file in the folder overview

## 1.5.11
- Fix sort after issues and missing edit overview button bug

## 1.5.10
- Fix for a sort after bug and included file types bug

## 1.5.3
### Folder overview updates
- Explorer style
- Show folder notes option
- Sort files by separation of for example name and ascending
- Change the folder for the overview and not only show it for the folder of the current note
- Change the defaults for the overview in the plugin settings
- Edit overview button when there are no files/folders displayed
- Fixed some bugs

### Other updates
- Created a few new files that you can for example access through ctrl + p
- Turn note into folder note
- Create new folder in the parent folder of the current active note and make the active note the folder note of it
- Create/Delete/Open folder note for the parent folder of the active note

## 1.4.9
Fixed another bug with excluding folders in the folder overview

## 1.4.8
- Fixed one bug where you couldn't use * to exclude folders

## 1.4.7
- Exclude folder from the folder overview

## 1.4.6
- Create folder notes for existing folders with one button
- Ignore folders with the excluded folder feature
- The feature also supports regex

## 1.4.5
- Fixed one bug with the front matter title plugin integration

## 1.4.4
- Fixed style of excluded folder list

## 1.4.3
- Support for the front matter title plugin (https://github.com/snezhig/obsidian-front-matter-title)
- It allows you to change the name of a folder in the file explorer and in the path above a note
- Disable it for the file explorer or the path in the folder notes settings
- When you for example have set the name "test" with the front matter title plugin for a folder note the folder automatically also changes to the same name


https://github.com/LostPaul/obsidian-folder-notes/assets/70213368/fb0e94ce-a774-4477-8344-455ec23a95fb

## 1.4.1
- Dropdown option to include every file type in the list at once
- Fixed a bug where one setting in the modal for the folder overview didn't get removed correctly

## 1.4.0
- Option to show subfolders from the current folder in the list
- More file types supported in the dropdown for the included file types in the folder overview
- Option to show folders without files in the list

## 1.3.9
- {{foldername}} variable for the folder overview title

## 1.3.8
- Insert folder overview command
- Fixed style bug with theme
- Sort by created/modified with asc option

## 1.3.7
- Sort by option
- Fix empty folder overview settings modal

## 1.3.6
- Folder overview codeblock (grid style soon)
- Submenu support for file/folder commands (can be toggled off in the settings)
- Improved renaming for the storage option outside folders
- Option to move folder notes with folders
- Fixed a bug where create folder note would delete the file contents

## 1.3.4
- Create folder note now works on notes and it creates a folder and turns the note you used it on into a folder note for the new folder
- Turn into a folder note now asks if you want to rename the existing folder note if there is one and you used it for the first time


![xeQoG8JRsF1dBuQysquW](https://github.com/LostPaul/obsidian-folder-notes/assets/70213368/b4c98cb1-c595-4c5c-bc3f-fa86d2efd305)

## 1.3.1
- Create folder notes through text in notes just like normal links
- Turn existing notes into folder notes even when the folder already has a folder note
- Open folder notes through a button in the menu when you right click a folder
- Fixed delete folder note button

https://github.com/LostPaul/obsidian-folder-notes/assets/70213368/5d19e399-e868-4470-927f-255cad143745

## 1.2.5
- Exclude folders by using regex or wildcards

Check out the settings page for more information
- Add {regex} at the beginning of the folder name to use a regex pattern.
- Use * before and after to exclude folders that include the name between the *s.
- Use * before the folder name to exclude folders that end with the folder name.
- Use * after the folder name to exclude folders that start with the folder name.

## 1.2.4
- Store folder notes either inside their folder they belong or in the parent folder
- Switch the storage location in the settings by using the dropdown and the button to move existing folder notes
- When you disable the option to open folder notes through the path the observer no longer listens for updates which means theoretically the performance is slightly better
- Fixed some bugs

## 1.2.3
- Fixed outline style issue
- Added funding url and splitted function in multiple files

## 1.2.2
- Use the accent color in the settings instead of purple

## 1.2.1
Thank you for 1000 downloads, you're now able to support my work by donation through https://ko-fi.com/paul305844
- Canvas is now supported as a folder note
- You're now able to change the folder note file name to something like {{folder_name}}_index in the settings
- Fixed some bugs and improved some functions slightly

## 1.2.0
- Option to open folder notes always in a new tab instead of having to use ctrl all the time
- Improved setting names and descriptions of them

## 1.1.9
- Fixed styling issue with folder icons in the Anuppucin theme
- Css classes now get loaded when you enable the plugin for the first time

## 1.1.8
Added a notice for the template path in the settings.

## 1.1.7
Fixed the bug where you couldn't open folder notes through the path when you tried it from a file that was located in on of the first folders in the path of the vault.

## 1.1.6
You are now able to open existing folder notes in a new tab with ctrl and clicking on the folder note or with whatever key you're using to open notes in a new tab.

## 1.1.5
- Allow users to open folder notes in a new tab with ctrl

## 1.1.4
- Create & open folder notes through the path
- Enable/Disable underlining of folder names in the path by using the plugin settings
- Enable/Disable opening of folder notes through the path

https://user-images.githubusercontent.com/70213368/233779948-7eb68ed9-0cba-47ea-9525-250fdae42f29.mp4

## 1.1.3
Folders new get focused in the file explorer if you click on them and if they have a folder note.

Now
![Md6a2Ul4dAv1IlxsAOsi](https://user-images.githubusercontent.com/70213368/231743233-fe336c9e-7e0d-4c44-9edb-734f012e6522.gif)

Before
![2R9cDxquN1oWVcND2pTh](https://user-images.githubusercontent.com/70213368/231743270-32650900-42cb-4a36-8ae2-07f5187db9e2.gif)

Thanks for the PR, @cdloh

## 1.1.2
- Styles now work from startup and are applied correctly regardless of file explorer status (ie if the child is shown / expanded) and automatically updates styles when files change.

- File Renaming is now handled in a few more scenarios.

- Excluded folder now correctly cascades to more than one folder down.

Thanks for the PR, @cdloh

## 1.1.1
- Changed naming of css class that prevents collapsing of folders when clicking whitespace
- The same class now also gets added on plugin load
- Css classes that got added to the document body now get removed when the plugin gets unloaded

## 1.1.0
- The macOS cmd key is now supported for creating folder notes with cmd + click
- Folders that have folder notes now get instantly underlined when you ctrl//cmd/alt + click on a folder name

## 1.0.11
You can now toggle in the settings if you want the folders to collapse when you click on the whitespace around of the folder name

## 1.0.10
- Update styles.css

## 1.0.9
Fixed folder note name syncing issues and also excluded folder paths syncing issues.

## 1.0.8
Fixed some folder note name sync issues

## 1.0.7
- No release notes

## 1.0.6
- Fixed folder name sync issues

## 1.0.5
- Fix folder name sync bug for subfolders

## 1.0.4
Fixed the issue where you couldn't create a folder note using the menu that gets displayed when you right click on a folder (#2)

## 1.0.3
- Update styles.css
- Update deleteConfirmation.ts
- Delete confirmation modal mobile support
- Update README.md
- Update README.md
- Update README.md
- Delete folders.png
- Update main.ts
- Update main.ts
- Underline folder names that have folder notes
- Update deleteConfirmation.ts
- Delete folder note confirmation modal
- Delete folder note modal

## 1.0.2
- Create folder note button

## 1.0.1
- Update settings.ts
