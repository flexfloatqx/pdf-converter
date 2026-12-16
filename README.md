# PDFCraft

PDFCraft merges PDFs, renders PDF pages to JPG or PowerPoint, extracts selectable
text to Word, and compresses PDFs and images in the browser.

Use Node.js 20.19+, 22.12+, or a newer supported LTS release.

```sh
npm ci
npm run dev
```

Open `/pdf.html` on the development server.

Run `npm run build` to generate the static site in `dist/`. Serve that directory
over HTTP and open `/pdf.html` relative to its root. To check a build locally,
run `npm run preview` and open the same path.

The Word export contains editable text. PowerPoint exports contain a page image
on each slide. Medium and High PDF compression rasterize the pages when they
produce a smaller file.
