# Sourcefold privacy policy

Sourcefold uses the URL of the current page and the destination of a clicked download link to identify source files. Chrome applies its built-in request rules to matching navigations. Sourcefold reads the displayed filename, host, character encoding, and source text to show the file and apply syntax highlighting. This processing takes place on your device.

If you enable Chrome’s **Allow access to file URLs** setting, opening a supported local source file lets Sourcefold use its path to read and display it on your device. Chrome may include the local path in the viewer tab’s URL and history. You can revoke file access in the extension details at any time.

When you open a web link, Chrome contacts the host you chose using its normal navigation behavior. Sourcefold uses that response and bundles its highlighting code locally. The extension sends no URLs, file contents, browsing records, analytics, or other user data to the developer or third parties. It has no accounts, advertising, tracking, or extension storage.

Preview data lives in the page while it is open. **Copy code** writes source text to the system clipboard when you click it. **Save text** creates a local text file when you click it. **Snapshot** renders the selected code lines and filename into a PNG on your device. You control saved images and text copies through your filesystem and clipboard. Chrome manages its own history, cache and downloads according to your browser settings.

Sourcefold uses information from Chrome APIs solely to display source files and support copying and saving them. Its use of this information complies with the Chrome Web Store User Data Policy and its Limited Use requirements.

For privacy questions, [contact the maintainer through the project](https://github.com/vollero/sourcefold/issues). Issues are public.
