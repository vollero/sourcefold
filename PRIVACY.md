# Sourcefold privacy policy

Sourcefold uses the URL of the current page and the destination of a clicked download link to identify source files. Chrome applies its built-in request rules to matching navigations. Sourcefold reads the displayed filename, host, character encoding, and source text to show the file and apply syntax highlighting. This processing takes place on your device.

If you enable Chrome’s **Allow access to file URLs** setting, opening a supported local source file lets Sourcefold use its path to read and display it on your device. Chrome may include the local path in the viewer tab’s URL and history. You can revoke file access in the extension details at any time.

When you open a web link, Chrome contacts the host you chose using its normal navigation behavior. Sourcefold bundles its highlighting and Markdown preview code locally. Choosing **Show images** in a Markdown preview allows Chrome to request the referenced images from their hosts, without a referrer. Links in the preview open only when followed. Sourcefold sends no source files or browsing records to the developer. It has no accounts, advertising, tracking, or extension storage.

When you paste a URL, choose **Open link in Sourcefold**, or click a download link recognised by its suggested filename alone, Sourcefold retrieves the resource without cookies or a referrer. It reads the response’s filename and character encoding to display the source. The viewer tab URL and browser history can include the original web URL and suggested filename.

**Refresh** reads the current source again. Enabling **Auto-refresh** repeats the read every five seconds while the viewer tab is visible. For ordinary web navigations the request uses the site's same-origin session. For sandboxed source pages and URLs opened by the toolbar or context menu it omits cookies and the referrer. For a file opened with the native picker, the tab can keep a read-only handle to the selected file while it is open.

Preview data lives in the page while it is open. **Copy code** writes the displayed source to the system clipboard. **Copy block** writes the contents of the selected Markdown code block. Both run when you click the corresponding button. **Save text** creates a local text file when you click it. **Snapshot** renders the selected code lines and filename into a PNG on your device. You control saved images and text copies through your filesystem and clipboard. Chrome manages its own history, cache and downloads according to your browser settings.

When a binary file opens in hex view, Sourcefold retrieves its bytes from the web URL without cookies or a referrer. The viewer tab URL can contain the file URL. The link context menu lets you select other web files to inspect. Files selected through **Open file** are read on your device. **Copy page hex** copies the displayed bytes as text and **Save binary** writes a local copy of the complete file.

Sourcefold uses information from Chrome APIs solely to display source files and support copying and saving them. Its use of this information complies with the Chrome Web Store User Data Policy and its Limited Use requirements.

For privacy questions, [contact the maintainer through the project](https://github.com/vollero/sourcefold/issues). Issues are public.
