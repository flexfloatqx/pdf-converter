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

Select up to 20 files totaling 100 MiB per batch. PDF processing has a 200-page
limit, and image encoding accepts images up to 24 megapixels and 8,192 pixels
per side. GIF, animated PNG, and animated WebP files keep their original frames.

The production build serves JavaScript, fonts, and PDF engine assets from the
site itself and uses a Content Security Policy to limit browser resource loads.
File validation checks basic signatures and size limits. Merged PDFs and
original files can still contain content from the input documents.

GitHub Actions builds and audits changes on the fix branch and pull requests.
GitHub Pages publishes successful builds from `main`.
