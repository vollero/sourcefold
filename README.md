# Sourcefold

Sourcefold opens direct links to source files in a read-only Chrome viewer. Follow a link to a C, C++, Python, YAML, JavaScript, TypeScript, JSON, CSS, shell, TOML or Markdown file to see syntax highlighting and line numbers. **Copy code** copies the entire displayed file. **Save text** writes a UTF-8 copy with the displayed filename.

## Try it

1. Install Node.js 22 or later, then run `npm ci` and `npm run build` in this checkout.
2. Open `chrome://extensions` in Chrome 128 or later. Enable **Developer mode**, choose **Load unpacked**, and select `dist/extension/`.
3. Open the [example Python file](https://raw.githubusercontent.com/vollero/sourcefold/main/tests/fixtures/word_count.py). Use **Copy code** and paste into a text editor.

Click the Sourcefold toolbar button, paste a raw HTTP or HTTPS link into **File URL**, and choose **Open URL**. You can also right-click a link and choose **Open link in Sourcefold**. Both commands follow redirects and read the server’s suggested filename, so a link such as `/download?id=42` can open as `main.cc` or `guide.md`. If the server requires sign-in, choose **Open original URL** to use your browser session.

To try Markdown, open the [raw Sourcefold README](https://raw.githubusercontent.com/vollero/sourcefold/main/README.md) or a local `.md` file. Choose **Preview** to read the formatted document with headings, links, lists, tables, and highlighted code blocks. Choose **Source** to return to the original Markdown. Copy, save, and line-range snapshots use the source in either view. Images display their description until you choose **Show images**. Relative links and images resolve from the Markdown file. Embedded HTML appears as text.

YAML highlighting covers `.yaml`, `.yml`, `.raml`, `.eyaml`, `.sublime-syntax`, `.clang-format`, and `.clang-tidy`. Sourcefold also recognises INI (`.ini`), Java properties (`.properties`), HCL and Terraform (`.hcl`, `.tf`, `.tfvars`), and Protocol Buffers schemas (`.proto`). These formats work with raw web links and local files.

## Inspect binary files

Binary links follow Chrome’s normal open or download behaviour. To inspect a web file’s bytes, right-click its link and choose **View link as hex in Sourcefold**. For a local binary, click the toolbar button and choose **Open file as hex**. If you already selected a binary through **Open file**, choose **View as hex** to inspect it.

Each row shows the offset, 16 hexadecimal bytes, and printable ASCII. Use **Previous**, **Next**, or **Byte offset** to navigate. Enter a decimal offset or prefix a hexadecimal offset with `0x`. **Copy page hex** copies the visible page and **Save binary** writes the complete byte sequence. For web links, the viewer retrieves the file from the original URL without cookies or a referrer. For a link that requires a login, open a downloaded copy with the file picker.

## Adjust the viewer

Choose **Refresh** to read the latest version in place, or enable **Auto-refresh** to check every five seconds while the viewer tab is visible. Your Markdown view, wrapping, font size and zoom stay selected. If a read fails, the last version stays on screen and automatic checks pause. Use **Refresh** to retry.

**Open file** uses a read-only file handle when the browser supports it, so edits saved on disk appear on refresh. With the fallback file chooser, **Refresh** asks you to select the file again. In Markdown **Preview**, each fenced or indented code block has a **Copy block** button that copies its contents with whitespace intact.

Turn on **Wrap lines** to fit long lines to the code panel. Each source line keeps its number, and copying, saving, and selecting a snapshot range use the original line breaks. Choose **Font size** to resize the code or **Viewer zoom** to scale the entire interface. Each file opens with wrapping off, automatic font size, and 100% viewer zoom.

## Save a code snapshot

Click **Snapshot**, choose the first and last lines, then click **Save PNG**. The image includes the filename, original line numbers, and the colors of the current viewer theme. A range from line 4 to line 12 of `settings.yaml` saves as `settings.yaml-L4-L12.png`. On sandboxed hosts such as raw GitHub, right-click the preview and choose **Save image as…**.

Files up to 200 lines start with the whole file selected. Longer files start with the first 40 lines. You can change either endpoint before saving.

## Open a file from your computer

Click the Sourcefold toolbar button and choose **Open file**. Recognised source files open with syntax highlighting, Markdown includes the **Preview** switch, and other text files open as plain text. The picker can read the file you select. To resolve relative Markdown links and images from the file’s directory, open its local URL using the steps below.

Open `chrome://extensions`, choose **Sourcefold → Details**, and turn on **Allow access to file URLs**. If you already loaded an older unpacked build, click **Reload** on Sourcefold first.

Press **Ctrl+O** (**⌘O** on macOS) and select your file, or paste its `file:///` URL into the address bar. For example, `file:///home/alex/project/settings.yaml` opens the local YAML viewer. Chrome redirects that tab to Sourcefold, which reads the selected file on your device. You can turn file access off again in the same settings.

## How links are handled

Chrome checks the HTTP(S) URL of a top-level GET navigation for a supported filename suffix. For matching text and generic download responses, a Manifest V3 rule lets Chrome display the response as plain text, including when a server sends it as an attachment. The viewer highlights the text Chrome has already loaded. The original URL, query parameters, browser history and server authentication stay part of the navigation.

For a download link with a supported suffix in its URL, Chrome opens the viewer in the link’s usual tab. A same-origin link such as `<a href="/export" download="main.cc">` also opens automatically. Sourcefold opens that file in a new viewer tab. These named exports, the toolbar URL field, and the source context menu fetch the resource without cookies or a referrer.

If a download’s filename appears only in the response headers, use **Open link in Sourcefold** or paste the URL into the toolbar viewer. On code-hosting sites, use the raw file link. HTML pages, archives, embedded scripts, and JavaScript-generated blob downloads keep their usual behaviour. Site access can be adjusted from Chrome's extension settings.

The viewer follows the system light or dark theme. Files over 160,000 UTF-16 code units or 5,000 lines open as plain text. Copying and saving operate on decoded text, including the browser's line-ending normalization. On sandboxed hosts such as raw GitHub, **Save options** provides a link for Chrome’s native save command. Use Chrome's **Save link as** on the original link when you need the original bytes.

## Development

- `npm test` checks the file-matching rules.
- `npm run package` builds the extension and produces `dist/sourcefold-0.8.0.zip` using Python 3.
- For a real-browser check, run `npx playwright-core install chromium`, then `npm run build` and `npm run test:browser`. Linux CI installs browser system dependencies as well. The test saves a 1280 × 800 screenshot of the running viewer.
- To add a language, update `src/formats.mjs`, its bundled Prism grammar dependencies, and the MIME rules where necessary.
- To publish a GitHub Release, push an annotated tag matching the package version (for example, `v0.5.0`). After the Chromium checks pass, the release uses the tag annotation as its notes and attaches the tested ZIP.

Highlighting uses [Prism](https://prismjs.com/) bundled with the extension. Sourcefold processes filenames and source text on the device. [Privacy policy](PRIVACY.md)
