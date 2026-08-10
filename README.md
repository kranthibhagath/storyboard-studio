# Storyboard Studio - Single Codebase

This is the same Chrome Extension codebase. The current milestone is **Story -> Character Bible**.

Workflow:
1. Open the existing story in ChatGPT Web.
2. Open Storyboard Studio.
3. Select/create a PC project folder.
4. Click **Import from ChatGPT**.
5. Go to **Assets**.
6. Click **Extract Characters**.
7. The extension sends a structured character-extraction prompt to the visible ChatGPT page.
8. ChatGPT returns `CHARACTER_JSON_START ... CHARACTER_JSON_END`.
9. In the ChatGPT section click **Read response**.
10. Click **Apply character JSON**.
11. Character cards are created and each character is saved to:
   `characters/<character-id>/character.json`
12. Click **Reference** on a character to send its Character Bible to ChatGPT for a reference image.

Character Bible includes:
- name
- role
- story importance
- age
- gender
- appearance
- clothing
- personality
- relationships
- story description
- visual prompt
- negative prompt

Architecture remains fixed:
- Chrome Extension / Manifest V3
- Plain HTML/CSS/JavaScript
- File System Access API for PC storage
- ChatGPT Web
- No OpenAI API
- No backend
- No IndexedDB for project data

Future changes should modify this same codebase.
